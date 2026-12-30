import { isConsultantAccessDenied } from '../../api/consultantListAccess';

type EnquiryListPage<T> = {
	sessions: T[];
	total: number;
	nextOffset?: number;
};

type RefetchEnquiryListStateOptions<T> = {
	fetchPage: () => Promise<EnquiryListPage<T>>;
	pageSize?: number;
	signal?: AbortSignal;
	replaceSessions: (sessions: T[]) => void;
	setTotalItems: (total: number) => void;
	setCurrentOffset: (offset: number) => void;
};

/**
 * Replaces the visible enquiry queue with the latest backend state.
 * A 204 response is surfaced by the API layer as `Error('EMPTY')`; that is a
 * successful empty snapshot and must clear stale sessions from the UI.
 * An access denial also removes the old queue. Transient errors keep it.
 */
export const refetchEnquiryListState = async <T>({
	fetchPage,
	pageSize,
	signal,
	replaceSessions,
	setTotalItems,
	setCurrentOffset
}: RefetchEnquiryListStateOptions<T>): Promise<void> => {
	try {
		const { sessions, total, nextOffset } = await fetchPage();
		if (signal?.aborted) return;
		replaceSessions(sessions);
		setTotalItems(total);
		setCurrentOffset(
			pageSize && nextOffset !== undefined
				? Math.max(0, nextOffset - pageSize)
				: 0
		);
	} catch (error) {
		if (signal?.aborted) return;
		if (
			!(error instanceof Error) ||
			(error.message !== 'EMPTY' && !isConsultantAccessDenied(error))
		) {
			return;
		}

		replaceSessions([]);
		setTotalItems(0);
		setCurrentOffset(0);
	}
};
