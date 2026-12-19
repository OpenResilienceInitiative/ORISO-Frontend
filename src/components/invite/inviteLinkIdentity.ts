import { generatePassword, type Pseudonym } from '../../utils/anonName/engine';
import {
	newAskerIdentity,
	nextAskerIdentity
} from '../../utils/askerSetPicture';
import { toRegistrationUsername } from '../registration/accountData/registrationUsername';

export type InviteGuestCredentials = {
	identity: Pseudonym;
	username: string;
	password: string;
};

/** Mint the same animal User-ID + engine password used by registration / live chat. */
export const mintInviteGuestCredentials = (
	locale: string
): InviteGuestCredentials => {
	const identity = newAskerIdentity(locale);
	return {
		identity,
		username: toRegistrationUsername(identity),
		password: generatePassword()
	};
};

/** Re-roll only the User-ID; the password stays until the guest continues. */
export const rerollInviteGuestUsername = (
	current: Pseudonym,
	locale: string
): Pick<InviteGuestCredentials, 'identity' | 'username'> => {
	const identity = nextAskerIdentity(current, locale);
	return {
		identity,
		username: toRegistrationUsername(identity)
	};
};
