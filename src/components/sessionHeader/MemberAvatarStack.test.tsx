// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { MemoryRouter } from 'react-router-dom';
import { MemberAvatarStack, StackMember } from './MemberAvatarStack';
import { AVATAR_STACK_METRICS } from './GroupChatHeader/memberActivity';

vi.mock('../message/MessageAvatar', () => ({
	MessageAvatar: ({ userId, size }: { userId: string; size: number }) => (
		<span
			data-testid="user-avatar"
			data-user-id={userId}
			data-size={size}
		/>
	)
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (_key: string, options: any) =>
			options?.defaultValue
				?.replace('{{count}}', options.count)
				.replace('{{names}}', options.names) || _key
	})
}));
vi.mock('../../resources/img/icons/persons-two.svg', () => ({
	ReactComponent: () => <svg data-testid="people-icon" />
}));

const members = (count: number): StackMember[] =>
	Array.from({ length: count }, (_, i) => ({
		userId: `@m${i}:x`,
		username: `m${i}`,
		displayName: `Member ${i}`
	}));

describe('MemberAvatarStack (#1193 Job 2)', () => {
	afterEach(cleanup);

	it('uses the current header group: 48px avatars and 24px overlap', () => {
		render(<MemberAvatarStack members={members(2)} />);
		expect(
			screen
				.getAllByTestId('user-avatar')
				.map((avatar) => avatar.getAttribute('data-size'))
		).toEqual(['48', '48']);
		expect(
			document.querySelector('.participantStack')?.getAttribute('style')
		).toContain('--participant-step: 24px');
	});

	it('deduplicates members before counting overflow', () => {
		render(<MemberAvatarStack members={[...members(3), ...members(3)]} />);
		expect(screen.getAllByTestId('user-avatar')).toHaveLength(3);
		expect(
			document.querySelector('[data-cy="participant-overflow"]')
		).toBeNull();
	});

	it.each([0, 1, 2, 3])(
		'renders %i eligible members without inventing overflow',
		(count) => {
			render(<MemberAvatarStack members={members(count)} />);
			expect(screen.queryAllByTestId('user-avatar')).toHaveLength(count);
			expect(
				document.querySelector('[data-cy="participant-overflow"]')
			).toBeNull();
		}
	);

	it('renders every member when there are at most three', () => {
		render(<MemberAvatarStack members={members(3)} />);
		expect(screen.getAllByTestId('user-avatar')).toHaveLength(3);
		expect(
			document.querySelector('[data-cy="participant-overflow"]')
		).toBeNull();
	});

	it('shows three faces and a "+24" badge for 27 members (report example)', () => {
		render(<MemberAvatarStack members={members(27)} />);
		expect(screen.getAllByTestId('user-avatar')).toHaveLength(3);
		const chip = document.querySelector(
			'[data-cy="participant-overflow"]'
		)!;
		expect(within(chip).getByText('+24')).toBeTruthy();
		expect(chip.getAttribute('aria-label')).toContain('24');
	});

	it('keeps the caller order: the first member is rendered first', () => {
		render(<MemberAvatarStack members={members(5)} />);
		const ids = screen
			.getAllByTestId('user-avatar')
			.map((el) => el.getAttribute('data-user-id'));
		expect(ids).toEqual(['@m0:x', '@m1:x', '@m2:x']);
	});

	describe('with a measured container', () => {
		let observe: ReturnType<typeof vi.fn>;
		let disconnect: ReturnType<typeof vi.fn>;

		beforeEach(() => {
			observe = vi.fn();
			disconnect = vi.fn();
			vi.stubGlobal(
				'ResizeObserver',
				class {
					observe = observe;
					disconnect = disconnect;
					unobserve = vi.fn();
				}
			);
		});
		afterEach(() => {
			vi.unstubAllGlobals();
		});

		const renderMeasured = (clientWidth: number, reservedWidth = 0) => {
			const element = document.createElement('div');
			Object.defineProperty(element, 'clientWidth', {
				value: clientWidth
			});
			const ref = { current: element };
			return render(
				<MemberAvatarStack
					members={members(27)}
					measureRef={ref}
					reservedWidth={reservedWidth}
				/>
			);
		};

		it('keeps one face under the badge when nothing else fits', () => {
			renderMeasured(AVATAR_STACK_METRICS.chipWidth);
			expect(screen.queryAllByTestId('user-avatar')).toHaveLength(1);
			expect(screen.getByText('+26')).toBeTruthy();
			expect(screen.getByLabelText('26 weitere Teilnehmende')).toBe(
				document.querySelector('[data-cy="participant-overflow"]')!
			);
		});

		it('subtracts the reserved sibling width', () => {
			const { avatarSize, overlap, chipWidth } = AVATAR_STACK_METRICS;
			const twoPlusChip = avatarSize + (avatarSize - overlap) + chipWidth;
			renderMeasured(twoPlusChip + 200, 200);
			expect(screen.getAllByTestId('user-avatar')).toHaveLength(2);
			expect(screen.getByText('+25')).toBeTruthy();
		});

		it('observes the container and disconnects on unmount', () => {
			const { unmount } = renderMeasured(1000);
			expect(observe).toHaveBeenCalledTimes(1);
			unmount();
			expect(disconnect).toHaveBeenCalledTimes(1);
		});
	});
});

// OBP 2.1 #107: testers expected the member row in the chat header to open
// the members view.
describe('MemberAvatarStack opens the member view', () => {
	afterEach(cleanup);

	it('is a link to the member view with an accessible name', () => {
		render(
			<MemoryRouter>
				<MemberAvatarStack
					members={members(3)}
					to="/sessions/consultant/sessionView/!r:x/7/groupChatInfo"
					label="Teilnehmende"
				/>
			</MemoryRouter>
		);

		const link = screen.getByRole('link', { name: 'Teilnehmende' });
		expect(link.getAttribute('href')).toBe(
			'/sessions/consultant/sessionView/!r:x/7/groupChatInfo'
		);
		expect(within(link).getAllByTestId('user-avatar')).toHaveLength(3);
	});

	it('stays a plain picture without a target', () => {
		render(<MemberAvatarStack members={members(3)} />);
		expect(screen.queryByRole('link')).toBeNull();
	});
});

describe('MemberAvatarStack order (#1849 review)', () => {
	afterEach(cleanup);
	it('keeps the caller order, so a counsellor who spoke last is not pushed behind the advice seekers', () => {
		render(
			<MemoryRouter>
				<MemberAvatarStack
					members={[
						{
							userId: '@c:x',
							username: 'c',
							displayName: 'Frau Müller',
							isCounsellor: true
						},
						{
							userId: '@a:x',
							username: 'swallow_charlie_6032',
							displayName: 'Charlie',
							isAsker: true
						}
					]}
				/>
			</MemoryRouter>
		);
		expect(
			screen
				.getAllByTestId('user-avatar')
				.map((node) => node.getAttribute('data-user-id'))
		).toEqual(['@c:x', '@a:x']);
	});
});
