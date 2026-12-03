// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { UserAvatar } from './UserAvatar';

vi.mock('../../utils/pseudonymGenerator', async (importOriginal) => {
	const actual =
		await importOriginal<typeof import('../../utils/pseudonymGenerator')>();
	return {
		...actual,
		renderAvatarSvg: vi.fn(() => Promise.resolve('<svg></svg>'))
	};
});

const animalBackground = (wrapper: HTMLElement) =>
	(wrapper.firstElementChild as HTMLElement | null)?.style.background ?? '';

describe('UserAvatar (#1193 Job 4: animal icon, no monogram)', () => {
	afterEach(cleanup);

	it('renders the animal avatar and no letter monogram', () => {
		render(
			<UserAvatar
				username="lisa-simpson"
				displayName="Lisa Simpson"
				userId="@lisa:oriso.example"
			/>
		);
		const avatar = screen.getByRole('img', { name: 'Lisa Simpson' });
		// AnimalAvatar paints the generated background colour on its outer circle.
		expect(animalBackground(avatar)).toMatch(/^rgb\(|^#/);
		// The monogram path used to render "LS" / "L" as text.
		expect(avatar.textContent?.trim()).toBe('');
	});

	it('derives the same animal for the same user id everywhere', () => {
		const { unmount } = render(
			<UserAvatar username="a" displayName="A" userId="@same:x" />
		);
		const first = animalBackground(screen.getByTestId('user-avatar'));
		unmount();
		render(
			<UserAvatar
				username="different-name"
				displayName="Different Name"
				userId="@same:x"
				size="56px"
			/>
		);
		expect(animalBackground(screen.getByTestId('user-avatar'))).toBe(first);
	});

	it('keeps the requested footprint with and without the ring', () => {
		const { rerender } = render(
			<UserAvatar username="u" userId="@u:x" size="32px" />
		);
		expect(screen.getByTestId('user-avatar').style.width).toBe('32px');
		rerender(
			<UserAvatar username="u" userId="@u:x" size="32px" ring={false} />
		);
		expect(screen.getByTestId('user-avatar').style.width).toBe('32px');
		expect(screen.getByTestId('user-avatar').style.background).toBe(
			'transparent'
		);
	});

	it('keeps the grey outline unless it is switched off', () => {
		const { rerender } = render(
			<UserAvatar username="u" userId="@u:x" ring={false} />
		);
		const circle = () =>
			screen.getByTestId('user-avatar').firstElementChild as HTMLElement;
		expect(circle().style.borderWidth).toBe('2px');
		expect(circle().style.borderStyle).toBe('solid');
		expect(circle().style.boxShadow).not.toBe('none');

		rerender(
			<UserAvatar
				username="u"
				userId="@u:x"
				ring={false}
				outline={false}
			/>
		);
		expect(circle().style.borderWidth).toBe('0px');
		expect(circle().style.boxShadow).toBe('none');
		// The footprint does not move when the outline goes.
		expect(circle().style.width).toBe('32px');
	});

	it('replaces the animal outline and shadow with the shared chat outline', () => {
		render(
			<UserAvatar
				username="u"
				userId="@u:x"
				ring={false}
				outline
				chatOutline
			/>
		);
		const avatar = screen.getByTestId('user-avatar');
		const animal = avatar.firstElementChild as HTMLElement;
		expect(avatar.classList.contains('chatAvatarOutline')).toBe(true);
		expect(animal.style.borderWidth).toBe('0px');
		expect(animal.style.boxShadow).toBe('none');
	});

	it('falls back to the username when there is no user id', () => {
		render(<UserAvatar username="fallback-user" userId="" />);
		expect(animalBackground(screen.getByTestId('user-avatar'))).toMatch(
			/^rgb\(|^#/
		);
	});

	it('does not expose a technical username as the accessible name', () => {
		render(<UserAvatar username="" userId="@anon-123:x" />);
		const avatar = screen.getByTestId('user-avatar');
		expect(avatar.getAttribute('aria-label')).toBeNull();
		expect(avatar.getAttribute('aria-hidden')).toBe('true');
	});
});

describe('UserAvatar with a profile choice (#1240)', () => {
	afterEach(cleanup);

	it('names the avatar after its person while the session caption remains separate', () => {
		render(
			<UserAvatar
				username="lisa"
				displayName="Support session"
				avatarDisplayName="Lisa Simpson"
				userId="@lisa:x"
				choice={{ kind: 'initials' }}
			/>
		);
		expect(
			screen.getByRole('img', { name: 'Lisa Simpson' }).textContent
		).toBe('LS');
		expect(
			screen.queryByRole('img', { name: 'Support session' })
		).toBeNull();
	});

	it('puts a counsellor motif on the fixed counsellor colour', () => {
		render(
			<UserAvatar
				username="c"
				displayName="C"
				userId="@c:x"
				choice={{ file: 'fox.svg', kind: 'motif' }}
			/>
		);
		expect(animalBackground(screen.getByTestId('user-avatar'))).toBe(
			'var(--oriso-avatar-counsellor, #a5000a)'
		);
	});

	it('keeps the advice seeker colours and only swaps the animal', () => {
		const { unmount } = render(
			<UserAvatar username="a" displayName="A" userId="@a:x" />
		);
		const derived = animalBackground(screen.getByTestId('user-avatar'));
		unmount();
		render(
			<UserAvatar
				username="a"
				displayName="A"
				userId="@a:x"
				choice={{ file: 'fox.svg', kind: 'animal' }}
			/>
		);
		expect(animalBackground(screen.getByTestId('user-avatar'))).toBe(
			derived
		);
	});
});
