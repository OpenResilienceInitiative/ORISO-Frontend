import { FETCH_ERRORS } from '../../api/fetchData';

/**
 * Why the server did not let a person into a circle, where that is no
 * "error, try again" (Dev, 4 Dec 2026):
 *
 * - `noAccess`: 403 without a reason. The circle was never opened for this
 *   person (not assigned, members only). Trying again changes nothing.
 * - `admissionExpired`: 403 `GROUP_ADMISSION_REQUIRED`. An audio or video
 *   circle is joined after a moderator let the person in from the waiting
 *   room; that admission is missing or has run out. The person waits again.
 */
export type JoinRefusal = 'noAccess' | 'admissionExpired';

/** What a failed join rejects with: fetchData's Error, or a Response. */
type JoinFailure = { message?: string } | null | undefined;

export const joinRefusalOf = (error: JoinFailure): JoinRefusal | undefined => {
	if (error?.message === FETCH_ERRORS.FORBIDDEN_WITHOUT_REASON)
		return 'noAccess';
	if (error?.message === FETCH_ERRORS.GROUP_ADMISSION_REQUIRED)
		return 'admissionExpired';
	return undefined;
};

/** The sentence for each refusal (namespace `common`). */
export const JOIN_REFUSAL_TEXT: Record<JoinRefusal, string> = {
	noAccess: 'groupChat.joinError.noAccess',
	admissionExpired: 'groupChat.joinError.admissionExpired'
};
