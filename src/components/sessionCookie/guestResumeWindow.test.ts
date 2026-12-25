// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	closeGuestResumeWindow,
	GUEST_RESUME_WINDOW_MS,
	guestResumeMaxAgeSeconds,
	keepGuestResumeWindowOpen
} from './guestResumeWindow';
import { deleteCookieByName, setValueInCookie } from './accessSessionCookie';
import { GUEST_RESUME_UNTIL_KEY } from './guestResumeStorage';

/** `ends: false` plays a sign-out that returned early (one already running). */
const signOut = vi.hoisted(() => ({ calls: [] as unknown[][], ends: true }));
vi.mock('../logout/logout', async () => {
	const cookies = await import('./accessSessionCookie');
	return {
		logout: (...args: unknown[]) => {
			signOut.calls.push(args);
			if (signOut.ends) {
				cookies.deleteCookieByName('keycloak');
				cookies.deleteCookieByName('refreshToken');
			}
			return Promise.resolve();
		}
	};
});

/*
 * Staging demo, Dec 2026: a guest who closed the browser lost the live chat,
 * because the sign-in lived in cookies that end with the browser. For 15
 * minutes after the guest was last seen, the sign-in now survives a closed
 * browser; only for a live-chat guest, and never past an end or a sign-out.
 */
/** A Keycloak-shaped token for this user (unsigned: only the payload is read). */
const tokenFor = (sub: string, tag: string) =>
	`h.${btoa(JSON.stringify({ sub, tag }))
		.replace(/=+$/, '')
		.replace(/\+/g, '-')
		.replace(/\//g, '_')}.s`;
const GUEST_ACCESS_1 = tokenFor('guest-1', 'access-1');
const GUEST_ACCESS_2 = tokenFor('guest-1', 'access-2');

const cookieWrites = () => {
	const writes: string[] = [];
	const descriptor = Object.getOwnPropertyDescriptor(
		Document.prototype,
		'cookie'
	)!;
	const spy = vi
		.spyOn(document, 'cookie', 'set')
		.mockImplementation((value: string) => {
			writes.push(value);
			descriptor.set!.call(document, value);
		});
	return { writes, restore: () => spy.mockRestore() };
};

describe('the guest resume window', () => {
	beforeEach(() => {
		localStorage.clear();
		setValueInCookie('keycloak', GUEST_ACCESS_1);
		setValueInCookie('refreshToken', 'refresh-1');
	});
	afterEach(() => {
		closeGuestResumeWindow();
		localStorage.clear();
	});

	it('is closed by default: sign-in cookies end with the browser', () => {
		expect(guestResumeMaxAgeSeconds()).toBeNull();
	});

	it('keeps the sign-in cookies for 15 minutes after the guest was last seen', () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_000_000);
		const { writes, restore } = cookieWrites();
		try {
			keepGuestResumeWindowOpen();
		} finally {
			restore();
			vi.useRealTimers();
		}
		expect(GUEST_RESUME_WINDOW_MS).toBe(15 * 60 * 1000);
		expect(guestResumeMaxAgeSeconds(1_000_000)).toBe(900);
		expect(guestResumeMaxAgeSeconds(1_000_000 + 60_000)).toBe(840);
		// Two minutes past the window: the sign-out at its end still holds
		// the tokens it needs to end the session on the server (review, #2932).
		expect(
			writes.find((w) => w.startsWith(`keycloak=${GUEST_ACCESS_1}`))
		).toContain('max-age=1020');
		expect(
			writes.find((w) => w.startsWith('refreshToken=refresh-1'))
		).toContain('max-age=1020');
	});

	it('is shut once the 15 minutes are over', () => {
		keepGuestResumeWindowOpen(1_000_000);
		expect(
			guestResumeMaxAgeSeconds(1_000_000 + GUEST_RESUME_WINDOW_MS)
		).toBeNull();
	});

	it('gives a renewed token the same lifetime', () => {
		keepGuestResumeWindowOpen(Date.now());
		const { writes, restore } = cookieWrites();
		try {
			setValueInCookie('keycloak', GUEST_ACCESS_2);
		} finally {
			restore();
		}
		expect(writes[0].startsWith(`keycloak=${GUEST_ACCESS_2};`)).toBe(true);
		expect(writes[0]).toMatch(/max-age=\d+/);
	});

	it('turns the cookies back into browser-session cookies when closed', () => {
		keepGuestResumeWindowOpen(Date.now());
		const { writes, restore } = cookieWrites();
		try {
			closeGuestResumeWindow();
		} finally {
			restore();
		}
		expect(guestResumeMaxAgeSeconds()).toBeNull();
		const keycloak = writes.find((w) =>
			w.startsWith(`keycloak=${GUEST_ACCESS_1}`)
		);
		expect(keycloak).toBeDefined();
		expect(keycloak).not.toContain('max-age');
	});

	it.each([['a counsellor'], ['a registered asker'], ['another guest']])(
		'never stretches the sign-in of %s on this browser, and shuts the window',
		(who) => {
			// A guest closed the browser mid-chat; someone else signs in here.
			keepGuestResumeWindowOpen(Date.now());
			const { writes, restore } = cookieWrites();
			try {
				setValueInCookie('keycloak', tokenFor(who, 'other'));
				setValueInCookie('refreshToken', 'refresh-other');
			} finally {
				restore();
			}
			expect(writes.some((w) => w.includes('max-age'))).toBe(false);
			expect(guestResumeMaxAgeSeconds()).toBeNull();
		}
	);

	it('never stretches cookies other than the sign-in', () => {
		keepGuestResumeWindowOpen(Date.now());
		const { writes, restore } = cookieWrites();
		try {
			setValueInCookie('lang', 'de');
		} finally {
			restore();
		}
		expect(writes[0]).not.toContain('max-age');
	});
});

describe('signing out', () => {
	it('closes the window, so the next sign-in on this browser is not stretched', async () => {
		const { purgeAppWebStorage } = await import(
			'../../services/clientStorageHygiene'
		);
		keepGuestResumeWindowOpen(Date.now());
		purgeAppWebStorage();
		expect(guestResumeMaxAgeSeconds()).toBeNull();
	});
});

describe('while a guest is in their live chat', () => {
	afterEach(() => {
		closeGuestResumeWindow();
		vi.useRealTimers();
	});

	it('keeps the window open from their last sign of life, and closes it when they are done', async () => {
		const { renderHook } = await import('@testing-library/react');
		const { useGuestResumeWindow } = await import('./guestResumeWindow');
		vi.useFakeTimers();
		vi.setSystemTime(5_000_000);

		const view = renderHook(({ active }) => useGuestResumeWindow(active), {
			initialProps: { active: true }
		});
		expect(guestResumeMaxAgeSeconds(5_000_000)).toBe(900);

		// A minute later, without a sign of life, the window is not moved on:
		// an open tab alone is not the guest (Frank, 9 Dec 2026).
		vi.advanceTimersByTime(60_000);
		expect(guestResumeMaxAgeSeconds(5_060_000)).toBe(840);

		// The chat ended: back to cookies that end with the browser.
		view.rerender({ active: false });
		expect(guestResumeMaxAgeSeconds()).toBeNull();
	});

	it('does nothing for anyone else', async () => {
		const { renderHook } = await import('@testing-library/react');
		const { useGuestResumeWindow } = await import('./guestResumeWindow');
		renderHook(() => useGuestResumeWindow(false));
		expect(guestResumeMaxAgeSeconds()).toBeNull();
	});
});

/*
 * Frank, 9 Dec 2026: after 15 minutes without a sign of life he was not
 * thrown out and could get back into the same session. An open tab kept
 * moving the window on every minute, whether anyone was there or not.
 * Expected: after 15 minutes without a sign of life the guest is signed out
 * and lands at the start of their link, where they begin as a new guest.
 */
describe('a guest who shows no sign of life for 15 minutes', () => {
	const START = 7_000_000;
	beforeEach(() => {
		localStorage.clear();
		signOut.calls = [];
		signOut.ends = true;
		setValueInCookie('keycloak', GUEST_ACCESS_1);
		setValueInCookie('refreshToken', 'refresh-1');
		window.history.replaceState(null, '', '/invite/link-token');
		vi.useFakeTimers();
		vi.setSystemTime(START);
	});
	afterEach(() => {
		closeGuestResumeWindow();
		vi.useRealTimers();
		window.history.replaceState(null, '', '/');
		document.body.replaceChildren();
		deleteCookieByName('keycloak');
		deleteCookieByName('refreshToken');
	});

	const mount = async () => {
		const { renderHook } = await import('@testing-library/react');
		const { useGuestResumeWindow } = await import('./guestResumeWindow');
		return renderHook(() => useGuestResumeWindow(true));
	};

	it('is signed out to the start of their link, although the tab stays open', async () => {
		await mount();

		vi.advanceTimersByTime(GUEST_RESUME_WINDOW_MS - 30_000);
		expect(signOut.calls).toHaveLength(0);

		vi.advanceTimersByTime(60_000);
		expect(signOut.calls).toEqual([
			[true, '/invite/link-token?notice=liveChatInactive']
		]);
	});

	it('stays signed in while they use the page', async () => {
		await mount();

		vi.advanceTimersByTime(10 * 60_000);
		document.dispatchEvent(new Event('keydown'));
		vi.advanceTimersByTime(10 * 60_000);
		expect(signOut.calls).toHaveLength(0);

		vi.advanceTimersByTime(6 * 60_000);
		expect(signOut.calls).toHaveLength(1);
	});

	it('does not get the session back by returning to a tab after the 15 minutes (computer asleep)', async () => {
		await mount();

		// No timer ran while the computer slept; the clock moved on.
		vi.setSystemTime(START + GUEST_RESUME_WINDOW_MS + 60_000);
		document.dispatchEvent(new Event('pointerdown'));
		document.dispatchEvent(new Event('visibilitychange'));

		expect(signOut.calls).toEqual([
			[true, '/invite/link-token?notice=liveChatInactive']
		]);
	});

	it('is signed out when the chat view opens again after the 15 minutes', async () => {
		const { keepGuestResumeWindowOpen: seen } = await import(
			'./guestResumeWindow'
		);
		seen(START);
		// The chat view itself has no link in its address.
		window.history.replaceState(null, '', '/sessions/user/view/abc/1');
		vi.setSystemTime(START + GUEST_RESUME_WINDOW_MS + 1_000);

		await mount();

		expect(signOut.calls).toEqual([
			[true, '/invite/link-token?notice=liveChatInactive']
		]);
	});

	it('is signed out when the chat view first renders before it knows the guest (review, 9 Dec 2026)', async () => {
		const { keepGuestResumeWindowOpen: seen, useGuestResumeWindow } =
			await import('./guestResumeWindow');
		const { renderHook } = await import('@testing-library/react');
		seen(START);
		vi.setSystemTime(START + GUEST_RESUME_WINDOW_MS + 1_000);

		// The server's "guest" answer arrives after the first render.
		const view = renderHook(({ active }) => useGuestResumeWindow(active), {
			initialProps: { active: false }
		});
		view.rerender({ active: true });

		expect(signOut.calls).toHaveLength(1);
	});

	it('goes back to their link from the chat view, where the window has no origin', async () => {
		localStorage.setItem('oriso.invite.session.chat-token', '700');
		window.history.replaceState(null, '', '/sessions/user/view/abc/700');
		await mount();

		vi.advanceTimersByTime(GUEST_RESUME_WINDOW_MS + 30_000);

		expect(signOut.calls).toEqual([
			[true, '/invite/chat-token?notice=liveChatInactive']
		]);
	});

	/*
	 * The stored origin becomes the sign-out's redirect. Only an invite link
	 * of this app may be read back; anything else written into localStorage
	 * falls back to the remembered link.
	 */
	it.each([
		['another site', 'https://evil.example/invite/x'],
		['a protocol-relative URL', '//evil.example/invite/x'],
		['not an invite link', '/sessions/user/view/abc/700']
	])(
		'never signs out to a stored origin that is %s',
		async (_case, origin) => {
			const { signOutExpiredGuest } = await import('./guestResumeWindow');
			localStorage.setItem('oriso.invite.session.link-token', '600');
			localStorage.setItem(
				GUEST_RESUME_UNTIL_KEY,
				JSON.stringify({ until: START, sub: 'guest-1', origin })
			);

			await signOutExpiredGuest();

			expect(signOut.calls).toEqual([
				[true, '/invite/link-token?notice=liveChatInactive']
			]);
		}
	);

	it('does not count the chat scrolling by itself (a new message) as a sign of life', async () => {
		await mount();

		vi.advanceTimersByTime(10 * 60_000);
		document.dispatchEvent(new Event('scroll'));
		vi.advanceTimersByTime(5 * 60_000 + 30_000);

		expect(signOut.calls).toHaveLength(1);
	});

	/* Review on #2932 (10 Dec 2026): logout() returns early when another
	   sign-out is already running or a pre-logout handler cancels it. The
	   window must not count that as done and stop looking. */
	it('tries again when a sign-out ended nothing', async () => {
		signOut.ends = false;
		await mount();

		vi.advanceTimersByTime(GUEST_RESUME_WINDOW_MS + 30_000);
		await vi.advanceTimersByTimeAsync(0);
		expect(signOut.calls).toHaveLength(1);

		signOut.ends = true;
		await vi.advanceTimersByTimeAsync(15_000);
		expect(signOut.calls).toHaveLength(2);

		await vi.advanceTimersByTimeAsync(60_000);
		expect(signOut.calls).toHaveLength(2);
	});

	/* Review on #2932: input inside a call never reaches this document. A
	   guest in a video or audio call is there, also without touching the
	   page around it. */
	it('stays signed in while a call runs', async () => {
		await mount();
		const call = document.createElement('iframe');
		call.className = 'element-call-iframe';
		document.body.append(call);

		vi.advanceTimersByTime(40 * 60_000);
		expect(signOut.calls).toHaveLength(0);

		call.remove();
		vi.advanceTimersByTime(GUEST_RESUME_WINDOW_MS + 30_000);
		expect(signOut.calls).toHaveLength(1);
	});

	/* Review on #2932: a frame keeps focus when the guest walks away. */
	it('does not count a focused frame alone as a sign of life', async () => {
		await mount();
		const embedded = document.createElement('iframe');
		document.body.append(embedded);
		embedded.focus();

		vi.advanceTimersByTime(GUEST_RESUME_WINDOW_MS + 30_000);
		expect(signOut.calls).toHaveLength(1);
	});

	it('tries again when the sign-out on opening the view ended nothing', async () => {
		const { keepGuestResumeWindowOpen: seen } = await import(
			'./guestResumeWindow'
		);
		seen(START);
		vi.setSystemTime(START + GUEST_RESUME_WINDOW_MS + 1_000);
		signOut.ends = false;

		await mount();
		await vi.advanceTimersByTimeAsync(0);
		expect(signOut.calls).toHaveLength(1);

		signOut.ends = true;
		await vi.advanceTimersByTimeAsync(15_000);
		expect(signOut.calls).toHaveLength(2);
	});

	/* Review on #2932: opening the view is not the guest doing anything.
	   Idle 14 minutes in the waiting room, then accepted: one minute left. */
	it('does not move the window on just because the chat view opens', async () => {
		const { keepGuestResumeWindowOpen: seen } = await import(
			'./guestResumeWindow'
		);
		seen(START);
		vi.setSystemTime(START + 14 * 60_000);

		await mount();
		vi.advanceTimersByTime(90_000);

		expect(signOut.calls).toHaveLength(1);
	});

	/* Review on #2932: links of earlier visits can still be remembered. */
	it('goes to the entry page when it cannot tell which link was theirs', async () => {
		localStorage.setItem('oriso.invite.session.link-a', '600');
		localStorage.setItem('oriso.invite.session.link-b', '700');
		window.history.replaceState(null, '', '/sessions/user/view/abc/700');
		await mount();

		vi.advanceTimersByTime(GUEST_RESUME_WINDOW_MS + 30_000);

		expect(signOut.calls).toHaveLength(1);
		expect(signOut.calls[0][1]).not.toContain('/invite/');
	});
});
