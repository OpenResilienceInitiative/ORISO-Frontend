// Set in sessionStorage right before the post-registration redirect. The app
// bootstrap (AuthenticatedApp) reads it once to play the welcome loading animation
// that bridges the user-data/Matrix load, instead of the bare spinner, then clears it.
// No imports here: theme code reads it without pulling in the API modules.
export const POST_REGISTRATION_LOADER_KEY =
	'onlineBeratung_postRegistrationLoader';

/** True on that page load, until AuthenticatedApp clears the flag. */
export const isPostRegistrationLoad = () => {
	try {
		return sessionStorage.getItem(POST_REGISTRATION_LOADER_KEY) === 'true';
	} catch {
		return false;
	}
};
