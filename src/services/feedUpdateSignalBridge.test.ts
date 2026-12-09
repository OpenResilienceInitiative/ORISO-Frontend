// @vitest-environment oriso-jsdom
/**
 * #2916: the feed-update signal reaches listeners as a feed event, so an open
 * chat can tell it apart from a refresh of a room or session of its own.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { matrixLiveEventBridge } from './matrixLiveEventBridge';
import { messageEventEmitter } from './messageEventEmitter';
import { bindFeedUpdateSignal } from './feedUpdateSignalBridge';

type Listener = (...args: unknown[]) => void;

const createFakeMatrixClient = () => {
	const listeners = new Map<string, Set<Listener>>();
	return {
		on: (event: string, listener: Listener) => {
			if (!listeners.has(event)) listeners.set(event, new Set());
			listeners.get(event)!.add(listener);
		},
		removeListener: (event: string, listener: Listener) => {
			listeners.get(event)?.delete(listener);
		},
		removeAllListeners: (event: string) => {
			listeners.delete(event);
		},
		getUserId: () => '@me:matrix.oriso.org',
		getSyncState: () => 'PREPARED',
		emit: (event: string, ...args: unknown[]) => {
			listeners.get(event)?.forEach((listener) => listener(...args));
		}
	};
};

describe('feed-update signal', () => {
	type Emitted = Parameters<typeof messageEventEmitter.emit>[0];
	let client: ReturnType<typeof createFakeMatrixClient>;
	let unbind: () => void;
	let events: Emitted[] = [];
	const record = (event: Emitted) => {
		events.push(event);
	};

	beforeEach(() => {
		client = createFakeMatrixClient();
		matrixLiveEventBridge.initialize(client as never);
		unbind = bindFeedUpdateSignal();
		events = [];
		messageEventEmitter.on(record);
	});
	afterEach(() => {
		messageEventEmitter.off(record);
		unbind();
		matrixLiveEventBridge.destroy();
	});

	it('reaches listeners as a feed event, not as a room-less refresh', () => {
		client.emit('receivedToDeviceMessage', {
			message: {
				type: 'org.oriso.feed.updated',
				sender: '@admin:matrix.oriso.org',
				content: {}
			},
			encryptionInfo: null
		});

		expect(events).toEqual([{ source: 'feed-signal' }]);
	});
});
