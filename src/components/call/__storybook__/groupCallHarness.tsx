/**
 * Storybook-only helpers for GroupCallWidget stories.
 * Do not import from production app code.
 */
import * as React from 'react';
// Storybook's spy works in the browser too; the test runner's `vi` does not.
import { fn } from 'storybook/test';
import { EventType, MatrixEvent, type MatrixClient } from 'matrix-js-sdk';
import { MatrixClientContext } from '../../../globalState/context/MatrixClientContext';
import { callManager } from '../../../services/CallManager';
import type { MatrixClientService } from '../../../services/matrixClientService';
import { GroupCallWidget } from '../GroupCallWidget';
import {
	PersonalDisplayContext,
	type PersonalDisplay
} from '../../../features/personal-display/PersonalDisplayProvider';
import type { ContrastLevel } from '../../../utils/theme/orisoScheme';

export const FAKE_ELEMENT_CALL_ROOM_ID =
	'!sb-element-call:matrix.storybook.test';
export const FAKE_SIGNAL_ROOM_ID = '!sb-session:matrix.storybook.test';
export const FAKE_CALL_ID = 'sb-group-call-1';
export const FAKE_CALLER_USER_ID = '@caller:matrix.storybook.test';
export const FAKE_CURRENT_USER_ID = '@storybook:matrix.storybook.test';
export const FAKE_DEVICE_ID = 'ORISO_STORYBOOK_DEVICE';
export const STORYBOOK_MATRIX_HS = 'https://matrix.storybook.test';

type MatrixListener = (...args: unknown[]) => void;

/** Storybook-only Matrix boundary exercised by the real widget host hook. */
export const makeFakeMatrixClientService = (mode: GroupCallStoryMode) => {
	/*
	 * One client, built on demand.
	 *
	 * A token refresh replaces the client inside the real
	 * `MatrixClientService` and calls `removeAllListeners()` on the old one,
	 * while the service object itself stays put. `replaceClient()` below is
	 * that, so a test can ask whether the host re-attaches — the listeners,
	 * the RTC session and `sendEvent` all belong to one client here, exactly
	 * as they do in the real thing.
	 */
	const makeClient = () => {
		const listeners = new Map<string, Set<MatrixListener>>();
		const membership = mode === 'connecting' ? 'invite' : 'join';
		const ownMemberEvent = new MatrixEvent({
			type: EventType.RoomMember,
			room_id: FAKE_ELEMENT_CALL_ROOM_ID,
			sender: FAKE_CURRENT_USER_ID,
			state_key: FAKE_CURRENT_USER_ID,
			content: { membership }
		});
		const room = {
			getMyMembership: () => membership,
			getLiveTimeline: () => ({
				getState: () => ({
					getStateEvents: (type: string, stateKey?: string) => {
						const memberEvent = type === EventType.RoomMember;
						if (stateKey === undefined)
							return memberEvent ? [ownMemberEvent] : [];
						return memberEvent && stateKey === FAKE_CURRENT_USER_ID
							? ownMemberEvent
							: null;
					}
				})
			}),
			/*
			 * The identity record is only sent into an ENCRYPTED room — see
			 * `publishCallIdentity`. A fake boundary that forgot to say so would
			 * make the host's refusal look like the host being broken.
			 */
			hasEncryptionStateEvent: () => true,
			// The ringing card names a non-party caller from the room's member
			// list. Nobody here set a name, so the card keeps its generic line,
			// as a real room answers for a member it does not know.
			getMember: () => null,
			// Who is already here, so the re-announce for a newcomer can tell the
			// difference between an arrival and everything else.
			getMembersWithMembership: (which: string) =>
				which === 'join'
					? [{ userId: FAKE_CURRENT_USER_ID, membership: 'join' }]
					: []
		};
		/*
		 * The MatrixRTC session, which is what "in the call" actually means.
		 *
		 * Room membership is not: the widget host never leaves the Matrix room, so
		 * somebody who closes the call surface and reopens it stays a joined room
		 * member the whole time while only their RTC membership comes and goes.
		 * The harness has to be able to say that, or a test cannot tell a rejoin
		 * from nothing happening.
		 */
		const rtcListeners = new Map<string, Set<MatrixListener>>();
		// Per DEVICE, as MatrixRTC memberships are: the same person on a
		// second device is a second membership, and an arrival of its own.
		const callMemberships: { sender: string; deviceId: string }[] = [
			{ sender: FAKE_CURRENT_USER_ID, deviceId: FAKE_DEVICE_ID }
		];
		const rtcSession = {
			memberships: callMemberships,
			on: (eventName: string, listener: MatrixListener) => {
				const set = rtcListeners.get(eventName) ?? new Set();
				set.add(listener);
				rtcListeners.set(eventName, set);
			},
			off: (eventName: string, listener: MatrixListener) => {
				rtcListeners.get(eventName)?.delete(listener);
			}
		};
		const on = (eventName: string, listener: MatrixListener) => {
			const eventListeners = listeners.get(eventName) ?? new Set();
			eventListeners.add(listener);
			listeners.set(eventName, eventListeners);
		};
		const off = (eventName: string, listener: MatrixListener) => {
			listeners.get(eventName)?.delete(listener);
		};
		const client = {
			getUserId: () => FAKE_CURRENT_USER_ID,
			getDeviceId: () => FAKE_DEVICE_ID,
			/*
			 * The host announces its own ORISO identity into the call room before
			 * the widget opens, so the fake boundary has to answer for it.
			 *
			 * `sendEvent`, not `sendStateEvent`: it is a timeline event precisely
			 * so the room's encryption covers it. `sendStateEvent` is kept here
			 * only so a test can assert it is never used for this again.
			 */
			sendEvent: fn().mockResolvedValue({ event_id: '$identity' }),
			sendStateEvent: fn().mockResolvedValue({ event_id: '$state' }),
			getHomeserverUrl: () => STORYBOOK_MATRIX_HS,
			matrixRTC: { getRoomSession: () => rtcSession },
			getRoom: (roomId: string) =>
				roomId === FAKE_ELEMENT_CALL_ROOM_ID ? room : null,
			joinRoom: () =>
				mode === 'connecting'
					? new Promise<never>(() => {
							/* keep the real host in its connecting state */
						})
					: Promise.resolve(room),
			on,
			off,
			removeListener: off
		} as unknown as MatrixClient;
		return {
			client,
			listenerCount: () =>
				Array.from(listeners.values()).reduce(
					(count, eventListeners) => count + eventListeners.size,
					0
				),
			emit: (eventName: string, ...args: unknown[]) =>
				listeners
					.get(eventName)
					?.forEach((listener) => listener(...args)),
			setCallMemberships: (
				senders: Array<string | { sender: string; deviceId?: string }>
			) => {
				callMemberships.length = 0;
				senders.forEach((entry) =>
					callMemberships.push(
						typeof entry === 'string'
							? { sender: entry, deviceId: FAKE_DEVICE_ID }
							: {
									sender: entry.sender,
									deviceId: entry.deviceId ?? FAKE_DEVICE_ID
								}
					)
				);
				rtcListeners
					.get('memberships_changed')
					?.forEach((listener) => listener());
			}
		};
	};

	let current = makeClient();
	const clientChangeListeners = new Set<
		(next: MatrixClient | null) => void
	>();
	return {
		getClient: () => current.client,
		onClientChange: (listener: (next: MatrixClient | null) => void) => {
			clientChangeListeners.add(listener);
			return () => clientChangeListeners.delete(listener);
		},
		getHarnessListenerCount: () => current.listenerCount(),
		/** Fire a Matrix client event at whatever the host subscribed. */
		emitHarnessEvent: (eventName: string, ...args: unknown[]) =>
			current.emit(eventName, ...args),
		/** Replace who is in the CALL and tell whoever is listening. */
		setCallMemberships: (
			senders: Array<string | { sender: string; deviceId?: string }>
		) => current.setCallMemberships(senders),
		/** A token refresh: a new client, the same service. */
		replaceClient: () => {
			current = makeClient();
			clientChangeListeners.forEach((listener) =>
				listener(current.client)
			);
			return current.client;
		}
	} as unknown as MatrixClientService & {
		getHarnessListenerCount(): number;
		emitHarnessEvent(eventName: string, ...args: unknown[]): void;
		setCallMemberships(
			senders: Array<string | { sender: string; deviceId?: string }>
		): void;
		replaceClient(): MatrixClient;
	};
};

export const resetCallManager = () => {
	callManager.rejectWaitingCall();
	if (callManager.getCurrentCall()) {
		callManager.endCall(false);
	}
};

/** `isVideo: false` rings an audio-only call (#2793). */
export const seedIncomingElementCall = (isVideo = true) => {
	resetCallManager();
	callManager.receiveCall(
		FAKE_ELEMENT_CALL_ROOM_ID,
		isVideo,
		FAKE_CALL_ID,
		FAKE_CALLER_USER_ID,
		true,
		FAKE_SIGNAL_ROOM_ID,
		true
	);
};

export type GroupCallStoryMode =
	| 'incoming'
	| 'connecting'
	| 'active'
	| 'secondCall';

type HarnessProps = {
	mode: GroupCallStoryMode;
	/**
	 * The signed-in person's own scheme and contrast (FE#1134). Left out,
	 * there is no personal selection, as for a guest.
	 */
	display?: { scheme: 'light' | 'dark'; contrast: ContrastLevel };
	/** `false`: an audio-only call (#2793). Default: a video call. */
	isVideo?: boolean;
};

const personalDisplayOf = (
	display: NonNullable<HarnessProps['display']>
): PersonalDisplay => ({
	preferences: {
		scheme: display.scheme,
		contrast: display.contrast,
		textSize: 100
	},
	scheme: display.scheme,
	available: true,
	showAskerEntry: false,
	pending: false,
	setHostActive: () => {},
	update: () => {}
});

/**
 * Seeds callManager deterministically, provides MatrixClientContext, and
 * renders the real GroupCallWidget. No production backends.
 */
export const GroupCallStoryHarness: React.FC<HarnessProps> = ({
	mode,
	display,
	isVideo = true
}) => {
	const [ready, setReady] = React.useState(false);
	const matrixClientService = React.useMemo(
		() => makeFakeMatrixClientService(mode),
		[mode]
	);

	React.useEffect(() => {
		resetCallManager();
		seedIncomingElementCall(isVideo);

		if (mode !== 'incoming') {
			callManager.answerCall();
		}
		// A second call rings while the first runs (FE#1904).
		if (mode === 'secondCall') {
			callManager.receiveCall(
				'!sb-second-call:matrix.storybook.test',
				false,
				'sb-group-call-2',
				'@second-caller:matrix.storybook.test',
				true,
				'!sb-second-session:matrix.storybook.test',
				true
			);
		}

		setReady(true);

		return () => {
			resetCallManager();
		};
	}, [mode, isVideo]);

	return (
		<MatrixClientContext.Provider
			value={{
				matrixClientService,
				setMatrixClientService: () => {}
			}}
		>
			<div
				className="group-call-story-harness"
				style={{
					position: 'relative',
					minHeight: '100vh',
					width: '100%',
					background:
						'linear-gradient(160deg, #1a2332 0%, #2d3a4f 55%, #1e2838 100%)'
				}}
				data-story-mode={mode}
			>
				{ready && display ? (
					<PersonalDisplayContext.Provider
						value={personalDisplayOf(display)}
					>
						<GroupCallWidget />
					</PersonalDisplayContext.Provider>
				) : ready ? (
					<GroupCallWidget />
				) : null}
			</div>
		</MatrixClientContext.Provider>
	);
};
