// @vitest-environment oriso-jsdom
/** The panel with its real messages: nothing in it may write or call. */
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import {
	mockActiveSession1on1,
	mockMessageItemComponentProps
} from '../message/MessageItemComponent.mocks';
import type { MessageItem } from '../message/MessageItemComponent';
import { MessageContextShell } from '../message/messageStoryShell';
import { SupervisionHistoryPanel } from './SupervisionHistoryPanel';
import type { SupervisionPeople } from './supervisionPeople';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	}),
	Trans: ({ children }: { children?: React.ReactNode }) => <>{children}</>
}));
vi.mock('../../api/apiGetConsultantPicture', () => ({
	apiGetConsultantPicture: vi.fn(() => Promise.reject(new Error('none')))
}));

const MONA = '@mona.simpson_at_trail.ist:example.org';
const ROOM = '!ended:example.org';
const noop = () => {};

const mona = {
	matrixUserId: MONA,
	role: 'supervisor' as const,
	name: 'Mona Simpson',
	choice: { kind: 'initials' as const }
};

const message = (overrides: Partial<MessageItem>): MessageItem => ({
	...mockMessageItemComponentProps({
		userId: MONA,
		username: 'mona.simpson_at_trail.ist',
		displayName: 'mona.simpson_at_trail.ist',
		rid: ROOM
	}),
	...overrides
});

const renderPanel = (
	messages: MessageItem[],
	people: SupervisionPeople = new Map([[MONA, mona]])
) =>
	render(
		<MessageContextShell activeSession={mockActiveSession1on1()}>
			<SupervisionHistoryPanel
				failed={false}
				incomplete={false}
				onRetry={noop}
				people={people}
				headerNav={{
					channels: [],
					activeChannelId: 'supervision-history',
					onSelectChannel: noop,
					onClose: noop
				}}
				timeline={{
					messages,
					clientName: 'seeker',
					askerMatrixUserIdFor: () => '@seeker:example.org',
					isMyMessage: () => false,
					handleDecryptionErrors: noop,
					handleDecryptionSuccess: noop,
					e2eeParams: mockMessageItemComponentProps().e2eeParams
				}}
			/>
		</MessageContextShell>
	);

afterEach(cleanup);

it('offers no message menu, so no answer in a thread', () => {
	renderPanel([message({ _id: '$1', message: 'Keep it short.' })]);

	expect(screen.getByText('Keep it short.')).toBeTruthy();
	expect(
		screen.queryByRole('button', { name: 'message.menu.open' })
	).toBeNull();
});

it('can be scrolled with the keyboard, as no message takes focus', () => {
	renderPanel([message({ _id: '$1', message: 'Keep it short.' })]);

	expect(screen.getByRole('log').tabIndex).toBe(0);
	expect(screen.getByRole('log').getAttribute('aria-label')).toBeTruthy();
});

it('offers nothing to join on a call that never got its end', () => {
	const { container } = renderPanel([
		message({
			_id: '$call',
			callLifecycle: {
				callId: 'stuck',
				roomRef: ROOM,
				callRoomId: '!media:example.org',
				callType: 'video',
				state: 'running',
				participants: []
			}
		})
	]);

	const card = container.querySelector('.messageItem');
	expect(card).not.toBeNull();
	expect(card?.querySelector('button')).toBeNull();
});

it('names who called and who took part like the messages, never by login', () => {
	const login = 'mona.simpson_at_trail.ist';
	const { container } = renderPanel([
		message({
			_id: '$call',
			callLifecycle: {
				callId: 'ended',
				roomRef: ROOM,
				callRoomId: '!media:example.org',
				callType: 'video',
				state: 'ended',
				startedAt: '2026-12-01T09:00:00Z',
				actorUserId: MONA,
				participants: [
					{ userId: MONA, displayName: login },
					{
						userId: '@gone_at_trail.ist:example.org',
						displayName: 'gone_at_trail.ist'
					}
				]
			}
		})
	]);

	expect(screen.getByRole('img', { name: 'Mona Simpson' })).toBeTruthy();
	expect(container.innerHTML).not.toContain('mona.simpson');
	expect(container.innerHTML).not.toContain('gone_at');
});

it('shows a former supervisor by name, not by login', () => {
	renderPanel([message({ _id: '$1', message: 'Keep it short.' })]);

	expect(screen.getAllByText('Mona Simpson').length).toBeGreaterThan(0);
	expect(screen.queryByText(/mona\.simpson/)).toBeNull();
});
