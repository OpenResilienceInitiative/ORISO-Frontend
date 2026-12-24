import isString from 'lodash/isString';

// An opaque revision is shared by the tabs. Only the server can read the
// separate HttpOnly cookie. The short-lived bearer stays in this document.
export const SESSION_SELECTOR = '__Host-oriso-active';
const guestSelector = '__Host-oriso-return';
let guestRevision = 0;
const cookieAttrs = '; Path=/; Secure; SameSite=Strict';
const validId = /^[a-zA-Z0-9_-]{32}$/;

interface Session {
	id: string;
	access: string;
	accessUntil: number;
	refreshUntil: number;
}

let memory: Session | null = null;
let revision = 0;
const closing = new Map<string, Promise<Response>>();

const selector = (name: string): string | null => {
	if (typeof document === 'undefined') return null;
	const prefix = name + '=';
	const values = document.cookie
		.split(';')
		.map((p) => p.trim())
		.filter((p) => p.startsWith(prefix));
	if (values.length !== 1) return null;
	const id = values[0].slice(prefix.length);
	return validId.test(id) ? id : null;
};

export const protectedId = () =>
	selector(SESSION_SELECTOR) ?? selector(guestSelector);

export const currentSession = (): Session | null => {
	if (memory && protectedId() !== memory.id) memory = null;
	return memory;
};

// A revision without a matching in-memory session belongs to another
// document. Only restoreSession at startup can adopt that revision.
export const hasPeerSession = () => {
	const id = protectedId();
	return Boolean(id && id !== memory?.id);
};

export const dropSessionMemory = () => {
	revision++;
	memory = null;
};

function post(
	action: 'begin' | 'resume' | 'end' | 'return' | 'window',
	id: string,
	payload: Record<string, string | number>,
	signal?: AbortSignal
) {
	return fetch('/app-session/' + action, {
		method: 'POST',
		credentials: 'same-origin',
		cache: 'no-store',
		redirect: 'error',
		referrerPolicy: 'origin',
		keepalive: action === 'end',
		headers: { 'Content-Type': 'application/json', 'X-Oriso-Session': id },
		body: JSON.stringify(payload),
		signal: signal ?? AbortSignal.timeout(10000)
	});
}

const unavailable = () => new Error('Session temporarily unavailable');

async function readSession(
	response: Response,
	expected?: string
): Promise<Session> {
	if (!response.ok) throw unavailable();
	const { id, access, accessUntil, refreshUntil } = await response.json();
	if (
		!isString(id) ||
		!validId.test(id) ||
		(expected && id !== expected) ||
		!isString(access) ||
		!access ||
		!Number.isSafeInteger(accessUntil) ||
		!Number.isSafeInteger(refreshUntil) ||
		refreshUntil < accessUntil ||
		accessUntil <= Date.now()
	) {
		throw unavailable();
	}
	return { id, access, accessUntil, refreshUntil };
}

export const endSession = (id: string, signal?: AbortSignal) => {
	const running = closing.get(id);
	if (running) return running;
	const pending = post('end', id, {}, signal).finally(() =>
		closing.delete(id)
	);
	closing.set(id, pending);
	return pending;
};

function release(id: string) {
	void endSession(id).catch(() => undefined);
}

function forgetGuestReturn() {
	guestRevision++;
	if (selector(guestSelector))
		document.cookie = guestSelector + '=; Max-Age=0' + cookieAttrs;
}

// An open tab keeps the ordinary session for the sign-out handlers. Only
// a verified guest may additionally resume after closing the browser.
export async function syncGuestReturn(until: number) {
	const session = currentSession();
	if (!session) return;
	if (until === 0) forgetGuestReturn();
	const turn = ++guestRevision;
	const valid = () =>
		turn === guestRevision && session.id === currentSession()?.id;
	try {
		const remainingMs = until === 0 ? 0 : until - Date.now();
		if (remainingMs < 0 || (remainingMs === 0 && until !== 0)) return;
		const result = await post('window', session.id, { remainingMs });
		if (!until || !valid()) return;
		if (!result.ok) {
			if (result.status === 401 || result.status === 403)
				forgetGuestReturn();
			return;
		}
		const { remainingMs: accepted } = await result.json();
		if (
			!valid() ||
			!Number.isSafeInteger(accepted) ||
			accepted > 900000 ||
			accepted <= 0 ||
			until <= Date.now()
		)
			return;
		document.cookie =
			guestSelector +
			'=' +
			session.id +
			'; Expires=' +
			new Date(Math.min(until, Date.now() + accepted)).toUTCString() +
			cookieAttrs;
	} catch {
		// A temporary outage must never extend the previous deadline.
	}
}

function clear() {
	forgetGuestReturn();
	dropSessionMemory();
	document.cookie = SESSION_SELECTOR + '=; Max-Age=0' + cookieAttrs;
}

export const forgetSession = () => {
	const id = protectedId();
	if (!id || hasPeerSession()) {
		dropSessionMemory();
		return;
	}
	clear();
	release(id);
};

export const loginRevision = () => revision;

export async function beginSession(
	access: string,
	refresh: string,
	isCurrent: () => boolean
) {
	if (window.location.protocol !== 'https:') throw unavailable();
	const previous = protectedId();
	const attempt = revision;
	const valid = () =>
		isCurrent() && previous === protectedId() && revision === attempt;
	if (!valid()) return false;
	const opened = await readSession(
		await post('begin', 'begin', { access, refresh })
	);
	let accepted = false;
	try {
		if (!valid()) return false;
		// Confirm that the browser accepted the private cookie before
		// publishing the public selector or replacing an existing account.
		const confirmed = await readSession(
			await post('resume', opened.id, {}),
			opened.id
		);
		if (!valid()) return false;
		document.cookie = SESSION_SELECTOR + '=' + confirmed.id + cookieAttrs;
		if (protectedId() !== confirmed.id) throw unavailable();
		forgetGuestReturn();
		revision++;
		memory = confirmed;
		accepted = true;
		if (previous) release(previous);
		return true;
	} finally {
		if (!accepted) release(opened.id);
	}
}

function retired(response: Response) {
	return (
		response.status === 401 ||
		(response.status === 410 &&
			response.headers.get('X-Oriso-Session-Mode') === 'off')
	);
}

export async function restoreSession() {
	const id = protectedId();
	if (!id) return;
	const attempt = revision;
	// Some browsers restore session cookies at restart. Reconfirm any
	// guest ticket with the server even when the ordinary cookie survived.
	const returning = selector(guestSelector) === id;
	const response = await post(returning ? 'return' : 'resume', id, {});
	const valid = () => protectedId() === id && revision === attempt;
	if (!valid()) throw unavailable();
	if (retired(response)) {
		clear();
		return;
	}
	const session = await readSession(response, id);
	if (!valid()) throw unavailable();
	if (returning) {
		document.cookie = SESSION_SELECTOR + '=' + id + cookieAttrs;
		if (selector(SESSION_SELECTOR) !== id) throw unavailable();
	}
	memory = session;
}

// One tab may finish logging out or replace the current login while the
// previous refresh is in flight. Never publish that result into another tab.
export async function renewSession(isCurrent: () => boolean) {
	const session = currentSession();
	if (!session || !isCurrent()) return false;
	const response = await post('resume', session.id, {});
	const valid = () =>
		isCurrent() &&
		session === currentSession() &&
		session.refreshUntil > Date.now();
	if (!valid()) return false;
	if (retired(response)) {
		clear();
		return false;
	}
	const renewed = await readSession(response, session.id);
	if (!valid()) return false;
	memory = renewed;
	return true;
}
