import {
	apiGetCaseHandoverStatus,
	apiWithdrawCaseHandoverOffer
} from '../../api/apiCaseHandover';

/**
 * ADR-024: a counsellor takes back her own pending access request, e.g. a
 * case she ticked by mistake. List rows do not carry the request id, so the
 * current status is read first; UserService withdraws a PULL request by its
 * requester on the same endpoint as an offer. Resolves false when nothing
 * was open to withdraw.
 */
export const withdrawOwnCaseHandoverRequest = async (
	sessionId: number
): Promise<boolean> => {
	const current = await apiGetCaseHandoverStatus(sessionId);
	if (current?.requestId === undefined) return false;
	await apiWithdrawCaseHandoverOffer(sessionId, current.requestId);
	return true;
};
