import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from './fetchData';

/**
 * Placeholder for a deleted advice-seeker chat (ORISO-Frontend#1159). The
 * backend stores no personal data for it: only the id the session had, its
 * counselling centre and when it was deleted.
 */
export interface DeletedAskerSession {
	formerSessionId: number;
	agencyId?: number;
	deletedAt: string;
	/** Set once the counsellor moved the placeholder into their archive. */
	archivedAt?: string;
}

const isDeletedAskerSession = (
	value: unknown
): value is DeletedAskerSession => {
	if (!value || typeof value !== 'object') return false;
	const data = value as Record<string, unknown>;
	return (
		typeof data.formerSessionId === 'number' &&
		typeof data.deletedAt === 'string' &&
		Number.isFinite(Date.parse(data.deletedAt))
	);
};

/**
 * The calling counsellor's placeholders from the last 30 days: the active ones,
 * or with `archived` the ones in their archive. Best-effort: the conversation
 * list must keep working when this call fails, so every failure reads as "no
 * placeholders", unless the caller sets `throwOnError` to tell the two apart.
 */
export const apiGetDeletedAskerSessions = async (
	signal?: AbortSignal,
	{
		archived = false,
		throwOnError = false
	}: { archived?: boolean; throwOnError?: boolean } = {}
): Promise<DeletedAskerSession[]> => {
	let response: unknown;
	try {
		response = await fetchData({
			url: archived
				? `${endpoints.consultantDeletedAskerSessions}?archived=true`
				: endpoints.consultantDeletedAskerSessions,
			method: FETCH_METHODS.GET,
			responseHandling: [FETCH_ERRORS.EMPTY, FETCH_ERRORS.CATCH_ALL],
			...(signal ? { signal } : {})
		});
	} catch (error) {
		const isEmpty =
			error instanceof Error && error.message === FETCH_ERRORS.EMPTY;
		if (throwOnError && !isEmpty) throw error;
		return [];
	}
	return Array.isArray(response)
		? response.filter(isDeletedAskerSession)
		: [];
};
