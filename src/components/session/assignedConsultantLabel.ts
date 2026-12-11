import {
	AUTHORITIES,
	hasUserAuthority,
	type ExtendedSessionInterface
} from '../../globalState';
import type { UserDataInterface } from '../../globalState/interfaces';
import { isLegacyGuestLoginLabel } from '../../utils/anonymousChatDisplayName';
import { isEmailShapedLogin } from '../../utils/isEmailShapedLogin';
import { isMatrixUserId } from '../../utils/messageMentions';
import { getModality, Modality } from './getModality';

const isRegisteredAskerOneOnOne = (
	session: ExtendedSessionInterface,
	user: UserDataInterface
): boolean =>
	!!session.isSession &&
	!session.isGroup &&
	getModality(session) === Modality.AGENCY_COUNSELLING &&
	hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, user) &&
	!hasUserAuthority(AUTHORITIES.ANONYMOUS_DEFAULT, user) &&
	!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, user) &&
	!user?.userRoles?.some(
		(role) => role === 'ANONYMOUS' || role === 'CONSULTANT'
	);

/**
 * Whether a counsellor name may be shown to an advice seeker: never a login
 * (e-mail shaped), a Matrix ID, a raw guest login or an encoded name.
 */
export const isPublishableCounsellorName = (value: string): boolean =>
	!isEmailShapedLogin(value) &&
	!isMatrixUserId(value) &&
	!isLegacyGuestLoginLabel(value) &&
	!value.startsWith('enc.');

/** Undefined means another viewer or modality. Null means no counsellor is assigned. */
export const resolveAssignedConsultantLabel = (
	session: ExtendedSessionInterface,
	user: UserDataInterface,
	translate: (key: string) => string
): string | null | undefined => {
	if (!isRegisteredAskerOneOnOne(session, user)) return undefined;

	const consultant = session.consultant;
	if (!consultant) return null;

	return publishableCounsellorTitle(consultant, translate);
};

/**
 * #2934: the counsellor's name wherever the advice seeker reads it: the chat
 * header and the case title in their list. Only the public display name,
 * otherwise the neutral label. Never the username: a login stays a login, in
 * disguise ("jacqueline.bouvier_at_trail.ist") or plain ("beraterin1").
 */
export const publishableCounsellorTitle = (
	consultant:
		| { displayName?: string | null; username?: string | null }
		| null
		| undefined,
	translate: (key: string) => string
): string => {
	const displayName = consultant?.displayName?.trim();
	return displayName && isPublishableCounsellorName(displayName)
		? displayName
		: translate('consultant.assignedLabel');
};
