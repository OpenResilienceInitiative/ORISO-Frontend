// @vitest-environment oriso-jsdom
import * as React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { LocaleContext } from '../globalState';
import useUrlParamsLoader from './useUrlParamsLoader';

// `../globalState` is a barrel that drags in the lottie player (see
// useTenantTheming.test.tsx); nothing here renders it.
vi.mock('lottie-react', () => ({ default: () => null }));

const mocks = vi.hoisted(() => ({
	apiGetAgencyById: vi.fn(),
	apiGetConsultingType: vi.fn(),
	apiGetConsultant: vi.fn(),
	apiGetTopicById: vi.fn(),
	useConsultingTypeSlug: false
}));

vi.mock('../api', () => ({
	apiGetAgencyById: mocks.apiGetAgencyById,
	apiGetConsultingType: mocks.apiGetConsultingType
}));

vi.mock('../api/apiGetConsultant', () => ({
	apiGetConsultant: mocks.apiGetConsultant
}));
vi.mock('../api/apiGetTopicId', () => ({
	apiGetTopicById: mocks.apiGetTopicById
}));

vi.mock('../hooks/useAppConfig', () => ({
	useAppConfig: () => ({
		urls: {},
		registration: { useConsultingTypeSlug: mocks.useConsultingTypeSlug }
	})
}));

const AGENCY = { id: 2, consultingType: 1, topicIds: [17] };

const loadAt = (search: string) => {
	window.history.replaceState(
		null,
		'',
		`/registration/account-data${search}`
	);
	return renderHook(() => useUrlParamsLoader(), {
		wrapper: ({ children }: { children: React.ReactNode }) => (
			<LocaleContext.Provider value={{ setLocale: vi.fn() } as any}>
				<MemoryRouter>{children}</MemoryRouter>
			</LocaleContext.Provider>
		)
	});
};

beforeEach(() => {
	mocks.useConsultingTypeSlug = false;
	mocks.apiGetAgencyById.mockReset().mockResolvedValue(AGENCY);
	mocks.apiGetConsultingType.mockReset().mockResolvedValue({ id: 1 });
});

/*
 * The agency a link names is what opens the self-help circle's entry screen.
 * With stray characters behind the number (`aid=2de`, a link pasted into a
 * sentence) no agency was loaded, so the person got the four steps and then
 * the server-error page (Dev, 4 Dec 2026).
 */
describe('agency from the link', () => {
	it.each(['2', '2de', '2.', '2)'])(
		'loads agency 2 for "aid=%s"',
		async (aid) => {
			const { result } = loadAt(`?gcid=19.Zx9_made-up&aid=${aid}`);

			await waitFor(() => expect(result.current.loaded).toBe(true));
			expect(mocks.apiGetAgencyById).toHaveBeenCalledWith(2, true);
			expect(result.current.agency).toEqual(AGENCY);
		}
	);

	it('asks for no agency when the link names none by number', async () => {
		const { result } = loadAt('?gcid=19.Zx9_made-up&aid=abc');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(mocks.apiGetAgencyById).not.toHaveBeenCalled();
		expect(result.current.agency).toBeNull();
	});
});

describe('a centre without its own published legal texts (#3068)', () => {
	it('is not opened by its link, and is named for the notice', async () => {
		const blocked = { ...AGENCY, legalTextsMissing: true };
		mocks.apiGetAgencyById.mockResolvedValue(blocked);
		const { result } = loadAt('?aid=2');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(result.current.agency).toBeNull();
		expect(result.current.legallyBlockedAgency).toEqual(blocked);
	});

	it.each([
		[17, true],
		[18, false]
	])('blocks the link by topic (%s: %s)', async (topicId, isBlocked) => {
		mocks.apiGetTopicById.mockResolvedValue({ id: topicId });
		mocks.apiGetAgencyById.mockResolvedValue({
			...AGENCY,
			topicIds: [17, 18],
			legallyBlockedTopicIds: [17]
		});
		const { result } = loadAt(`?aid=2&tid=${topicId}`);

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(result.current.agency === null).toBe(isBlocked);
		expect(result.current.legallyBlockedAgency === null).toBe(!isBlocked);
	});

	it("leaves a counsellor's link only the released centres", async () => {
		const open = { ...AGENCY, id: 3 };
		mocks.apiGetConsultant.mockResolvedValue({
			agencies: [{ ...AGENCY, legalTextsMissing: true }, open]
		});
		const { result } = loadAt('?cid=abc');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(result.current.consultant?.agencies).toEqual([open]);
		expect(result.current.legallyBlockedAgency).toBeNull();
	});

	it("drops a counsellor's link when every centre is blocked", async () => {
		const blocked = { ...AGENCY, legalTextsMissing: true };
		mocks.apiGetConsultant.mockResolvedValue({ agencies: [blocked] });
		const { result } = loadAt('?cid=abc');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(result.current.consultant).toBeNull();
		expect(result.current.legallyBlockedAgency).toEqual(blocked);
	});

	it('is not opened by a link that leaves its one, blocked topic unsaid', async () => {
		const blocked = { ...AGENCY, legallyBlockedTopicIds: [17] };
		mocks.apiGetAgencyById.mockResolvedValue(blocked);
		const { result } = loadAt('?aid=2');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(result.current.agency).toBeNull();
		expect(result.current.legallyBlockedAgency).toEqual(blocked);
	});

	it('is opened with its released topics only', async () => {
		mocks.apiGetAgencyById.mockResolvedValue({
			...AGENCY,
			topicIds: [17, 18],
			legallyBlockedTopicIds: [17]
		});
		const { result } = loadAt('?aid=2');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(result.current.agency?.topicIds).toEqual([18]);
		expect(result.current.legallyBlockedAgency).toBeNull();
	});

	it.each([
		['the centre', { legalTextsMissing: true }, [3]],
		['the topic', { legallyBlockedTopicIds: [17] }, [2, 3]]
	])(
		"drops the link's topic when the counsellor's only centre for it is blocked (%s)",
		async (_, flags, openIds) => {
			mocks.apiGetTopicById.mockResolvedValue({ id: 17 });
			const blocked = { ...AGENCY, topicIds: [17, 19], ...flags };
			const open = { ...AGENCY, id: 3, topicIds: [18] };
			mocks.apiGetConsultant.mockResolvedValue({
				agencies: [blocked, open]
			});
			const { result } = loadAt('?cid=abc&tid=17');

			await waitFor(() => expect(result.current.loaded).toBe(true));
			// A kept topic that no open centre offers sends the registration
			// back and forth between clearing and choosing the centre.
			expect(result.current.topic).toBeNull();
			expect(
				result.current.consultant?.agencies.map(({ id }) => id)
			).toEqual(openIds);
			expect(result.current.legallyBlockedAgency).toEqual(blocked);
		}
	);

	it("keeps the link's topic when another of the counsellor's centres offers it", async () => {
		mocks.apiGetTopicById.mockResolvedValue({ id: 17 });
		const open = { ...AGENCY, id: 3 };
		mocks.apiGetConsultant.mockResolvedValue({
			agencies: [{ ...AGENCY, legalTextsMissing: true }, open]
		});
		const { result } = loadAt('?cid=abc&tid=17');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(result.current.topic).toEqual({ id: 17 });
		expect(result.current.consultant?.agencies).toEqual([open]);
		expect(result.current.legallyBlockedAgency).toBeNull();
	});

	describe('when the consulting type comes from the centre', () => {
		const typeA = { id: 1, slug: 'a' };
		const typeB = { id: 5, slug: 'b' };
		const blocked = {
			...AGENCY,
			consultingTypeRel: typeA,
			legalTextsMissing: true
		};
		const open = {
			...AGENCY,
			id: 3,
			consultingType: 5,
			consultingTypeRel: typeB
		};

		it.each(['?cid=abc', '?cid=abc&aid=2'])(
			'takes it from an open centre for %s',
			async (search) => {
				mocks.useConsultingTypeSlug = true;
				mocks.apiGetAgencyById.mockResolvedValue(blocked);
				mocks.apiGetConsultingType.mockImplementation(
					async ({ consultingTypeId }) =>
						consultingTypeId === 1 ? typeA : null
				);
				mocks.apiGetConsultant.mockResolvedValue({
					agencies: [blocked, open]
				});
				const { result } = loadAt(search);

				await waitFor(() => expect(result.current.loaded).toBe(true));
				expect(result.current.consultant?.agencies).toEqual([open]);
				expect(result.current.consultingType).toEqual(typeB);
				expect(result.current.slugFallback).toBe('b');
			}
		);
	});
});
