import { useLayoutEffect, useSyncExternalStore } from 'react';
import {
	readLoginCurtain,
	type LoginHandoverCurtain,
	type LoginThreadMark
} from './loginHandoverCurtain';
import type { LoginPagePicture } from './loginPagePicture';
import {
	displayStorageKey,
	parseDisplayPreferences
} from '../../features/personal-display/preferences';
import { getAuthenticatedPreferenceIdentity } from '../../utils/authenticatedTenant';

export {
	captureLoginCurtain,
	settleLoginStage,
	type LoginHandoverCurtain
} from './loginHandoverCurtain';

/**
 * The login handover (#2272): one calm loading screen from the moment Keycloak accepts
 * the credentials until the authenticated app is ready.
 *
 * Without it a sign-in flickered: the tenant switch put a white modal over the
 * red login page, the login page came back while the Matrix token and the user
 * data loaded, the document load to /app showed a blank page, and the app then
 * booted behind yet another spinner.
 *
 * The screen lives on both sides of that document load (#1402 keeps it a real
 * load). The login page marks the handover in sessionStorage right before it
 * leaves; `app.html` reads the mark before any script loads and paints the
 * same background, and this store starts out active on the new document, so
 * `LoginHandoverGate` shows the screen again on the first React frame. The app
 * ends it once it is ready, or when it gives up and goes back to the login.
 */

export const LOGIN_HANDOVER_STORAGE_KEY = 'oriso.loginHandover';
/** The class `app.html` sets on <html> while a handover is pending. */
export const LOGIN_HANDOVER_HTML_CLASS = 'oriso-login-handover';
/** A mark older than this is stale (closed tab, failed load) and is ignored. */
export const LOGIN_HANDOVER_MAX_AGE_MS = 30_000;

/** The still `app.html` paints during the document load. */
export const LOGIN_HANDOVER_SPLASH_ID = 'loginHandoverSplash';

/** The colour scheme the app opens in: the person's saved one (#2774). */
export type LoginHandoverScheme = 'light' | 'dark';

interface StoredHandover {
	at: number;
	scheme?: LoginHandoverScheme;
	curtain?: LoginHandoverCurtain;
	page?: LoginPagePicture;
	thread?: LoginThreadMark;
	background?: string;
	animation?: { src: string; rect: SnapshotRect };
	label?: { text: string; rect: SnapshotRect; font: string; color: string };
}

const getStorage = (): Storage | null => {
	try {
		return window.sessionStorage;
	} catch {
		return null;
	}
};

export const readPendingLoginHandover = (
	storage: Pick<Storage, 'getItem'> | null = getStorage(),
	now: number = Date.now()
): StoredHandover | null => {
	try {
		const raw = storage?.getItem(LOGIN_HANDOVER_STORAGE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as StoredHandover;
		if (typeof parsed?.at !== 'number') return null;
		const age = now - parsed.at;
		if (age < 0 || age >= LOGIN_HANDOVER_MAX_AGE_MS) return null;
		const { curtain, scheme, ...rest } = parsed;
		const appearance = readLoginCurtain(curtain);
		const known = scheme === 'light' || scheme === 'dark' ? { scheme } : {};
		return appearance
			? { ...rest, ...known, curtain: appearance }
			: { ...rest, ...known };
	} catch {
		return null;
	}
};

const pendingOnLoad =
	typeof window !== 'undefined' ? readPendingLoginHandover() : null;
let active = !!pendingOnLoad;
let sourceCurtain: LoginHandoverCurtain | undefined;

/**
 * The label the login page showed. The app document may speak the profile's
 * language already; switching words mid-screen read as a second screen.
 */
export const getContinuedLoginHandoverLabel = () =>
	pendingOnLoad?.label?.text || undefined;

let handoverScheme: LoginHandoverScheme | undefined;

const systemScheme = (): LoginHandoverScheme =>
	window.matchMedia?.('(prefers-color-scheme: dark)').matches
		? 'dark'
		: 'light';

/**
 * Reads the person's saved colour scheme as soon as the token names them, so
 * `persistLoginHandover` can hand it to the app document: `app.html` paints
 * the app's shell in it from the first frame. The app itself only knows it
 * once it has mounted and hashed its storage key (#2774). "System" and no
 * saved choice both mean the system's scheme.
 */
export const rememberLoginHandoverScheme = async () => {
	handoverScheme = undefined;
	try {
		const identity = getAuthenticatedPreferenceIdentity();
		const saved = identity
			? parseDisplayPreferences(
					window.localStorage.getItem(
						await displayStorageKey(identity)
					)
				).scheme
			: 'system';
		handoverScheme = saved === 'system' ? systemScheme() : saved;
	} catch {
		handoverScheme = systemScheme();
	}
};
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const isLoginHandoverActive = () => active;

export const useLoginHandoverActive = () =>
	useSyncExternalStore(subscribe, isLoginHandoverActive, () => false);

const hasSourceCurtain = () => Boolean(sourceCurtain);
export const useLoginHandoverSourceCurtain = () =>
	useSyncExternalStore(subscribe, hasSourceCurtain, () => false);

/**
 * What the screen still waits for once the app is ready: the signed-in
 * tenant's theme (else the white theme modal shows as it fades out) and the
 * first content, e.g. the session list (else it pops in during the fade).
 */
const holds = new Set<string>();
// Ends as soon as content that registered within the grace has loaded.
let contentSeen = false;
let finishRequested = false;
let finishGrace = 0;
let finishCap = 0;
let finishSettle = 0;
let detailCap = 0;

/**
 * How long after "ready" the first content may take to mount and register
 * (the session list mounted 19 ms after it on Dev, behind a route change).
 */
export const LOGIN_HANDOVER_CONTENT_GRACE_MS = 250;
/**
 * Content is never worth waiting for longer than this after "ready". The
 * thread runs on meanwhile; on a slow phone the previews took over 8 s to
 * decrypt (#2774), and an earlier opening showed them change.
 */
export const LOGIN_HANDOVER_FINISH_MAX_WAIT_MS = 15_000;
/**
 * Holds hand over to each other while content settles: one card lets go a
 * moment before the next one registers (#2774). The screen ends only after
 * this long without any.
 */
export const LOGIN_HANDOVER_SETTLE_MS = 300;
/**
 * Once the list itself is there, what its cards still read (a last-message
 * preview, a running call's state) keeps the screen up only this long. The
 * screen is there to cover the app while it builds up, not to wait for every
 * card: on Dev the previews of five cards waited about 10 s for the first
 * Matrix sync and then only said "encrypted" (4 Dec 2026).
 */
export const LOGIN_HANDOVER_DETAIL_MAX_WAIT_MS = 1_500;
/** Holds of single cards, as opposed to the theme and the lists. */
const DETAIL_HOLD = /^(?:sessionPreview|runningCall):/;

const clearFinish = () => {
	finishRequested = false;
	contentSeen = false;
	if (typeof window === 'undefined') return;
	window.clearTimeout(finishGrace);
	window.clearTimeout(finishCap);
	window.clearTimeout(finishSettle);
	window.clearTimeout(detailCap);
	finishGrace = 0;
	finishCap = 0;
	finishSettle = 0;
	detailCap = 0;
};

const isFinished = () => finishRequested && !finishGrace && holds.size === 0;

/**
 * Runs while only cards hold the screen. It keeps running while one card
 * hands over to the next, so a row of cards cannot stretch the wait.
 */
const limitDetailWait = () => {
	const waitsForMore = [...holds].some((key) => !DETAIL_HOLD.test(key));
	if (!finishRequested || finishGrace || waitsForMore) {
		window.clearTimeout(detailCap);
		detailCap = 0;
		return;
	}
	if (detailCap || holds.size === 0) return;
	detailCap = window.setTimeout(() => {
		detailCap = 0;
		clearLoginHandover(true);
	}, LOGIN_HANDOVER_DETAIL_MAX_WAIT_MS);
};

const endIfFinished = () => {
	limitDetailWait();
	if (!isFinished()) {
		window.clearTimeout(finishSettle);
		finishSettle = 0;
		return;
	}
	if (finishSettle) return;
	finishSettle = window.setTimeout(() => {
		finishSettle = 0;
		if (isFinished()) clearLoginHandover(true);
	}, LOGIN_HANDOVER_SETTLE_MS);
};

/** The credentials were accepted: cover the login page from now on. */
export const beginLoginHandover = (options?: {
	curtain: LoginHandoverCurtain;
}) => {
	clearFinish();
	if (active) return;
	sourceCurtain = readLoginCurtain(options?.curtain);
	active = true;
	emit();
};

/** Keeps the screen up after "ready" while `holding` (see `holds`). */
export const setLoginHandoverHold = (key: string, holding: boolean) => {
	if (holding) {
		holds.add(key);
		if (finishRequested) contentSeen = true;
	} else holds.delete(key);
	if (contentSeen && finishGrace && holds.size === 0) {
		window.clearTimeout(finishGrace);
		finishGrace = 0;
	}
	endIfFinished();
};

/** Set by `TenantThemingLoader` while the tenant theme loads. */
export const setLoginHandoverWaitingForTheme = (waiting: boolean) =>
	setLoginHandoverHold('theme', waiting);

/**
 * First content (a list) keeps the screen up while it loads. A layout effect,
 * so it is in place before the app's ready effect can finish the screen.
 */
export const useHoldLoginHandover = (key: string, holding: boolean) => {
	useLayoutEffect(() => {
		setLoginHandoverHold(key, holding);
	}, [key, holding]);
	useLayoutEffect(() => () => setLoginHandoverHold(key, false), [key]);
};

/**
 * The app is ready: end the screen once the theme and the first content are
 * there too. Content gets `LOGIN_HANDOVER_CONTENT_GRACE_MS` to mount and
 * register (a hold that registers and releases inside it ends the screen as
 * soon as the grace is over), and gives up waiting after
 * `LOGIN_HANDOVER_FINISH_MAX_WAIT_MS`; single cards hold it for
 * `LOGIN_HANDOVER_DETAIL_MAX_WAIT_MS` at most. Failure exits call
 * `endLoginHandover` directly and never wait.
 */
export const finishLoginHandover = () => {
	if (!active) {
		endLoginHandover();
		return;
	}
	if (finishRequested) return;
	finishRequested = true;
	finishCap = window.setTimeout(() => {
		// Keys only (e.g. "sessionPreview:«r4»"), never content.
		console.warn('[loginHandover] opened before', [...holds].join(', '));
		clearLoginHandover(true);
	}, LOGIN_HANDOVER_FINISH_MAX_WAIT_MS);
	finishGrace = window.setTimeout(() => {
		finishGrace = 0;
		endIfFinished();
	}, LOGIN_HANDOVER_CONTENT_GRACE_MS);
};

interface SnapshotRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

const rectOf = (element: Element): SnapshotRect => {
	const r = element.getBoundingClientRect();
	return { x: r.left, y: r.top, w: r.width, h: r.height };
};

const isPainted = (colour: string | undefined) =>
	!!colour && colour !== 'transparent' && colour !== 'rgba(0, 0, 0, 0)';

/**
 * What the screen looks like right now: its background, a still of the
 * loading animation and the label, each with its position. `app.html` paints
 * exactly this until React's screen is back, so the document load shows no
 * gap -- not even the animation disappearing for a moment.
 */
const snapshotHandoverScreen = (): Omit<StoredHandover, 'at'> => {
	const snapshot: Omit<StoredHandover, 'at'> = {};
	try {
		const screen = document.querySelector('.loginHandoverScreen');
		const colour = getComputedStyle(
			screen ?? document.body
		).backgroundColor;
		if (isPainted(colour)) snapshot.background = colour;
		const canvas = screen?.querySelector('canvas');
		if (canvas instanceof HTMLCanvasElement && canvas.width > 0) {
			snapshot.animation = {
				src: canvas.toDataURL('image/png'),
				rect: rectOf(canvas)
			};
		}
		const label = screen?.querySelector('.loading__label');
		if (label instanceof HTMLElement && label.textContent) {
			const style = getComputedStyle(label);
			snapshot.label = {
				text: label.textContent,
				rect: rectOf(label),
				font: style.font,
				color: style.color
			};
		}
	} catch {
		// A partial snapshot still paints the background.
	}
	return snapshot;
};

/**
 * Right before the document load to the app: lets the next document continue
 * the screen (see `app.html`).
 */
export const persistLoginHandover = (standing?: {
	/** The login page as it stands, for app.html to repaint. */
	page?: LoginPagePicture;
	thread?: LoginThreadMark;
}) => {
	const storage = getStorage();
	const at = Date.now();
	const scheme = handoverScheme ?? systemScheme();
	if (sourceCurtain) {
		const mark = {
			at,
			scheme,
			background: sourceCurtain.panelColor,
			curtain: sourceCurtain
		};
		// Over quota: the curtain alone, then a plain loading mark.
		for (const value of [{ ...mark, ...standing }, mark]) {
			try {
				storage?.setItem(
					LOGIN_HANDOVER_STORAGE_KEY,
					JSON.stringify(value)
				);
				return;
			} catch {
				// Try the smaller one.
			}
		}
	}
	const snapshot = snapshotHandoverScreen();
	try {
		storage?.setItem(
			LOGIN_HANDOVER_STORAGE_KEY,
			JSON.stringify({ at, scheme, ...snapshot })
		);
	} catch {
		try {
			// Over quota: the background alone still avoids the white page.
			storage?.setItem(
				LOGIN_HANDOVER_STORAGE_KEY,
				JSON.stringify({ at, background: snapshot.background })
			);
		} catch {
			// Without storage the next document simply boots without it.
		}
	}
};

/** How long the curtain takes; app.html moves it over the same time. */
export const LOGIN_HANDOVER_SWEEP_MS = 520;

/** Tells app.html to stop the thread's worker, then removes the still. */
const endSplash = (splash: HTMLElement | null) => {
	splash?.dispatchEvent(new Event('oriso:login-thread-end'));
	splash?.remove();
};

const getSplash = () => document.getElementById(LOGIN_HANDOVER_SPLASH_ID);

export const isLoginHandoverDocumentCurtain = () =>
	typeof document !== 'undefined' &&
	Boolean(getSplash()?.dataset.loginCurtain);

/** Removes the still that `app.html` painted, once React's screen is up. */
export const removeLoginHandoverSplash = () => {
	if (typeof document === 'undefined') return;
	endSplash(getSplash());
};

const clearLoginHandover = (ready: boolean) => {
	clearFinish();
	sourceCurtain = undefined;
	try {
		getStorage()?.removeItem(LOGIN_HANDOVER_STORAGE_KEY);
	} catch {
		// nothing to clean up
	}
	if (typeof document !== 'undefined') {
		const html = document.documentElement;
		html.classList.remove(LOGIN_HANDOVER_HTML_CLASS);
		html.style.background = '';
		Reflect.deleteProperty(window, '__orisoLoginHandover');
		const curtain =
			ready && isLoginHandoverDocumentCurtain() ? getSplash() : null;
		if (
			curtain &&
			!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
		) {
			curtain.dataset.phase = 'revealing';
			// The curtain sweeps the page and the thread away (app.html). A timer
			// also cleans up when a tab is hidden mid-reveal.
			window.setTimeout(
				() => endSplash(curtain),
				LOGIN_HANDOVER_SWEEP_MS
			);
		} else {
			removeLoginHandoverSplash();
		}
	}
	if (!active) return;
	active = false;
	emit();
};

/** The sign-in failed or gave up: show what is underneath now. */
export const endLoginHandover = () => clearLoginHandover(false);

/** Test-only: reset the module state between cases. */
export const resetLoginHandoverForTests = (value = false) => {
	holds.clear();
	clearFinish();
	sourceCurtain = undefined;
	handoverScheme = undefined;
	active = value;
	emit();
};
