// @vitest-environment oriso-jsdom
import { ClientWidgetApi, Widget } from 'matrix-widget-api';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { MatrixClient } from 'matrix-js-sdk';

import { OrisoWidgetDriver } from './OrisoWidgetDriver';

/*
 * Drives the driver through matrix-widget-api's own ClientWidgetApi, the way
 * Element Call's requests arrive in production. The driver unit tests call
 * the methods directly, so they cannot see a change in how the widget API
 * calls the driver: 1.20 dropped `parentDelayId` from sendDelayedEvent and
 * split update_delayed_event into cancel/restart/send methods. Both broke
 * delayed leave silently while tsc stayed green.
 */

const CALL_ROOM = '!call:oriso.example';
const STATE_KEY = '_@user:oriso.example_ORISO_WEB_test_m.call';

const createClient = () =>
	({
		getUserId: vi.fn().mockReturnValue('@user:oriso.example'),
		getDeviceId: vi.fn().mockReturnValue('ORISO_WEB_test'),
		getRoom: vi.fn().mockReturnValue(null),
		_unstable_sendDelayedStateEvent: vi
			.fn()
			.mockResolvedValue({ delay_id: 'delay-1' }),
		_unstable_sendDelayedEvent: vi
			.fn()
			.mockResolvedValue({ delay_id: 'delay-2' }),
		_unstable_cancelScheduledDelayedEvent: vi.fn().mockResolvedValue({}),
		_unstable_restartScheduledDelayedEvent: vi.fn().mockResolvedValue({}),
		_unstable_sendScheduledDelayedEvent: vi.fn().mockResolvedValue({})
	}) as unknown as MatrixClient & Record<string, ReturnType<typeof vi.fn>>;

/** Each setup's API and iframe, stopped and removed after every test. */
const cleanups: Array<() => void> = [];

afterEach(() => {
	while (cleanups.length) cleanups.pop()!();
	vi.restoreAllMocks();
});

const setup = () => {
	const client = createClient();
	const driver = new OrisoWidgetDriver(client, CALL_ROOM);
	const iframe = document.createElement('iframe');
	document.body.appendChild(iframe);
	const api = new ClientWidgetApi(
		new Widget({
			id: 'element-call',
			creatorUserId: '@user:oriso.example',
			type: 'm.custom',
			url: 'https://call.oriso.example/'
		}),
		iframe,
		driver
	);
	cleanups.push(() => {
		api.stop();
		iframe.remove();
	});
	// Capability negotiation is not under test: grant what the call uses.
	const internals = api as unknown as Record<string, unknown> & {
		transport: { reply: ReturnType<typeof vi.fn> };
	};
	internals.hasCapability = () => true;
	internals.canSendStateEvent = () => true;
	internals.canUseRoomTimeline = () => true;
	internals.canSendRoomEvent = () => true;
	const reply = vi.fn();
	internals.transport.reply = reply;
	const request = (action: string, data: object) => ({
		api: 'fromWidget',
		widgetId: 'element-call',
		requestId: `${action}-1`,
		action,
		data
	});
	const handle = (name: string, req: object): void =>
		(internals[name] as (r: object) => void).call(api, req);
	/** The public dispatch path a transport message takes. */
	const dispatch = (req: object): void =>
		(internals.handleMessage as (ev: CustomEvent) => void).call(
			api,
			new CustomEvent('message', { detail: req })
		);
	return { client, reply, request, handle, dispatch };
};

describe('OrisoWidgetDriver behind matrix-widget-api ClientWidgetApi', () => {
	it('schedules the delayed leave Element Call asks for', async () => {
		const { client, reply, request, handle } = setup();

		handle(
			'handleSendEvent',
			request('send_event', {
				type: 'org.matrix.msc3401.call.member',
				state_key: STATE_KEY,
				content: {},
				delay: 18_000
			})
		);

		await vi.waitFor(() => expect(reply).toHaveBeenCalled());
		expect(reply.mock.calls[0][1]).toEqual({
			room_id: CALL_ROOM,
			delay_id: 'delay-1'
		});
		expect(client._unstable_sendDelayedStateEvent).toHaveBeenCalledWith(
			CALL_ROOM,
			{ delay: 18_000 },
			'org.matrix.msc3401.call.member',
			{},
			STATE_KEY
		);
	});

	it.each([
		['restart', '_unstable_restartScheduledDelayedEvent'],
		['send', '_unstable_sendScheduledDelayedEvent'],
		['cancel', '_unstable_cancelScheduledDelayedEvent']
	])('routes update_delayed_event %s to %s', async (action, clientMethod) => {
		const { client, reply, request, handle } = setup();

		handle(
			'handleUpdateDelayedEvent',
			request('org.matrix.msc4157.update_delayed_event', {
				delay_id: 'delay-1',
				action
			})
		);

		await vi.waitFor(() => expect(reply).toHaveBeenCalled());
		expect(reply.mock.calls[0][1]).toEqual({});
		expect(client[clientMethod]).toHaveBeenCalledWith('delay-1');
	});

	it('schedules a delayed room event (not state) through the dispatch path', async () => {
		const { client, reply, request, dispatch } = setup();

		dispatch(
			request('send_event', {
				type: 'io.element.call.encryption_keys',
				content: { keys: [] },
				delay: 5_000
			})
		);

		await vi.waitFor(() => expect(reply).toHaveBeenCalled());
		expect(reply.mock.calls[0][1]).toEqual({
			room_id: CALL_ROOM,
			delay_id: 'delay-2'
		});
		expect(client._unstable_sendDelayedEvent).toHaveBeenCalledWith(
			CALL_ROOM,
			{ delay: 5_000 },
			null,
			'io.element.call.encryption_keys',
			{ keys: [] }
		);
	});

	it('answers the widget with an error when the homeserver refuses an update', async () => {
		const { client, reply, request, dispatch } = setup();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		client._unstable_restartScheduledDelayedEvent.mockRejectedValue(
			new Error('M_NOT_FOUND')
		);

		dispatch(
			request('org.matrix.msc4157.update_delayed_event', {
				delay_id: 'gone',
				action: 'restart'
			})
		);

		await vi.waitFor(() => expect(reply).toHaveBeenCalled());
		expect(reply.mock.calls[0][1]).toMatchObject({
			error: { message: 'Error updating delayed event' }
		});
	});

	it('refuses a delayed event type the call may not send, with an error reply', async () => {
		const { client, reply, request, dispatch } = setup();
		vi.spyOn(console, 'error').mockImplementation(() => {});

		dispatch(
			request('send_event', {
				type: 'm.room.message',
				content: { body: 'not from the call' },
				delay: 5_000
			})
		);

		await vi.waitFor(() => expect(reply).toHaveBeenCalled());
		expect(reply.mock.calls[0][1]).toHaveProperty('error');
		expect(client._unstable_sendDelayedEvent).not.toHaveBeenCalled();
	});
});
