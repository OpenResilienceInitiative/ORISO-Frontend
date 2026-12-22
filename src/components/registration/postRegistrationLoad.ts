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

// A full page load into the app that opens, like a registration's, before the
// account's saved scheme is read: a live chat guest entering the chat. Holds
// the path of that load. app.html reads and drops it on the next page load
// and, on that path only, marks the document with DEVICE_SCHEME_LOAD_MARKER.
export const DEVICE_SCHEME_LOAD_KEY = 'oriso.deviceSchemeLoad';
export const DEVICE_SCHEME_LOAD_MARKER = 'data-oriso-device-scheme-load';

export const markDeviceSchemeLoad = (path: string) => {
	try {
		sessionStorage.setItem(DEVICE_SCHEME_LOAD_KEY, path);
	} catch {
		// Storage blocked: the page follows the app's scheme as before.
	}
};

/** True when this page load keeps the device scheme until the saved one is read. */
export const opensInDeviceScheme = () =>
	isPostRegistrationLoad() ||
	document.documentElement.hasAttribute(DEVICE_SCHEME_LOAD_MARKER);
