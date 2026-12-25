import { endpoints } from '../resources/scripts/endpoints';
import {
	SESSION_LIST_TAB_ARCHIVE,
	SESSION_LIST_TYPES
} from '../components/session/sessionHelpers';
import { ListItemsResponseInterface } from '../globalState/interfaces';
import {
	mergeEnquiryRows,
	mergeSessionRows
} from '../globalState/helpers/mergeSessionRows';
import { getAuthenticatedAccountIdentity } from '../utils/authenticatedTenant';
import {
	getPracticeListWorld,
	isCurrentPracticeEnquiry
} from '../practice/practiceListAccess';
import { isConsultantAccessDenied } from './consultantListAccess';
import { FETCH_ERRORS, FETCH_METHODS, fetchData } from './fetchData';

export const INITIAL_OFFSET: number = 0;
export const SESSION_COUNT: number = 15;
export const TIMEOUT: number = 10000;
const MAX_LIST_COUNT = 1000;

export interface ApiGetConsultantSessionListInterface {
	type: SESSION_LIST_TYPES;
	offset?: number;
	sessionListTab?: string;
	count?: number;
	signal?: AbortSignal;
}

type ConsultantGet = <T>(url: string, responseError: string) => Promise<T>;

/** fetchData reads the current token on every call. Never combine different accounts. */
const readForCurrentAccount = async <T>(
	signal: AbortSignal | undefined,
	read: (get: ConsultantGet) => Promise<T>
): Promise<T> => {
	const identity = getAuthenticatedAccountIdentity();
	const practice = getPracticeListWorld();
	let finished = false;
	const accountMatches = () =>
		!signal?.aborted &&
		getAuthenticatedAccountIdentity() === identity &&
		getPracticeListWorld() === practice;
	const isCurrentRequest = () => !finished && accountMatches();
	const get: ConsultantGet = (url, responseError) => {
		// A slower peer may finish a page after the other feed denied access.
		if (!isCurrentRequest()) throw new Error(FETCH_ERRORS.ABORT);
		return fetchData({
			url,
			method: FETCH_METHODS.GET,
			responseHandling: [responseError, FETCH_ERRORS.FORBIDDEN],
			isCurrentRequest,
			timeout: TIMEOUT,
			...(signal && { signal })
		});
	};
	const finishRead = () => {
		// A cancelled transport can still settle, including with a denial.
		finished = true;
		if (!accountMatches()) throw new Error(FETCH_ERRORS.ABORT);
	};
	let result: T;
	try {
		result = await read(get);
	} catch (error) {
		finishRead();
		throw error;
	}
	finishRead();
	return result;
};

const emptyAsNull = (error: Error): null => {
	if (error instanceof Error && error.message === FETCH_ERRORS.EMPTY) {
		return null;
	}
	throw error;
};

// Older servers can replay the last page of the shorter feed.
const rowsAt = (feed: ListItemsResponseInterface | null, offset: number) =>
	offset > 0 && offset >= feed?.total ? [] : (feed?.sessions ?? []);

/** Live refreshes reload every page already displayed, up to 1,000 rows per request. */
const fetchListWindow = async (
	get: ConsultantGet,
	base: string,
	offset: number,
	count: number,
	list: 'active' | 'archive' | 'enquiry'
): Promise<ListItemsResponseInterface> => {
	// The archive endpoint rejects the filter parameter.
	const filter = list === 'archive' ? '' : '&filter=all';
	const end = offset + count;
	const page = async (start: number) => {
		const size = Math.min(MAX_LIST_COUNT, end - start);
		const result = await get<ListItemsResponseInterface>(
			`${base}count=${size}${filter}&offset=${start}`,
			FETCH_ERRORS.EMPTY
		);
		if (
			!Array.isArray(result?.sessions) ||
			!Number.isSafeInteger(result.total) ||
			result.total < 0 ||
			// Active and archived lists can also contain group chats.
			(list === 'enquiry' &&
				result.sessions.some((row) => {
					const id = row?.session?.id;
					return (
						!Number.isSafeInteger(id) ||
						(id <= 0 && !isCurrentPracticeEnquiry(row.session))
					);
				}))
		) {
			throw new Error('Invalid consultant list response');
		}
		return result;
	};
	const first = await page(offset);
	if (count <= MAX_LIST_COUNT) return first;

	const pages = [first.sessions];
	let { total } = first;
	for (
		let start = offset + MAX_LIST_COUNT;
		start < end && start < total;
		start += MAX_LIST_COUNT
	) {
		const next = await page(start).catch(emptyAsNull);
		// A later page may have disappeared while the list was loading.
		total = next?.total ?? start;
		if (!next || start >= total) break;
		pages.push(next.sessions);
	}
	// Advance by the requested window above, independent of moving rows.
	// Enquiries have separate merge rules for the two feeds.
	const sessions =
		list === 'enquiry' ? pages.flat() : mergeSessionRows(...pages);
	return { ...first, count: sessions.length, sessions, total };
};

// The registered feed also includes some legacy guests. The anonymous feed
// adds the live queue, including LIVE_CHAT invites and guests with postcode 00000.
const fetchEnquiryFeeds = async (
	get: ConsultantGet,
	offset: number,
	count: number
) => {
	const feed = async (name: 'registered' | 'anonymous') => {
		try {
			const page = await fetchListWindow(
				get,
				`${endpoints.consultantEnquiriesBase}${name}?`,
				offset,
				count,
				'enquiry'
			);
			return { page };
		} catch (error) {
			if (error instanceof Error) {
				if (error.message === FETCH_ERRORS.EMPTY) return { page: null };
				if (
					error.message === FETCH_ERRORS.ABORT ||
					isConsultantAccessDenied(error)
				)
					throw error;
			}
			// A transient failure must not mask a concurrent access denial.
			return { page: null, error };
		}
	};
	const [registered, anonymous] = await Promise.all([
		feed('registered'),
		feed('anonymous')
	]);
	if ('error' in registered) throw registered.error;
	return { registered: registered.page, anonymous };
};

export const apiGetConsultantSessionList = ({
	type,
	offset = INITIAL_OFFSET,
	sessionListTab,
	count = SESSION_COUNT,
	signal
}: ApiGetConsultantSessionListInterface): Promise<ListItemsResponseInterface> =>
	readForCurrentAccount(signal, async (get) => {
		if (type === SESSION_LIST_TYPES.MY_SESSION) {
			const archive = sessionListTab === SESSION_LIST_TAB_ARCHIVE;
			const base = archive
				? `${endpoints.myMessagesBase}${SESSION_LIST_TAB_ARCHIVE}?`
				: endpoints.consultantSessions;
			return fetchListWindow(
				get,
				base,
				offset,
				count,
				archive ? 'archive' : 'active'
			);
		}

		const { registered, anonymous } = await fetchEnquiryFeeds(
			get,
			offset,
			count
		);

		if ('error' in anonymous) {
			// Keep usable registered rows, but never clear the previous queue
			// when the only feed that could have supplied rows failed.
			if (!rowsAt(registered, offset).length) {
				throw anonymous.error;
			}
			console.error(
				'Anonymous enquiry feed failed. Live chat enquiries may be missing from the list.'
			);
		}
		if (!registered && !anonymous.page) {
			throw new Error(FETCH_ERRORS.EMPTY);
		}

		return mergeEnquiryFeeds(registered, anonymous.page, offset);
	});

/** Merge two enquiry feeds, de-duplicating by session id (registered wins on conflict). */
const mergeEnquiryFeeds = (
	registered: ListItemsResponseInterface | null,
	anonymous: ListItemsResponseInterface | null,
	offset: number
): ListItemsResponseInterface => {
	const sessions = mergeEnquiryRows(
		rowsAt(registered, offset),
		rowsAt(anonymous, offset)
	);
	// Both feeds use the same offset/count window. Pagination must continue
	// while either feed has another window, regardless of merged row count.
	return {
		...(registered ?? anonymous),
		offset,
		count: sessions.length,
		sessions,
		total: Math.max(registered?.total ?? 0, anonymous?.total ?? 0)
	};
};

type EnquiryFeedCount = { available: boolean; count?: number | null };
type EnquiryCounts = {
	registered: EnquiryFeedCount;
	anonymous: EnquiryFeedCount;
	uniqueCount?: number;
};

const availableCount = (feed?: EnquiryFeedCount): number | null =>
	feed?.available === true &&
	Number.isSafeInteger(feed.count) &&
	feed.count >= 0
		? feed.count
		: null;

/** Only for older servers during rollout. A list 204 confirms an empty feed. */
const legacyFeedCount = (
	page: ListItemsResponseInterface | null
): EnquiryFeedCount => ({
	available: true,
	count: page === null ? 0 : page.total
});

/** A registered guest can also be in the live queue. Both feeds may contain the same ID. */
export const apiGetConsultantEnquiryCount = (
	signal?: AbortSignal
): Promise<number> =>
	readForCurrentAccount(signal, async (get) => {
		let counts: EnquiryCounts;
		try {
			counts = await get<EnquiryCounts>(
				`${endpoints.consultantEnquiriesBase}counts`,
				FETCH_ERRORS.UNSUPPORTED_ROUTE_RESPONSE
			);
		} catch (error) {
			if (
				!(error instanceof Response) ||
				(error.status !== 404 && error.status !== 405)
			) {
				throw error;
			}
			const { registered, anonymous } = await fetchEnquiryFeeds(
				get,
				0,
				1
			);
			counts = {
				registered: legacyFeedCount(registered),
				anonymous:
					'error' in anonymous
						? { available: false }
						: legacyFeedCount(anonymous.page)
			};
		}

		const registered = availableCount(counts?.registered);
		const anonymous = availableCount(counts?.anonymous);
		// A positive registered subtotal is useful. A false zero would dismiss
		// the new-enquiry notice, so keep the previous count until both confirm it.
		if (registered === null || (registered === 0 && anonymous === null)) {
			throw new Error('Open enquiry count unavailable');
		}
		const { uniqueCount } = counts;
		if (anonymous !== null && uniqueCount !== undefined) {
			if (
				!Number.isSafeInteger(uniqueCount) ||
				uniqueCount < Math.max(registered, anonymous) ||
				uniqueCount > registered + anonymous
			) {
				throw new Error('Inconsistent open enquiry count');
			}
			return uniqueCount;
		}
		// Older responses have no way to report overlapping session IDs.
		return registered + (anonymous ?? 0);
	});
