// @vitest-environment jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { UserAvatar } from './UserAvatar';
import { resetConsultantPictures } from './useConsultantPicture';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { AUTHORITIES } from '../../globalState/helpers/stateHelpers';
import { apiGetConsultantPicture } from '../../api/apiGetConsultantPicture';

vi.mock('../../api/apiGetConsultantPicture', () => ({
	apiGetConsultantPicture: vi.fn()
}));

const COUNSELLOR = '0b8f4c1e-7d2a-4f3b-9a10-2c5d6e7f8a90';
const get = vi.mocked(apiGetConsultantPicture);

const renderAs = (authority: string, node: React.ReactElement) =>
	render(
		<UserDataContext.Provider
			value={
				{
					userData: {
						userId: 'viewer',
						grantedAuthorities: [authority]
					}
				} as any
			}
		>
			{node}
		</UserDataContext.Provider>
	);

const avatar = (
	<UserAvatar
		username="kim"
		displayName="Kim Berater"
		userId="@kim:matrix.example"
		pictureOwnerId={COUNSELLOR}
		choice={{ kind: 'initials' }}
	/>
);

beforeEach(() => {
	get.mockReset();
	resetConsultantPictures();
	URL.createObjectURL = vi.fn(() => 'blob:picture');
});
afterEach(cleanup);

describe('counsellor picture (ORISO-UserService#1049)', () => {
	it('shows a published picture to an advice seeker', async () => {
		get.mockResolvedValue(new Blob(['x']));

		renderAs(AUTHORITIES.ASKER_DEFAULT, avatar);

		expect(await screen.findByTestId('counsellor-picture')).toHaveProperty(
			'src',
			'blob:picture'
		);
		expect(get).toHaveBeenCalledWith(COUNSELLOR, false);
	});

	it('asks the staff route for a colleague', async () => {
		get.mockResolvedValue(new Blob(['x']));

		renderAs(AUTHORITIES.CONSULTANT_DEFAULT, avatar);

		await screen.findByTestId('counsellor-picture');
		expect(get).toHaveBeenCalledWith(COUNSELLOR, true);
	});

	it('keeps the avatar when there is no picture to see', async () => {
		get.mockRejectedValue(new Error('CATCH_ALL'));

		renderAs(AUTHORITIES.ASKER_DEFAULT, avatar);
		await vi.waitFor(() => expect(get).toHaveBeenCalled());

		expect(screen.getByTestId('counsellor-avatar')).toBeTruthy();
		expect(screen.queryByTestId('counsellor-picture')).toBeNull();
	});

	it('never asks for an advice seeker', () => {
		renderAs(
			AUTHORITIES.CONSULTANT_DEFAULT,
			<UserAvatar username="ask" userId={COUNSELLOR} />
		);

		expect(get).not.toHaveBeenCalled();
	});

	it('asks for a named counsellor who never saved an avatar choice', async () => {
		get.mockResolvedValue(new Blob(['x']));

		renderAs(
			AUTHORITIES.CONSULTANT_DEFAULT,
			<UserAvatar
				username="kim"
				userId="@kim:matrix.example.org"
				pictureOwnerId={COUNSELLOR}
			/>
		);

		await screen.findByTestId('counsellor-picture');
		expect(get).toHaveBeenCalledWith(COUNSELLOR, true);
	});

	it('marks the avatar until the lookup has been answered', async () => {
		let refuse: (error: Error) => void = () => {};
		get.mockReturnValue(
			new Promise<Blob>((_resolve, reject) => {
				refuse = reject;
			})
		);
		renderAs(AUTHORITIES.ASKER_DEFAULT, avatar);
		const wrapper = screen.getByTestId('user-avatar');
		expect(wrapper.hasAttribute('data-picture-pending')).toBe(true);

		await vi.waitFor(() => expect(get).toHaveBeenCalled());
		refuse(new Error('CATCH_ALL'));

		await vi.waitFor(() =>
			expect(wrapper.hasAttribute('data-picture-pending')).toBe(false)
		);
		expect(screen.getByTestId('counsellor-avatar')).toBeTruthy();
	});
});
