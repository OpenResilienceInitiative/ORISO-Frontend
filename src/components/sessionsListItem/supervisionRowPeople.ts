import type { StackParticipant } from '../message/participantStack';
import { decodeUsernameSafely } from '../../utils/encryptionHelpers';
import { resolvePersonName } from '../../utils/anonymousChatDisplayName';

/**
 * The two people a supervision row is about (Frank, 7 Dec 2026): the
 * counsellor who is helped leads, the advice seeker follows. The row shows
 * both faces and both names, each with its role, instead of the small
 * supervision circle.
 */

interface CounsellorSource {
	consultant?: {
		id?: string | null;
		consultantId?: string | null;
		displayName?: string | null;
		firstName?: string | null;
		lastName?: string | null;
		username?: string | null;
		avatarKind?: string | null;
		avatarId?: string | null;
	} | null;
	supervision?: { counsellorDisplayName?: string | null } | null;
}

export interface SupervisionRowSession {
	consultant?: CounsellorSource['consultant'];
	user?: {
		username?: string | null;
		displayName?: string | null;
		avatarKind?: string | null;
		avatarId?: string | null;
	} | null;
	item?: {
		consultantMatrixUserId?: string | null;
		askerMatrixUserId?: string | null;
		supervision?: CounsellorSource['supervision'];
	} | null;
}

export interface SupervisionRowRoles {
	counsellor: string;
	asker: string;
}

export interface SupervisionRowPeople {
	counsellor: StackParticipant;
	asker: StackParticipant;
	/** Counsellor first; pass with `order="given"` to the avatar stack. */
	participants: StackParticipant[];
}

const clean = (value?: string | null) =>
	decodeUsernameSafely((value ?? '').trim()).trim();

/** A login or Matrix handle, not a name people chose. */
const isLogin = (value: string) =>
	value.includes('@') || /_at_/i.test(value) || /^enc\./i.test(value);

/**
 * Internal name (#996, as the supervision side room names colleagues) →
 * public display name → first and last name → the login, readable (`marge.simpson@trail.ist`) as the last resort: on dev the
 * list may send nothing else for the counsellor.
 */
export const readableCounsellorName = ({
	consultant,
	supervision
}: CounsellorSource): string | null => {
	const fullName = [clean(consultant?.firstName), clean(consultant?.lastName)]
		.filter(Boolean)
		.join(' ');
	const candidates = [
		clean(supervision?.counsellorDisplayName),
		clean(consultant?.displayName),
		fullName,
		clean(consultant?.username)
	].filter(Boolean);
	const name = candidates.find((value) => !isLogin(value));
	if (name) return name;
	const login = candidates.find((value) => !/^enc\./i.test(value));
	return login ? login.replace(/_at_/i, '@') : null;
};

export const supervisionRowPeople = (
	session: SupervisionRowSession,
	roles: SupervisionRowRoles
): SupervisionRowPeople | null => {
	const { consultant, user, item } = session;
	if (!consultant || !user) return null;
	const counsellorId =
		item?.consultantMatrixUserId ||
		consultant.id ||
		consultant.consultantId ||
		'';
	const askerId = item?.askerMatrixUserId || user.username || '';
	if (!counsellorId || !askerId) return null;

	// Nothing names the person: the role stands in for the name, once.
	const counsellorName = readableCounsellorName({
		consultant,
		supervision: item?.supervision
	});
	const askerName = resolvePersonName(user);
	const counsellor: StackParticipant = {
		userId: counsellorId,
		username: consultant.username ?? undefined,
		displayName: counsellorName || roles.counsellor,
		firstName: consultant.firstName ?? undefined,
		lastName: consultant.lastName ?? undefined,
		isCounsellor: true,
		avatarKind: consultant.avatarKind,
		avatarId: consultant.avatarId,
		roleLabel: counsellorName ? roles.counsellor : undefined
	};
	const asker: StackParticipant = {
		userId: askerId,
		username: user.username ?? undefined,
		displayName: askerName || roles.asker,
		isAsker: true,
		avatarKind: user.avatarKind,
		avatarId: user.avatarId,
		roleLabel: askerName ? roles.asker : undefined
	};
	return { counsellor, asker, participants: [counsellor, asker] };
};
