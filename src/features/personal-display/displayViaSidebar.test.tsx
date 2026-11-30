// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { useDisplayViaSidebar } from './displayViaSidebar';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';

vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn()
}));

const user = (overrides: Partial<UserDataInterface> = {}): UserDataInterface =>
	({
		userId: 'asker-1',
		userName: 'ratsuchende',
		grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'],
		...overrides
	}) as UserDataInterface;

/** Real state behind the context, like UserDataProvider, minus the GET. */
const renderWithProfile = (initial: UserDataInterface | undefined) => {
	let latest = initial;
	const ProfileProvider = ({ children }: { children: React.ReactNode }) => {
		const [userData, setUserData] = useState(initial);
		latest = userData;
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
	// Two consumers in one tree: the navigation rail and the profile switch.
	const view = renderHook(
		() => ({
			rail: useDisplayViaSidebar(),
			profile: useDisplayViaSidebar()
		}),
		{ wrapper: ProfileProvider }
	);
	return { ...view, profileData: () => latest };
};

describe('"Anzeige in der Menüleiste" lives in the profile and defaults to pinned', () => {
	beforeEach(() => {
		vi.mocked(apiPatchUserData).mockReset();
		vi.mocked(apiPatchUserData).mockResolvedValue(undefined);
	});

	it.each([
		['the backend does not send the field yet', user()],
		['the backend sends null', user({ displayViaSidebar: null })],
		['the backend sends true', user({ displayViaSidebar: true })],
		['user data is not loaded yet', undefined]
	])('is pinned when %s', (_case, initial) => {
		const { result } = renderWithProfile(initial);
		expect(result.current.rail[0]).toBe(true);
		expect(result.current.profile[0]).toBe(true);
	});

	it('is unpinned only by an explicit false', () => {
		const { result } = renderWithProfile(
			user({ displayViaSidebar: false })
		);
		expect(result.current.rail[0]).toBe(false);
	});

	it('unpinning PATCHes {displayViaSidebar:false} and updates every consumer at once', async () => {
		let resolvePatch: () => void = () => undefined;
		vi.mocked(apiPatchUserData).mockImplementation(
			() => new Promise<void>((resolve) => (resolvePatch = resolve))
		);
		const { result, profileData } = renderWithProfile(user());

		let saved: Promise<void> = Promise.resolve();
		act(() => {
			saved = result.current.profile[1](false);
		});
		// Optimistic: the rail drops the item before the server answers.
		expect(result.current.rail[0]).toBe(false);
		expect(apiPatchUserData).toHaveBeenCalledTimes(1);
		expect(apiPatchUserData).toHaveBeenCalledWith({
			displayViaSidebar: false
		});

		await act(async () => {
			resolvePatch();
			await saved;
		});
		expect(result.current.rail[0]).toBe(false);
		expect(profileData()?.displayViaSidebar).toBe(false);
	});

	it('pinning again PATCHes {displayViaSidebar:true}', async () => {
		const { result, profileData } = renderWithProfile(
			user({ displayViaSidebar: false })
		);
		await act(() => result.current.profile[1](true));
		expect(apiPatchUserData).toHaveBeenCalledWith({
			displayViaSidebar: true
		});
		expect(result.current.rail[0]).toBe(true);
		expect(profileData()?.displayViaSidebar).toBe(true);
	});

	it('rolls back and rejects when the PATCH fails', async () => {
		vi.mocked(apiPatchUserData).mockRejectedValue(new Error('500'));
		const { result, profileData } = renderWithProfile(
			user({ displayViaSidebar: true })
		);
		let failure: unknown;
		await act(async () => {
			await result.current.profile[1](false).catch((error) => {
				failure = error;
			});
		});
		expect(failure).toBeInstanceOf(Error);
		expect(result.current.rail[0]).toBe(true);
		expect(profileData()?.displayViaSidebar).toBe(true);
	});
});
