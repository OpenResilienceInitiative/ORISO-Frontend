// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { RailPinSessionEndedError, useRailPin } from './railPin';
import {
	callEventListeners,
	EVENT_SESSION_TEARDOWN
} from '../../utils/eventHandler';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';

vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn()
}));

/** A signed-in access token for a Keycloak session (only its claims matter). */
const accessToken = (sid: string, sub = 'account-a') =>
	[
		'header',
		btoa(JSON.stringify({ iss: 'https://auth.test', sid, sub }))
			.replace(/\+/g, '-')
			.replace(/\//g, '_')
			.replace(/=+$/, ''),
		'signature'
	].join('.');

/** The access token in the shared auth cookie; another tab may change it. */
let cookieToken: string | undefined = accessToken('session-a');
vi.mock('../../components/sessionCookie/accessSessionCookie', () => ({
	getValueFromCookie: (name: string) =>
		name === 'keycloak' ? cookieToken : undefined
}));

/** What each PATCH asked to save, without the request options. */
const patches = () =>
	vi.mocked(apiPatchUserData).mock.calls.map(([data]) => data);

const user = (overrides: Partial<UserDataInterface> = {}): UserDataInterface =>
	({
		userId: 'consultant-1',
		userName: 'beratende',
		grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
		...overrides
	}) as UserDataInterface;

/** Both switches on one profile page, over real context state. */
let setProfile: (data: UserDataInterface) => void = () => undefined;

const renderProfile = (initial: UserDataInterface) => {
	let latest = initial;
	const ProfileProvider = ({ children }: { children: React.ReactNode }) => {
		const [userData, setUserData] = useState(initial);
		latest = userData;
		setProfile = setUserData;
		return (
			<UserDataContext.Provider
				value={{
					userData,
					setUserData,
					reloadUserData: async () => userData
				}}
			>
				{children}
			</UserDataContext.Provider>
		);
	};
	const view = renderHook(
		() => ({
			language: useRailPin('languageViaSidebar'),
			display: useRailPin('displayViaSidebar')
		}),
		{ wrapper: ProfileProvider }
	);
	return { ...view, profileData: () => latest };
};

/** A PATCH that waits until the test settles it. */
const pendingPatch = () => {
	let settle: { resolve: () => void; reject: (e: Error) => void } = {
		resolve: () => undefined,
		reject: () => undefined
	};
	const promise = new Promise<void>((resolve, reject) => {
		settle = { resolve, reject };
	});
	return { promise, settle: () => settle };
};

describe('useRailPin rollback', () => {
	beforeEach(() => {
		vi.mocked(apiPatchUserData).mockReset();
		cookieToken = accessToken('session-a');
	});

	it('a failed language PATCH keeps the display change saved meanwhile', async () => {
		const languagePatch = pendingPatch();
		vi.mocked(apiPatchUserData).mockImplementation((data) =>
			'languageViaSidebar' in data
				? languagePatch.promise
				: Promise.resolve()
		);
		const { result, profileData } = renderProfile(
			user({ languageViaSidebar: true, displayViaSidebar: true })
		);

		let language: Promise<void> = Promise.resolve();
		act(() => {
			language = result.current.language[1](false);
		});
		await act(() => result.current.display[1](false));
		expect(profileData().displayViaSidebar).toBe(false);

		let failure: unknown;
		await act(async () => {
			languagePatch.settle().reject(new Error('500'));
			await language.catch((error) => (failure = error));
		});

		expect(failure).toBeInstanceOf(Error);
		expect(profileData().languageViaSidebar).toBe(true);
		expect(profileData().displayViaSidebar).toBe(false);
		expect(result.current.display[0]).toBe(false);
	});

	it('sends PATCHes of one field one after another, in the order chosen', async () => {
		const first = pendingPatch();
		vi.mocked(apiPatchUserData)
			.mockImplementationOnce(() => first.promise)
			.mockImplementation(() => Promise.resolve());
		const { result, profileData } = renderProfile(
			user({ languageViaSidebar: true })
		);

		let off: Promise<void> = Promise.resolve();
		let on: Promise<void> = Promise.resolve();
		act(() => {
			off = result.current.language[1](false);
		});
		act(() => {
			on = result.current.language[1](true);
		});
		// The second waits until the server answered the first.
		expect(apiPatchUserData).toHaveBeenCalledTimes(1);
		expect(profileData().languageViaSidebar).toBe(true);

		await act(async () => {
			first.settle().resolve();
			await Promise.all([off, on]);
		});
		expect(patches()).toEqual([
			{ languageViaSidebar: false },
			{ languageViaSidebar: true }
		]);
		expect(profileData().languageViaSidebar).toBe(true);
	});

	it.each([
		['the first fails, the second is saved', 'reject', 'resolve', true],
		['the first is saved, the second fails', 'resolve', 'reject', false],
		['both fail', 'reject', 'reject', true]
	] as const)(
		'two quick toggles (off, on): %s, so it shows what the server has',
		async (_case, firstOutcome, secondOutcome, expected) => {
			const first = pendingPatch();
			const second = pendingPatch();
			vi.mocked(apiPatchUserData)
				.mockImplementationOnce(() => first.promise)
				.mockImplementationOnce(() => second.promise);
			const { result, profileData } = renderProfile(
				user({ languageViaSidebar: true })
			);

			let off: Promise<void> = Promise.resolve();
			let on: Promise<void> = Promise.resolve();
			act(() => {
				off = result.current.language[1](false);
			});
			act(() => {
				on = result.current.language[1](true);
			});
			await act(async () => {
				if (firstOutcome === 'reject') {
					first.settle().reject(new Error('500'));
				} else first.settle().resolve();
				await off.catch(() => undefined);
			});
			await act(async () => {
				if (secondOutcome === 'reject') {
					second.settle().reject(new Error('500'));
				} else second.settle().resolve();
				await on.catch(() => undefined);
			});

			expect(profileData().languageViaSidebar).toBe(expected);
			expect(result.current.language[0]).toBe(expected);
		}
	);

	it('a late failure keeps user data that changed meanwhile', async () => {
		const languagePatch = pendingPatch();
		vi.mocked(apiPatchUserData).mockImplementation(
			() => languagePatch.promise
		);
		const { result, profileData, rerender } = renderProfile(
			user({ languageViaSidebar: true, userName: 'before' })
		);

		let language: Promise<void> = Promise.resolve();
		act(() => {
			language = result.current.language[1](false);
		});
		act(() => {
			setProfile({ ...profileData(), userName: 'after' });
		});
		rerender();
		await act(async () => {
			languagePatch.settle().reject(new Error('500'));
			await language.catch(() => undefined);
		});

		expect(profileData().languageViaSidebar).toBe(true);
		expect(profileData().userName).toBe('after');
	});
	it('a write queued before sign-out is never sent in the next session', async () => {
		const first = pendingPatch();
		vi.mocked(apiPatchUserData)
			.mockImplementationOnce(() => first.promise)
			.mockImplementation(() => Promise.resolve());
		const { result } = renderProfile(user({ languageViaSidebar: true }));

		let off: Promise<void> = Promise.resolve();
		let on: Promise<void> = Promise.resolve();
		let failure: unknown;
		act(() => {
			off = result.current.language[1](false);
		});
		act(() => {
			// Caught at once: it rejects while the first PATCH settles.
			on = result.current.language[1](true).catch((error) => {
				failure = error;
			});
		});
		await act(async () => {
			await callEventListeners(EVENT_SESSION_TEARDOWN);
			first.settle().resolve();
			await off;
		});
		await act(() => on);

		expect(failure).toBeInstanceOf(RailPinSessionEndedError);
		expect(patches()).toEqual([{ languageViaSidebar: false }]);
	});
	it('a write queued before another tab switched the account is never sent', async () => {
		const first = pendingPatch();
		vi.mocked(apiPatchUserData)
			.mockImplementationOnce(() => first.promise)
			.mockImplementation(() => Promise.resolve());
		const { result, profileData } = renderProfile(
			user({ languageViaSidebar: true })
		);

		let off: Promise<void> = Promise.resolve();
		let on: Promise<void> = Promise.resolve();
		let failure: unknown;
		act(() => {
			off = result.current.language[1](false);
		});
		act(() => {
			// Caught at once: it rejects while the first PATCH settles.
			on = result.current.language[1](true).catch((error) => {
				failure = error;
			});
		});
		await act(async () => {
			// No teardown event here: a peer tab signed out and in again.
			cookieToken = accessToken('session-b', 'account-b');
			first.settle().resolve();
			await off;
		});
		await act(() => on);

		expect(failure).toBeInstanceOf(RailPinSessionEndedError);
		expect(patches()).toEqual([{ languageViaSidebar: false }]);
		// Nothing is rolled back into the next account's view either.
		expect(profileData().languageViaSidebar).toBe(true);
	});
	it('a queued write is sent with exactly the access token it was checked against', async () => {
		const first = pendingPatch();
		vi.mocked(apiPatchUserData)
			.mockImplementationOnce(() => first.promise)
			.mockImplementation(() => Promise.resolve());
		const { result } = renderProfile(user({ languageViaSidebar: true }));

		let off: Promise<void> = Promise.resolve();
		let on: Promise<void> = Promise.resolve();
		act(() => {
			off = result.current.language[1](false);
		});
		act(() => {
			on = result.current.language[1](true);
		});
		// Same Keycloak session, rotated token: still this session's write.
		const refreshed = accessToken('session-a') + '-refreshed';
		cookieToken = refreshed;
		await act(async () => {
			first.settle().resolve();
			await Promise.all([off, on]);
		});

		expect(vi.mocked(apiPatchUserData).mock.calls[1]).toEqual([
			{ languageViaSidebar: true },
			{ accessToken: refreshed }
		]);
	});

	it('a queued write is not sent when the cookie holds no access token', async () => {
		const first = pendingPatch();
		vi.mocked(apiPatchUserData)
			.mockImplementationOnce(() => first.promise)
			.mockImplementation(() => Promise.resolve());
		const { result } = renderProfile(user({ languageViaSidebar: true }));

		let off: Promise<void> = Promise.resolve();
		let on: Promise<void> = Promise.resolve();
		let failure: unknown;
		act(() => {
			off = result.current.language[1](false);
		});
		act(() => {
			on = result.current.language[1](true).catch((error) => {
				failure = error;
			});
		});
		await act(async () => {
			cookieToken = undefined;
			first.settle().resolve();
			await off;
		});
		await act(() => on);

		expect(failure).toBeInstanceOf(RailPinSessionEndedError);
		expect(patches()).toEqual([{ languageViaSidebar: false }]);
	});
});
