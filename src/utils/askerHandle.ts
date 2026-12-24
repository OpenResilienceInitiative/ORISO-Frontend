/**
 * The advice seeker's username as people read it, without the avatar code.
 *
 * Kept apart from `askerName.ts` so that text helpers (system notices, list
 * previews) can name a person without loading the animal artwork module,
 * which reads `process.env` when it loads and breaks bundles without it,
 * such as the Cypress support bundle.
 */
import { decodeUsernameSafely } from './encryptionHelpers';

/** A control character or the replacement character: bytes, not text. */
const isNotText = (char: string): boolean => {
	const code = char.codePointAt(0) ?? 0;
	return code < 0x20 || code === 0x7f || code === 0xfffd;
};

/** The username as people read it: decoded, or '' for a login handle. */
export const askerNameOf = (raw?: string | null): string => {
	const value = decodeUsernameSafely((raw ?? '').trim()).trim();
	// A Matrix id or a mail address is an account handle, not a name; so is
	// an enc. value that did not decode, or bytes that are not text.
	if (
		!value ||
		value.includes('@') ||
		/_at_/i.test(value) ||
		/^enc\./i.test(value) ||
		[...value].some(isNotText)
	)
		return '';
	return value;
};
