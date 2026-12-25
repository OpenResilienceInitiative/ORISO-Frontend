// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { UserAvatar } from './UserAvatar';
import { chosenAvatarOf } from '../../utils/avatarChoice';
import {
	COUNSELLOR_AVATAR_FILL,
	COUNSELLOR_AVATAR_INK
} from '../../utils/avatarColours';

vi.mock('../../utils/pseudonymGenerator', async (importOriginal) => {
	const actual =
		await importOriginal<typeof import('../../utils/pseudonymGenerator')>();
	return {
		...actual,
		renderAvatarSvg: vi.fn((avatar: { file: string }) =>
			avatar.file === 'turtle.svg'
				? Promise.reject(new Error('missing'))
				: Promise.resolve('<svg data-testid="motif"></svg>')
		)
	};
});

describe('counsellor avatar (#1047)', () => {
	afterEach(cleanup);

	it('renders the chosen motif instead of the hashed animal', async () => {
		render(
			<UserAvatar
				username="lena"
				displayName="Lena Beispiel"
				userId="@lena:oriso.example"
				choice={chosenAvatarOf({ avatarKind: 'ICON', avatarId: 'fox' })}
			/>
		);

		const avatar = await screen.findByTestId('counsellor-avatar');
		await waitFor(() =>
			expect(avatar.getAttribute('data-avatar-kind')).toBe('ICON')
		);
		expect(avatar.querySelector('svg')).not.toBeNull();
	});

	it('renders the initials on the raw brand pair, never a per-mode token', () => {
		render(
			<UserAvatar
				username="lena"
				displayName="Lena Beispiel"
				userId="@lena:oriso.example"
				choice={chosenAvatarOf({ avatarKind: 'INITIALS' })}
			/>
		);

		const avatar = screen.getByTestId('counsellor-avatar');
		expect(avatar.textContent).toBe('LB');
		// Frank, 2026-12-01: the Träger's raw brand, never the per-mode
		// `--m3-primary`, so dark mode and contrast cannot change it.
		expect(avatar.style.background).toBe(COUNSELLOR_AVATAR_FILL);
		expect(avatar.style.color).toBe(COUNSELLOR_AVATAR_INK);
		expect(avatar.getAttribute('style')).not.toContain('--m3-');
	});

	it('reads the initials from the avatar name when the label is something else', () => {
		render(
			<UserAvatar
				username="lena"
				// The session list labels this avatar with the topic.
				displayName="Schuldnerberatung"
				avatarDisplayName="Lena Beispiel"
				userId="@lena:oriso.example"
				choice={chosenAvatarOf({ avatarKind: 'INITIALS' })}
			/>
		);

		expect(screen.getByTestId('counsellor-avatar').textContent).toBe('LB');
	});

	it('falls back to the initials when the chosen motif cannot be loaded', async () => {
		render(
			<UserAvatar
				username="lena"
				displayName="Lena Beispiel"
				userId="@lena:oriso.example"
				choice={chosenAvatarOf({
					avatarKind: 'ICON',
					avatarId: 'turtle'
				})}
			/>
		);

		const avatar = screen.getByTestId('counsellor-avatar');
		await waitFor(() => expect(avatar.textContent).toBe('LB'));
	});

	it('leaves a consultant without a choice on the animal icon — no regression', () => {
		render(
			<UserAvatar
				username="lena"
				displayName="Lena Beispiel"
				userId="@lena:oriso.example"
			/>
		);

		expect(screen.queryByTestId('counsellor-avatar')).toBeNull();
		expect(screen.getByTestId('user-avatar')).not.toBeNull();
	});

	it('keeps PICTURE on the previous rendering until its upload ships', () => {
		render(
			<UserAvatar
				username="lena"
				displayName="Lena Beispiel"
				userId="@lena:oriso.example"
				choice={chosenAvatarOf({
					avatarKind: 'PICTURE',
					avatarId: 'picture-1'
				})}
			/>
		);

		expect(screen.queryByTestId('counsellor-avatar')).toBeNull();
	});
});
