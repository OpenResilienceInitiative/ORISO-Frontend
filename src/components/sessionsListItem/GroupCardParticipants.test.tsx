// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { useGroupCardMembers } from '../../hooks/useGroupCardMembers';
import {
	GroupCardParticipants,
	groupCardStackWidth
} from './GroupCardParticipants';

vi.mock('../../hooks/useGroupCardMembers', () => ({
	useGroupCardMembers: vi.fn()
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
afterEach(cleanup);

const members = (count: number) =>
	Array.from({ length: count }, (_, i) => ({
		userId: `@person-${i}:example.org`,
		name: `Person ${i}`,
		membership: 'join'
	}));

describe('GroupCardParticipants — production shared stack (#1806)', () => {
	// Frank, 1 Dec 2026: faces, not a count circle; from the fourth person a
	// "+N" badge on the last face (supersedes the 02.11. count circle).
	it.each([
		[1, 1, null],
		[2, 2, null],
		[3, 3, null],
		[4, 3, '+1'],
		[5, 3, '+2'],
		[27, 3, '+24']
	])(
		'%i members: %i faces and overflow %s',
		(count, faces, overflow) => {
			vi.mocked(useGroupCardMembers).mockReturnValue({
				status: 'ready',
				members: members(count) as never
			});
			const { container } = render(
				<GroupCardParticipants roomId="!group:example.org" enabled />
			);
			expect(
				container.querySelectorAll('[data-cy="participant-avatar"]')
			).toHaveLength(faces);
			expect(
				container.querySelector('[data-cy="group-card-crowd"]')
			).toBeNull();
			const badge = container.querySelector(
				'[data-cy="participant-overflow"]'
			);
			if (overflow) expect(badge?.textContent).toBe(overflow);
			else expect(badge).toBeNull();
		}
	);

	it.each([
		[1, 48],
		[3, 96],
		// The badge stack keeps 8px clear for the "+N" overhang.
		[4, 104],
		[27, 104]
	])('reserves room for %i members: %ipx', (count, width) => {
		expect(groupCardStackWidth(count)).toBe(width);
	});

	it('separates loading/error from an empty group and never fabricates a count', () => {
		vi.mocked(useGroupCardMembers).mockReturnValue({
			status: 'loading',
			members: []
		});
		const { container, rerender } = render(
			<GroupCardParticipants roomId="!group:example.org" enabled />
		);
		expect(
			container
				.querySelector('[role="status"]')
				?.getAttribute('aria-label')
		).toBe('groupCardParticipants.loading');
		expect(
			container.querySelector('[data-cy="participant-overflow"]')
		).toBeNull();
		vi.mocked(useGroupCardMembers).mockReturnValue({
			status: 'error',
			members: []
		});
		rerender(<GroupCardParticipants roomId="!group:example.org" enabled />);
		expect(
			container
				.querySelector('[role="status"]')
				?.getAttribute('aria-label')
		).toBe('groupCardParticipants.unavailable');
		vi.mocked(useGroupCardMembers).mockReturnValue({
			status: 'ready',
			members: []
		});
		rerender(<GroupCardParticipants roomId="!group:example.org" enabled />);
		expect(
			container.querySelector('[data-cy="group-card-members-empty"]')
		).not.toBeNull();
		rerender(
			<GroupCardParticipants
				roomId="!group:example.org"
				enabled={false}
			/>
		);
		expect(container.innerHTML).toBe('');
	});
});
