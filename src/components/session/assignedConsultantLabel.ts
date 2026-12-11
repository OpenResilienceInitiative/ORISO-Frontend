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

	for (const candidate of [consultant.displayName, consultant.username]) {
		const value = candidate?.trim();
		if (value && isPublishableCounsellorName(value)) {
			return value;
		}
	}
	return translate('consultant.assignedLabel');
};

/**
 * #2934: the counsellor's name wherever the advice seeker reads it outside the
 * chat header (the case title in their list). Same rule as the header: a
 * publishable display name or username, otherwise the neutral label; never a
 * login in disguise such as "jacqueline.bouvier_at_trail.ist".
 */
export const publishableCounsellorTitle = (
	consultant:
		| { displayName?: string | null; username?: string | null }
		| null
		| undefined,
	translate: (key: string) => string
): string => {
	for (const candidate of [consultant?.displayName, consultant?.username]) {
		const value = candidate?.trim();
		if (value && isPublishableCounsellorName(value)) {
			return value;
		}
	}
	return translate('consultant.assignedLabel');
};
