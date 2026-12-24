// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiEndCircle } from '../../api/apiCallState';
import { MessageItemComponent } from './MessageItemComponent';
import { MessageContextShell } from './messageStoryShell';
import {
	mockActiveSession1on1,
	mockActiveSessionGroup,
	mockMessageItemComponentProps
} from './MessageItemComponent.mocks';
import { STATUS_ARCHIVED } from '../../globalState/interfaces';

const callManagerSpies = vi.hoisted(() => ({
	joinExistingCall: vi.fn(async () => 'joined' as const),
	hasActiveCall: vi.fn(() => false),
	startCall: vi.fn()
}));

vi.mock('../../services/CallManager', () => ({
	callManager: callManagerSpies
}));
vi.mock('../../api/apiCallState', () => ({
	apiCallState: vi.fn(() => new Promise(() => {})),
	apiCallStateRead: vi.fn(() => new Promise(() => {})),
	apiEndCircle: vi.fn()
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, fallback?: string) => fallback ?? key
	}),
	Trans: ({ children }: { children?: React.ReactNode }) => <>{children}</>
}));

HTMLCanvasElement.prototype.getContext = (() => ({
	fillStyle: '',
	fillRect: () => {},
	drawImage: () => {},
	getImageData: () => ({ data: new Uint8ClampedArray(4) }),
	putImageData: () => {},
	createImageData: () => ({ data: new Uint8ClampedArray(4) }),
	measureText: () => ({ width: 0 }),
	fillText: () => {},
	clearRect: () => {},
	save: () => {},
	restore: () => {},
	beginPath: () => {},
	closePath: () => {},
	arc: () => {},
	fill: () => {},
	translate: () => {},
	scale: () => {}
})) as unknown as HTMLCanvasElement['getContext'];

afterEach(() => {
	cleanup();
	callManagerSpies.joinExistingCall.mockClear();
	callManagerSpies.hasActiveCall.mockReset();
	callManagerSpies.hasActiveCall.mockReturnValue(false);
	callManagerSpies.startCall.mockClear();
	Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('the durable call action in an actual message row', () => {
	it.each([
		['a one-to-one session', false] as const,
		['a group session', true] as const
	])(
		'joins the existing call with exact identity for %s',
		async (_, isGroup) => {
			const activeSession = isGroup
				? mockActiveSessionGroup()
				: mockActiveSession1on1();
			const callLifecycle = {
				callId: 'call-message-action',
				roomRef: activeSession.rid,
				callRoomId: '!media-room:oriso.invalid',
				callType: 'video' as const,
				state: 'running' as const,
				participants: []
			};

			render(
				<MessageContextShell activeSession={activeSession}>
					<MessageItemComponent
						{...mockMessageItemComponentProps({
							rid: activeSession.rid,
							callLifecycle
						})}
					/>
				</MessageContextShell>
			);

			fireEvent.click(screen.getByRole('button'));

			expect(callManagerSpies.joinExistingCall).toHaveBeenCalledWith(
				{
					callId: 'call-message-action',
					roomRef: activeSession.rid,
					callRoomId: '!media-room:oriso.invalid',
					callType: 'video',
					state: 'running',
					participants: []
				},
				isGroup
			);
			expect(callManagerSpies.joinExistingCall).toHaveBeenCalledTimes(1);
			expect(callManagerSpies.startCall).not.toHaveBeenCalled();
			expect(apiEndCircle).not.toHaveBeenCalled();
		}
	);

	it('opens no device check while this browser is in a call (#2016)', async () => {
		/*
		 * The preview would fight the running call for the camera, and the
		 * join could only answer "already in it" or "busy" anyway.
		 */
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia: vi.fn() }
		});
		callManagerSpies.hasActiveCall.mockReturnValue(true);
		const activeSession = mockActiveSession1on1();

		render(
			<MessageContextShell activeSession={activeSession}>
				<MessageItemComponent
					{...mockMessageItemComponentProps({
						rid: activeSession.rid,
						callLifecycle: {
							callId: 'another-call',
							roomRef: activeSession.rid,
							callRoomId: '!media-room:oriso.invalid',
							callType: 'video' as const,
							state: 'running' as const,
							participants: []
						}
					})}
				/>
			</MessageContextShell>
		);

		fireEvent.click(screen.getByRole('button'));

		expect(screen.queryByTestId('knock-wait-join')).toBeNull();
		expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
		expect(callManagerSpies.joinExistingCall).toHaveBeenCalledTimes(1);
	});

	it('rejoins a group call recorded in a 1:1 session as a group call', async () => {
		/*
		 * A supervision call lives in a side room of an ordinary 1:1 client
		 * session, and `startSupervisionCall` makes it a group call from the
		 * side room's own participant count. The rejoin path had only
		 * `activeSession.isGroup`, which describes the CLIENT session and is
		 * false here — so the call was rejoined as one-to-one, and leaving it
		 * takes `endCall`, which publishes a remote hangup and finalises the
		 * lifecycle while the other supervisors are still in it.
		 *
		 * The side that started the call writes what it is; this reads that.
		 */
		const activeSession = mockActiveSession1on1();
		const callLifecycle = {
			callId: 'call-supervision',
			roomRef: activeSession.rid,
			callRoomId: '!media-sv:oriso.invalid',
			callType: 'video' as const,
			state: 'running' as const,
			participants: [],
			isGroup: true
		};

		render(
			<MessageContextShell activeSession={activeSession}>
				<MessageItemComponent
					{...mockMessageItemComponentProps({
						rid: activeSession.rid,
						callLifecycle
					})}
				/>
			</MessageContextShell>
		);

		fireEvent.click(screen.getByRole('button'));

		expect(callManagerSpies.joinExistingCall).toHaveBeenCalledWith(
			expect.objectContaining({ callId: 'call-supervision' }),
			true
		);
	});

	it.each([
		['a banned user', true, null] as const,
		['an archived session', false, { status: STATUS_ARCHIVED }] as const,
		[
			'an archived session (status as a string)',
			false,
			{ status: '4' }
		] as const,
		// Frank, 11 Dec 2026: an ended live chat (also after a restore) is
		// read-only like an archived one.
		[
			'an ended live chat',
			false,
			{ status: 3, conversationType: 'LIVE_CHAT' }
		] as const
	])('offers no join action to %s', async (_, isUserBanned, itemPatch) => {
		const baseSession = mockActiveSession1on1();
		const activeSession = itemPatch
			? {
					...baseSession,
					item: { ...baseSession.item, ...itemPatch }
				}
			: baseSession;

		render(
			<MessageContextShell activeSession={activeSession}>
				<MessageItemComponent
					{...mockMessageItemComponentProps({
						rid: activeSession.rid,
						isUserBanned,
						callLifecycle: {
							callId: 'banned-call',
							roomRef: activeSession.rid,
							callRoomId: '!banned-media:oriso.invalid',
							callType: 'audio',
							state: 'running',
							participants: []
						}
					})}
				/>
			</MessageContextShell>
		);

		expect(screen.queryByRole('button')).toBeNull();
		expect(callManagerSpies.joinExistingCall).not.toHaveBeenCalled();
		expect(callManagerSpies.startCall).not.toHaveBeenCalled();
	});

	it('keeps the join action in a side room of an ended live chat', () => {
		const baseSession = mockActiveSession1on1();
		const activeSession = {
			...baseSession,
			item: {
				...baseSession.item,
				status: 3,
				conversationType: 'LIVE_CHAT'
			}
		};
		render(
			<MessageContextShell activeSession={activeSession}>
				<MessageItemComponent
					{...mockMessageItemComponentProps({
						rid: '!supervision-side-room:oriso.invalid',
						callLifecycle: {
							callId: 'side-room-call',
							roomRef: '!supervision-side-room:oriso.invalid',
							callRoomId: '!side-media:oriso.invalid',
							callType: 'video',
							state: 'running',
							participants: []
						}
					})}
				/>
			</MessageContextShell>
		);
		expect(screen.queryByRole('button')).not.toBeNull();
	});

	it('offers no call join in the embedded Activity Timeline preview (#1824)', () => {
		const activeSession = mockActiveSession1on1();
		render(
			<MessageContextShell activeSession={activeSession}>
				<MessageItemComponent
					{...mockMessageItemComponentProps({
						rid: activeSession.rid,
						callLifecycle: {
							callId: 'embedded-call',
							roomRef: activeSession.rid,
							callRoomId: '!embedded-media:oriso.invalid',
							callType: 'video',
							state: 'running',
							participants: []
						}
					})}
					previewMode="interactive"
				/>
			</MessageContextShell>
		);

		expect(screen.queryByRole('button')).toBeNull();
		expect(callManagerSpies.joinExistingCall).not.toHaveBeenCalled();
	});
});
