/**
 * A counsellor's public contact-link name (ORISO-UserService#1534): lowercase
 * letters and digits in segments joined by single hyphens, e.g.
 * `qa-shazia-2810`. Mirrors the UserService rule (`PublicSlugFormat`), which
 * stays the authority.
 */
export const PUBLIC_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Longest name the UserService saves (`PublicSlugFormat.MAX_LENGTH`, ORISO-UserService#1543). */
export const PUBLIC_SLUG_MAX_LENGTH = 50;

/**
 * Shapes Java's `UUID.fromString` accepts: five hex groups, at most 36
 * characters. The UserService looks names up as consultant ids first and
 * therefore rejects such names (`1-2-3-4-5`): their link could never open.
 */
const UUID_SHAPED = /^[0-9a-f]+(-[0-9a-f]+){4}$/;

const looksLikeConsultantId = (slug: string): boolean =>
	slug.length <= 36 && UUID_SHAPED.test(slug);

export const isValidPublicSlug = (slug: string): boolean =>
	slug.length <= PUBLIC_SLUG_MAX_LENGTH &&
	PUBLIC_SLUG_PATTERN.test(slug) &&
	!looksLikeConsultantId(slug);

/** The link the registration page resolves: `?cid=<link name or user id>`. */
export const buildPersonalRegistrationLink = (
	registrationUrl: string,
	consultantIdentifier: string
): string =>
	`${registrationUrl}?cid=${encodeURIComponent(consultantIdentifier)}`;

/**
 * `FETCH_ERRORS.BAD_REQUEST`, spelled out because importing `fetchData` pulls in
 * browser-only modules and breaks this pure helper's node tests.
 */
const BAD_REQUEST = 'BAD_REQUEST';

/** What `fetchData` rejects with: the raw response for a 409, an Error otherwise. */
export type PublicSlugSaveFailure = Error | Response;

/**
 * Which message a failed link-name save gets. The UserService answers 400 for
 * a name it does not accept (format, reserved) and 409 for a name another
 * counsellor already uses; everything else (403, 5xx, network) says nothing
 * about the name, so the counsellor is asked to reload and try again.
 */
export const publicSlugSaveErrorKey = (
	error: PublicSlugSaveFailure
): string => {
	if (error instanceof Response && error.status === 409) {
		return 'profile.data.publicSlug.notification.errorTaken';
	}
	if (error instanceof Error && error.message === BAD_REQUEST) {
		return 'profile.data.publicSlug.notification.error';
	}
	return 'profile.data.publicSlug.notification.errorRetry';
};
