import { decodeUsernameSafely } from './encryptionHelpers';

// toLowerCase, not toLocaleLowerCase: under Turkish "I" lowers to "ı", so
// "BERATERIN1" would no longer match the login "beraterin1".
const sameName = (name: string, other?: string | null): boolean =>
	!!other?.trim() && name.trim().toLowerCase() === other.trim().toLowerCase();

const withDecoded = (login?: string | null): string[] =>
	login ? [login, decodeUsernameSafely(login)] : [];

/**
 * Whether `name` is only the account's login again: the username, its decoded
 * form or the local part of the Matrix ID. UserService registers the decoded
 * username as Matrix name when a counsellor has no display name, so a plain
 * login such as "beraterin1" reaches the chat under the look of a name.
 */
export const isLoginOf = (
	name: string,
	{
		username,
		matrixUserId
	}: { username?: string | null; matrixUserId?: string | null }
): boolean => {
	const localpart = matrixUserId?.replace(/^@/, '').split(':')[0];
	return [...withDecoded(username), ...withDecoded(localpart)].some((login) =>
		sameName(name, login)
	);
};
