/**
 * ORISO-Frontend#2974, ADR-049 D3: the server refuses a restore from the
 * archive with 409 and a reason when the rules do not allow it.
 */
export type RestoreRefusal = 'SESSION_DELETION_PENDING' | 'ACCOUNT_DELETED';

/**
 * The reason of a refused restore, read from the rejected `Response`
 * (`fetchData` with `CONFLICT_WITH_RESPONSE`); null for any other failure.
 */
export const restoreRefusalOf = (
	error: Response | Error | null | undefined
): RestoreRefusal | null => {
	if (!(error instanceof Response) || error.status !== 409) return null;
	const reason = error.headers.get('X-Reason');
	return reason === 'SESSION_DELETION_PENDING' || reason === 'ACCOUNT_DELETED'
		? reason
		: null;
};
