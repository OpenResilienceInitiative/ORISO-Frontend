// @vitest-environment oriso-jsdom
/**
 * Frank, 1 Dec 2026: every chat-room header — Mail-Beratung, Live-Chat,
 * Interna, Gesprächskreis and agency groups, plus the side-panel headers —
 * shows the session-list card's stack: three faces, then a "+N" badge on the
 * last face that opens the list of the folded people.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HEADER_STACK_PROPS } from '../message/ParticipantAvatarStack';
import { HEADER_STACK_MAX_VISIBLE } from '../message/participantStack';
import { resolveRoomHeaderDensity } from './roomHeaderDensity';
import { AVATAR_STACK_METRICS } from './GroupChatHeader/memberActivity';
import { MemberAvatarStack } from './MemberAvatarStack';
import { PanelHeader } from '../chatStage/PanelHeader';

vi.mock('../message/MessageAvatar', () => ({
	MessageAvatar: ({ userId }: { userId: string }) => (
		<span data-testid="user-avatar" data-user-id={userId} />
	)
}));

afterEach(cleanup);

const people = (count: number) =>
	Array.from({ length: count }, (_, i) => ({
		userId: `@p${i}:x`,
		username: `p${i}`,
		displayName: `Person ${i}`
	}));

const expectBadgeStack = (faces: number, folded: number) => {
	expect(screen.getAllByTestId('user-avatar')).toHaveLength(faces);
	const badge = document.querySelector('[data-cy="participant-overflow"]');
	expect(badge?.tagName).toBe('BUTTON');
	expect(badge?.textContent).toBe(`+${folded}`);
	expect(document.querySelector('.participantStack--badge')).not.toBeNull();
};

describe('chat-room headers use the card stack (3 faces + "+N" badge)', () => {
	it('the shared header preset folds after three faces into a badge', () => {
		expect(HEADER_STACK_MAX_VISIBLE).toBe(3);
		expect(HEADER_STACK_PROPS).toMatchObject({
			maxVisible: 3,
			overflowStyle: 'badge'
		});
	});

	it('Mail-Beratung / Live-Chat header: a roomy pane shows three faces', () => {
		expect(resolveRoomHeaderDensity({ width: 900 }).stackMaxVisible).toBe(
			3
		);
		expect(resolveRoomHeaderDensity({ width: null }).stackMaxVisible).toBe(
			3
		);
	});

	it('group header (Interna, Gesprächskreis, agency group): three faces + "+2"', () => {
		expect(AVATAR_STACK_METRICS.maxVisible).toBe(3);
		render(<MemberAvatarStack members={people(5)} />);
		expectBadgeStack(3, 2);
	});

	it('group header: up to three people show faces only', () => {
		render(<MemberAvatarStack members={people(3)} />);
		expect(screen.getAllByTestId('user-avatar')).toHaveLength(3);
		expect(
			document.querySelector('[data-cy="participant-overflow"]')
		).toBeNull();
	});

	it('group header: the badge opens the folded people and does not follow the member-view link', () => {
		render(
			<MemoryRouter initialEntries={['/room']}>
				<Routes>
					<Route
						path="/room"
						element={
							<MemberAvatarStack
								members={people(5)}
								to="/members"
								label="Teilnehmende"
							/>
						}
					/>
					<Route path="/members" element={<p>members view</p>} />
				</Routes>
			</MemoryRouter>
		);
		const badge = document.querySelector(
			'[data-cy="participant-overflow"]'
		) as HTMLButtonElement;
		const click = new MouseEvent('click', {
			bubbles: true,
			cancelable: true
		});
		fireEvent(badge, click);
		expect(click.defaultPrevented).toBe(true);
		expect(screen.queryByText('members view')).toBeNull();
		expect(
			document.querySelector('[data-cy="participant-overflow-list"]')
				?.textContent
		).toContain('Person 4');
	});

	it('group header: a narrow title row still keeps one face under the badge', () => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe = vi.fn();
				disconnect = vi.fn();
				unobserve = vi.fn();
			}
		);
		const element = document.createElement('div');
		Object.defineProperty(element, 'clientWidth', { value: 10 });
		render(
			<MemberAvatarStack
				members={people(27)}
				measureRef={{ current: element }}
			/>
		);
		expectBadgeStack(1, 26);
		vi.unstubAllGlobals();
	});

	it('side-panel header (supervision, team chat): three faces + "+3"', () => {
		render(
			<PanelHeader
				kind="team"
				title="Teamberatung"
				participants={people(6)}
			/>
		);
		expectBadgeStack(3, 3);
	});
});
