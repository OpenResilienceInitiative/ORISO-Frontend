// @vitest-environment oriso-jsdom

import React from 'react';
import { act, render, renderHook, waitFor } from '@testing-library/react';
import {
	EventType,
	RoomEvent,
	RoomStateEvent,
	type MatrixClient
} from 'matrix-js-sdk';
import { webcrypto } from 'node:crypto';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

import {
	type ElementCallAppearance,
	callAppearance,
	useElementCallWidget
} from './useElementCallWidget';
import { reportCallError } from './callErrorReport';
import { TenantContext } from '../../../globalState/provider/TenantProvider';
import { setAppConfig } from '../../../utils/appConfig';

const widgetApiMocks = vi.hoisted(() => ({
	widgetDefinitions: [] as Array<Record<string, unknown>>,
	apiInstances: [] as any[]
}));

vi.mock('matrix-widget-api', async (importOriginal) => {
	const actual = await importOriginal<typeof import('matrix-widget-api')>();
	return {
		...actual,
		MatrixWidgetType: { Custom: 'm.custom' },
		Widget: class {
			public constructor(definition: Record<string, unknown>) {
				widgetApiMocks.widgetDefinitions.push(definition);
			}
		},
		ClientWidgetApi: class {
			public readonly transport = {
				reply: vi.fn(),
				send: vi.fn().mockResolvedValue({})
			};

			public readonly setViewedRoomId = vi.fn();
			public readonly updateTheme = vi.fn().mockResolvedValue({});
			public readonly feedEvent = vi.fn().mockResolvedValue(undefined);
			public readonly feedToDevice = vi.fn().mockResolvedValue(undefined);
			public readonly feedStateUpdate = vi
				.fn()
				.mockResolvedValue(undefined);
			public readonly stop = vi.fn();

			private readonly listeners = new Map<
				string,
				Set<(event: CustomEvent) => void>
			>();

			public readonly on = vi.fn(
				(eventName: string, listener: (event: CustomEvent) => void) => {
					const listeners =
						this.listeners.get(eventName) ?? new Set();
					listeners.add(listener);
					this.listeners.set(eventName, listeners);
				}
			);

			public readonly driver: unknown;

			public constructor(
				_widget: unknown,
				_iframe: unknown,
				driver: unknown
			) {
				this.driver = driver;
				widgetApiMocks.apiInstances.push(this);
			}

			public emit(eventName: string, event: CustomEvent): void {
				this.listeners
					.get(eventName)
					?.forEach((listener) => listener(event));
			}
		}
	};
});

vi.mock('./callErrorReport', () => ({ reportCallError: vi.fn() }));

vi.mock('../../../resources/scripts/runtimeConfig', () => ({
	getElementCallBaseUrl: () => 'https://call.oriso.example'
}));

// The hook reads the tenant service address for the brand's logo route; the
// real module would need every origin helper of the mocked runtime config.
vi.mock('../../../resources/scripts/endpoints', () => ({
	endpoints: { tenantServiceBase: 'https://app.oriso.example/service/tenant' }
}));

const CALL_ROOM = '!call:oriso.example';

type TestMatrixClient = MatrixClient & {
	emitTest: (eventName: string, ...args: unknown[]) => void;
};

const createClient = ({
	membership = 'join',
	getWidgetMembership = () => membership,
	joinRoom = vi.fn().mockResolvedValue(undefined)
}: {
	membership?: string;
	getWidgetMembership?: () => string;
	joinRoom?: ReturnType<typeof vi.fn>;
} = {}): TestMatrixClient => {
	const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
	return {
		getUserId: vi.fn().mockReturnValue('@user:oriso.example'),
		getDeviceId: vi.fn().mockReturnValue('ORISO_WEB_123'),
		getHomeserverUrl: vi
			.fn()
			.mockReturnValue('https://matrix.oriso.example'),
		getRoom: vi.fn().mockReturnValue({
			getMyMembership: () => membership,
			getLiveTimeline: () => ({
				getState: () => ({
					getStateEvents: (type: string, stateKey?: string) =>
						type === EventType.RoomMember &&
						stateKey === '@user:oriso.example'
							? {
									getContent: () => ({
										membership: getWidgetMembership()
									})
								}
							: []
				})
			})
		}),
		joinRoom,
		on: vi.fn(
			(eventName: string, listener: (...args: unknown[]) => void) => {
				const eventListeners = listeners.get(eventName) ?? new Set();
				eventListeners.add(listener);
				listeners.set(eventName, eventListeners);
			}
		),
		off: vi.fn(
			(eventName: string, listener: (...args: unknown[]) => void) => {
				listeners.get(eventName)?.delete(listener);
			}
		),
		emitTest: (eventName: string, ...args: unknown[]) => {
			listeners.get(eventName)?.forEach((listener) => listener(...args));
		}
	} as unknown as TestMatrixClient;
};

describe('useElementCallWidget', () => {
	beforeEach(() => {
		vi.stubGlobal('crypto', webcrypto as unknown as Crypto);
		widgetApiMocks.widgetDefinitions.length = 0;
		widgetApiMocks.apiInstances.length = 0;
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		setAppConfig(null as never);
	});

	it('waits for room join and never puts credentials or premature E2EE flags in the URL', async () => {
		let finishJoin: (() => void) | undefined;
		const joinRoom = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					finishJoin = resolve;
				})
		);
		let stateMembership = 'invite';
		const client = createClient({
			membership: 'invite',
			getWidgetMembership: () => stateMembership,
			joinRoom
		});
		const originalRoom = client.getRoom(CALL_ROOM);
		const hostMembership = vi.fn().mockReturnValue('invite');
		if (originalRoom) originalRoom.getMyMembership = hostMembership;

		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);

		expect(joinRoom).toHaveBeenCalledWith(CALL_ROOM);
		expect(result.current.url).toBeNull();

		const digest = vi.spyOn(globalThis.crypto.subtle, 'digest');
		await act(async () => finishJoin?.());
		expect(digest).not.toHaveBeenCalled();
		expect(result.current.url).toBeNull();

		act(() => {
			hostMembership.mockReturnValue('join');
			client.emitTest(RoomEvent.MyMembership, originalRoom, 'join');
		});
		expect(digest).not.toHaveBeenCalled();
		expect(result.current.url).toBeNull();

		act(() => {
			stateMembership = 'join';
			client.emitTest(
				RoomStateEvent.Events,
				{ getType: () => EventType.RoomMember },
				{ roomId: CALL_ROOM }
			);
		});
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const url = new URL(result.current.url!);
		expect(url.origin).toBe('https://call.oriso.example');
		expect(url.search).toBe('');
		const fragment = new URLSearchParams(url.hash.slice(2));
		expect(fragment.get('roomId')).toBe(CALL_ROOM);
		expect(fragment.get('deviceId')).toBe('ORISO_WEB_123');
		expect(fragment.get('userId')).toBe('@user:oriso.example');
		expect(fragment.get('baseUrl')).toBe('https://matrix.oriso.example');
		expect(fragment.get('widgetId')).toMatch(/^oriso-call-[a-f0-9]{64}$/);
		// Without a selection the call takes the app's light default.
		// Pinned rather than inherited, so an upstream change to Element
		// Call's own default cannot silently restyle our call
		// (ORISO-Frontend#900).
		expect(fragment.get('theme')).toBe('light');
		expect(url.searchParams.has('accessToken')).toBe(false);
		expect(fragment.has('accessToken')).toBe(false);
		expect(fragment.has('password')).toBe(false);
		expect(fragment.has('enableE2EE')).toBe(false);
		// ADR-018 default: host asks Element Call for per-participant media E2EE.
		expect(fragment.get('perParticipantE2EE')).toBe('true');
	});

	it('stops waiting for unsynced membership when the call is closed', async () => {
		const client = createClient({ membership: 'invite' });
		const { unmount, result } = renderHook(() =>
			useElementCallWidget(client, { roomId: CALL_ROOM, isVideo: false })
		);

		await waitFor(() =>
			expect(client.on).toHaveBeenCalledWith(
				RoomStateEvent.Events,
				expect.any(Function)
			)
		);
		expect(result.current.url).toBeNull();
		unmount();

		expect(client.off).toHaveBeenCalledWith(
			RoomStateEvent.Events,
			expect.any(Function)
		);
		expect(client.off).toHaveBeenCalledWith(
			RoomEvent.MyMembership,
			expect.any(Function)
		);
	});

	it('reports a membership timeout and stops listening without mounting the widget', async () => {
		vi.useFakeTimers();
		try {
			const client = createClient({
				getWidgetMembership: () => 'invite'
			});
			const { result } = renderHook(() =>
				useElementCallWidget(client, {
					roomId: CALL_ROOM,
					isVideo: false
				})
			);

			await act(() => vi.advanceTimersByTimeAsync(20_000));

			expect(result.current.error?.name).toBe(
				'CallRoomMembershipTimeoutError'
			);
			expect(result.current.url).toBeNull();
			expect(client.off).toHaveBeenCalledWith(
				RoomStateEvent.Events,
				expect.any(Function)
			);
		} finally {
			vi.useRealTimers();
		}
	});

	/*
	 * Dev, 4 Dec 2026: the same person joined one call from two tabs, and the
	 * call's encryption never got ready in the second. The second tab is
	 * refused before any widget exists.
	 */
	it('refuses the call while another tab of the same device is in a call', async () => {
		// A device of its own: other tests leave this tab's lock entries behind.
		const other = 'oriso-call:@user:oriso.example:ORISO_WEB_TWO_TABS';
		Object.defineProperty(navigator, 'locks', {
			configurable: true,
			value: {
				request: (
					name: string,
					_options: unknown,
					callback: (lock: null | { name: string }) => unknown
				) => Promise.resolve(callback(name === other ? null : { name }))
			}
		});
		try {
			const client = createClient();
			client.getDeviceId = vi.fn().mockReturnValue('ORISO_WEB_TWO_TABS');
			const { result } = renderHook(() =>
				useElementCallWidget(client, {
					roomId: CALL_ROOM,
					isVideo: true
				})
			);

			await waitFor(() =>
				expect(result.current.error?.name).toBe(
					'CallOpenInAnotherTabError'
				)
			);
			expect(result.current.url).toBeNull();
		} finally {
			Reflect.deleteProperty(navigator, 'locks');
		}
	});

	it('omits media E2EE when the environment kill-switch is false', async () => {
		// The on path alone would still pass if the parameter were always set,
		// which would silently make the kill-switch unusable (ElementCall#35).
		setAppConfig({
			releaseToggles: { enableCallMediaE2EE: false }
		} as never);
		const client = createClient();

		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const fragment = new URLSearchParams(
			new URL(result.current.url!).hash.slice(2)
		);
		expect(fragment.get('perParticipantE2EE')).toBeNull();
	});

	it('passes the counselling centre’s backdrop, when it set one', async () => {
		setAppConfig({ calls: { atmosphere: 'nebel' } } as never);
		const client = createClient();

		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		expect(
			new URLSearchParams(new URL(result.current.url!).hash.slice(2)).get(
				'orisoAtmosphere'
			)
		).toBe('nebel');
	});

	it('leaves the backdrop off the URL entirely when no centre set one', async () => {
		// An empty parameter is not the same as no parameter: the call falls
		// back to the handoff's default only when it is told nothing at all.
		setAppConfig({} as never);
		const client = createClient();

		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		expect(
			new URLSearchParams(new URL(result.current.url!).hash.slice(2)).has(
				'orisoAtmosphere'
			)
		).toBe(false);
	});

	describe('a guest without a personal scheme (Frank, 30 Nov)', () => {
		const deviceSays = (dark: boolean | undefined) =>
			vi.stubGlobal(
				'matchMedia',
				dark === undefined
					? undefined
					: (query: string) => ({
							matches: dark && query.includes('dark'),
							media: query
						})
			);
		afterEach(() => vi.unstubAllGlobals());

		it('follows a dark device', () => {
			deviceSays(true);
			expect(callAppearance(undefined).name).toBe('dark');
		});

		it('follows a light device', () => {
			deviceSays(false);
			expect(callAppearance(undefined).name).toBe('light');
		});

		it('takes light when the device says nothing', () => {
			deviceSays(undefined);
			expect(callAppearance(undefined).name).toBe('light');
		});

		it("keeps the person's own choice over the device", () => {
			deviceSays(true);
			expect(callAppearance({ theme: 'light-high-contrast' }).name).toBe(
				'light-high-contrast'
			);
		});
	});

	describe('starting with the pre-join choice (ElementCall#116)', () => {
		const fragmentOf = (url: string) =>
			new URLSearchParams(new URL(url).hash.slice(2));

		it('puts the on/off choice and the device labels on the widget URL', async () => {
			const client = createClient();
			const { result } = renderHook(() =>
				useElementCallWidget(client, {
					roomId: CALL_ROOM,
					isVideo: true,
					callStart: {
						audioEnabled: true,
						videoEnabled: false,
						audioInput: 'Jabra Evolve2 Headset',
						videoInput: 'Logitech C920 & Co'
					}
				})
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());

			const fragment = fragmentOf(result.current.url!);
			expect(fragment.get('audioEnabled')).toBe('true');
			expect(fragment.get('videoEnabled')).toBe('false');
			expect(fragment.get('audioInput')).toBe('Jabra Evolve2 Headset');
			expect(fragment.get('videoInput')).toBe('Logitech C920 & Co');
		});

		it('puts the saved speaker and background blur on the widget URL (#2558)', async () => {
			const client = createClient();
			const { result } = renderHook(() =>
				useElementCallWidget(client, {
					roomId: CALL_ROOM,
					isVideo: true,
					callStart: {
						audioOutput: 'Jabra Evolve2 Headset',
						backgroundBlur: false
					}
				})
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());

			const fragment = fragmentOf(result.current.url!);
			expect(fragment.get('audioOutput')).toBe('Jabra Evolve2 Headset');
			expect(fragment.get('backgroundBlur')).toBe('false');
			expect(fragment.has('audioEnabled')).toBe(false);
		});

		it('leaves them off the URL without a check', async () => {
			const client = createClient();
			const { result } = renderHook(() =>
				useElementCallWidget(client, {
					roomId: CALL_ROOM,
					isVideo: true
				})
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());

			const fragment = fragmentOf(result.current.url!);
			for (const name of [
				'audioEnabled',
				'videoEnabled',
				'audioInput',
				'videoInput',
				'audioOutput',
				'backgroundBlur'
			])
				expect(fragment.has(name)).toBe(false);
		});

		it('does not rebuild the URL for an equal choice in a new object', async () => {
			// A rebuilt URL with any difference navigates the running call.
			const client = createClient();
			const { result, rerender } = renderHook(
				({ start }) =>
					useElementCallWidget(client, {
						roomId: CALL_ROOM,
						isVideo: true,
						callStart: start
					}),
				{
					initialProps: {
						start: { audioEnabled: false, videoEnabled: false }
					}
				}
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const first = result.current.url;
			rerender({ start: { audioEnabled: false, videoEnabled: false } });
			expect(result.current.url).toBe(first);
		});
	});

	describe('handing the Traeger brand to the call (#2188)', () => {
		const LOGO_ROUTE =
			'https://app.oriso.example/service/tenant/public/branding/14/logo';

		const tenantWith = (theming: Record<string, unknown>, id = 14) =>
			({ id, theming }) as never;

		const wrapperFor =
			(read: () => unknown) =>
			({ children }: { children: React.ReactNode }) => (
				<TenantContext.Provider
					value={{
						tenant: read() as never,
						setTenant: vi.fn(),
						updateTenantSettings: vi.fn()
					}}
				>
					{children}
				</TenantContext.Provider>
			);

		const fragmentOf = (url: string) =>
			new URLSearchParams(new URL(url).hash.slice(2));

		const urlFor = async (tenant: unknown) => {
			const client = createClient();
			const { result } = renderHook(
				() =>
					useElementCallWidget(client, {
						roomId: CALL_ROOM,
						isVideo: true
					}),
				tenant === undefined
					? undefined
					: { wrapper: wrapperFor(() => tenant) }
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());
			return result.current.url!;
		};

		it('writes the colours and the logo route into the address', async () => {
			const fragment = fragmentOf(
				await urlFor(
					tenantWith({
						primaryColor: '#0A7A3C',
						accent: '#646d78',
						signal: '#b1005e',
						logo: 'data:image/png;base64,AAAA'
					})
				)
			);

			expect(fragment.get('orisoPrimary')).toBe('0a7a3c');
			expect(fragment.get('orisoAccent')).toBe('646d78');
			expect(fragment.get('orisoSignal')).toBe('b1005e');
			expect(fragment.get('orisoLogo')).toBe(LOGO_ROUTE);
		});

		it('sends nothing for a Traeger that set no colours and no logo', async () => {
			const fragment = fragmentOf(
				await urlFor(tenantWith({ primaryColor: '', logo: '' }))
			);

			for (const name of [
				'orisoPrimary',
				'orisoAccent',
				'orisoSignal',
				'orisoLogo'
			])
				expect(fragment.has(name)).toBe(false);
		});

		it('sends nothing while no tenant is resolved, and outside a tenant context', async () => {
			for (const tenant of [undefined, null]) {
				const fragment = fragmentOf(await urlFor(tenant));
				expect(
					[...fragment.keys()].filter((name) =>
						/^orisoPrimary|orisoAccent|orisoSignal|orisoLogo$/.test(
							name
						)
					)
				).toEqual([]);
			}
		});

		it('sends no colour for a pale primary, as the app keeps its default palette', async () => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			const fragment = fragmentOf(
				await urlFor(
					tenantWith({
						primaryColor: '#888888',
						accent: '#646d78',
						signal: '#b1005e',
						logo: 'x'
					})
				)
			);

			for (const name of ['orisoPrimary', 'orisoAccent', 'orisoSignal'])
				expect(fragment.has(name)).toBe(false);
			expect(fragment.get('orisoLogo')).toBe(LOGO_ROUTE);
		});

		it('leaves the logo off for a Traeger without one, the colours stay', async () => {
			const fragment = fragmentOf(
				await urlFor(
					tenantWith({ primaryColor: '#0a7a3c', logo: null })
				)
			);

			expect(fragment.get('orisoPrimary')).toBe('0a7a3c');
			expect(fragment.has('orisoLogo')).toBe(false);
		});

		it('leaves every existing parameter exactly as it was, in the same order', async () => {
			setAppConfig({ calls: { atmosphere: 'nebel' } } as never);
			const without = fragmentOf(await urlFor(undefined));
			const withBrand = fragmentOf(
				await urlFor(
					tenantWith({
						primaryColor: '#0a7a3c',
						accent: '#646d78',
						signal: '#b1005e',
						logo: 'x'
					})
				)
			);

			const brandNames = [
				'orisoPrimary',
				'orisoAccent',
				'orisoSignal',
				'orisoLogo'
			];
			const existing = (fragment: URLSearchParams) =>
				[...fragment.entries()].filter(
					// The widget id carries a per-mount nonce.
					([name]) =>
						!brandNames.includes(name) && name !== 'widgetId'
				);

			expect(existing(withBrand)).toEqual(existing(without));
			expect(existing(withBrand).map(([name]) => name)).toEqual(
				expect.arrayContaining([
					'header',
					'orisoDesign',
					'theme',
					'orisoAtmosphere',
					'callIntent'
				])
			);
			expect(withBrand.get('header')).toBe('none');
		});

		it('does not rebuild the address when the tenant refreshes or changes mid-call', async () => {
			// The brand is handed over at the start. A rebuilt address with any
			// difference would navigate the running call.
			const client = createClient();
			let current: unknown = tenantWith({
				primaryColor: '#0a7a3c',
				logo: 'x'
			});
			const wrapper = wrapperFor(() => current);
			const { result, rerender } = renderHook(
				() =>
					useElementCallWidget(client, {
						roomId: CALL_ROOM,
						isVideo: true
					}),
				{ wrapper }
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const first = result.current.url;
			expect(fragmentOf(first!).get('orisoPrimary')).toBe('0a7a3c');

			// The same Traeger resolved again (a locale change does that) ...
			current = tenantWith({ primaryColor: '#0a7a3c', logo: 'x' });
			rerender();
			expect(result.current.url).toBe(first);

			// ... and even another one: the running call keeps its own.
			current = tenantWith({ primaryColor: '#a5000a' }, 15);
			rerender();
			expect(result.current.url).toBe(first);
		});

		it('keeps the brand it started with through a client refresh', async () => {
			// A token refresh rebuilds the address with a new client. The call
			// started before the tenant resolved; adding the brand now would
			// change the iframe's src and navigate the running call.
			let current: unknown = null;
			const { result, rerender } = renderHook(
				({ c }: { c: ReturnType<typeof createClient> }) =>
					useElementCallWidget(c, {
						roomId: CALL_ROOM,
						isVideo: true
					}),
				{
					initialProps: { c: createClient() },
					wrapper: wrapperFor(() => current)
				}
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const first = result.current.url;
			expect(fragmentOf(first!).has('orisoPrimary')).toBe(false);

			current = tenantWith({ primaryColor: '#0a7a3c', logo: 'x' });
			rerender({ c: createClient() });
			await waitFor(() => expect(result.current.url).not.toBeNull());
			expect(result.current.url).toBe(first);
		});

		it('keeps the key rotation it started with through a client refresh', async () => {
			// FE#3128: the admin's change is for the next call, not this one.
			setAppConfig({ callKeyRotation: 'LEAVE' } as never);
			const { result, rerender } = renderHook(
				({ c }: { c: ReturnType<typeof createClient> }) =>
					useElementCallWidget(c, {
						roomId: CALL_ROOM,
						isVideo: true
					}),
				{ initialProps: { c: createClient() } }
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const first = result.current.url;
			expect(fragmentOf(first!).get('orisoKeyRotation')).toBe('LEAVE');

			setAppConfig({ callKeyRotation: 'NEVER' } as never);
			rerender({ c: createClient() });
			await waitFor(() => expect(result.current.url).not.toBeNull());
			expect(result.current.url).toBe(first);
		});
	});

	describe('telling the call its language, kind and topic (FE#2233)', () => {
		const fragmentOf = (url: string) =>
			new URLSearchParams(new URL(url).hash.slice(2));

		type HostProps = {
			c: ReturnType<typeof createClient>;
			roomId: string | null;
			language?: string | null;
			callType?: 'single' | 'circle' | 'group' | null;
			callTopic?: string | null;
			hostContextPending?: boolean;
			startPending?: boolean;
		};

		const mount = (initialProps: HostProps) =>
			renderHook(
				({ c, roomId, ...rest }: HostProps) =>
					useElementCallWidget(c, { roomId, isVideo: true, ...rest }),
				{ initialProps }
			);

		it('writes the app language, the kind and the topic into the address', async () => {
			const { result } = mount({
				c: createClient(),
				roomId: CALL_ROOM,
				language: 'de@informal',
				callType: 'single',
				callTopic: 'Schulden'
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const fragment = fragmentOf(result.current.url!);
			expect(fragment.get('lang')).toBe('de@informal');
			expect(fragment.get('orisoCallType')).toBe('single');
			expect(fragment.get('orisoTopic')).toBe('Schulden');
		});

		it('passes circle for a Gesprächskreis', async () => {
			const { result } = mount({
				c: createClient(),
				roomId: CALL_ROOM,
				callType: 'circle'
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			expect(fragmentOf(result.current.url!).get('orisoCallType')).toBe(
				'circle'
			);
		});

		it('leaves language and topic off the address when unknown', async () => {
			const { result } = mount({
				c: createClient(),
				roomId: CALL_ROOM,
				callType: 'single',
				callTopic: null
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const fragment = fragmentOf(result.current.url!);
			expect(fragment.has('lang')).toBe(false);
			expect(fragment.has('orisoTopic')).toBe(false);
		});

		it('builds no address while the conversation is still being looked up', async () => {
			const client = createClient();
			const { result, rerender } = mount({
				c: client,
				roomId: CALL_ROOM,
				callType: 'group',
				hostContextPending: true
			});
			// The join and membership wait run meanwhile; only the address waits.
			await waitFor(() => expect(client.getRoom).toHaveBeenCalled());
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 20));
			});
			expect(result.current.url).toBeNull();

			rerender({
				c: client,
				roomId: CALL_ROOM,
				callType: 'circle',
				callTopic: null,
				hostContextPending: false
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			expect(fragmentOf(result.current.url!).get('orisoCallType')).toBe(
				'circle'
			);
		});

		it('starts the call only once the invitation is out (#2864 b)', async () => {
			const client = createClient();
			const { result, rerender } = mount({
				c: client,
				roomId: CALL_ROOM,
				callType: 'single',
				startPending: true
			});
			// The room is joined meanwhile; Element Call waits for its address.
			await waitFor(() => expect(client.getRoom).toHaveBeenCalled());
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 20));
			});
			expect(result.current.url).toBeNull();

			rerender({
				c: client,
				roomId: CALL_ROOM,
				callType: 'single',
				startPending: false
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
		});

		it('does not rebuild the address when the language, kind or topic change mid-call', async () => {
			// A different address would navigate the running call.
			const client = createClient();
			const { result, rerender } = mount({
				c: client,
				roomId: CALL_ROOM,
				language: 'de',
				callType: 'single',
				callTopic: 'Schulden'
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const first = result.current.url;

			rerender({
				c: client,
				roomId: CALL_ROOM,
				language: 'en',
				callType: 'group',
				callTopic: 'Debt'
			});
			expect(result.current.url).toBe(first);
		});

		it('keeps what it started with through a client refresh', async () => {
			const { result, rerender } = mount({
				c: createClient(),
				roomId: CALL_ROOM,
				language: 'de',
				callType: 'single',
				callTopic: 'Schulden'
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const first = result.current.url;

			rerender({
				c: createClient(),
				roomId: CALL_ROOM,
				language: 'en',
				callType: 'single',
				callTopic: 'Debt'
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			expect(result.current.url).toBe(first);
		});

		it('takes the current values for the next call, even in the same room', async () => {
			const client = createClient();
			const { result, rerender } = mount({
				c: client,
				roomId: CALL_ROOM,
				language: 'de',
				callType: 'single',
				callTopic: 'Schulden'
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());

			// The call ended: no room.
			rerender({ c: client, roomId: null, language: 'en' });
			expect(result.current.url).toBeNull();

			rerender({
				c: client,
				roomId: CALL_ROOM,
				language: 'en',
				callType: 'single',
				callTopic: 'Debt'
			});
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const fragment = fragmentOf(result.current.url!);
			expect(fragment.get('lang')).toBe('en');
			expect(fragment.get('orisoTopic')).toBe('Debt');
		});
	});

	it('fails closed when the host cannot join the call room', async () => {
		const joinRoom = vi.fn().mockRejectedValue(new Error('join denied'));
		const client = createClient({ membership: 'invite', joinRoom });

		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: false
			})
		);

		await waitFor(() =>
			expect(result.current.error?.message).toBe('join denied')
		);
		expect(result.current.url).toBeNull();
		expect(widgetApiMocks.apiInstances).toHaveLength(0);
	});

	it('uses a different opaque widget id for each mounted call surface', async () => {
		const firstClient = createClient();
		const secondClient = createClient();
		const first = renderHook(() =>
			useElementCallWidget(firstClient, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		const second = renderHook(() =>
			useElementCallWidget(secondClient, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		await waitFor(() => {
			expect(first.result.current.url).not.toBeNull();
			expect(second.result.current.url).not.toBeNull();
		});

		const widgetId = (url: string): string | null =>
			new URLSearchParams(new URL(url).hash.slice(2)).get('widgetId');

		expect(widgetId(first.result.current.url!)).not.toBe(
			widgetId(second.result.current.url!)
		);
	});

	it('rejects an iframe from any origin other than the configured Element Call origin', async () => {
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const iframe = document.createElement('iframe');
		iframe.src = 'https://attacker.example/room';
		act(() => result.current.attachIframe(iframe));

		expect(result.current.error?.message).toMatch(/origin/i);
		expect(widgetApiMocks.apiInstances).toHaveLength(0);
	});

	it('blocks spoofed messages on the mounted widget channel', async () => {
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));

		const widgetId = new URLSearchParams(
			new URL(result.current.url!).hash.slice(2)
		).get('widgetId');
		const spoofedMessage = new MessageEvent('message', {
			data: { widgetId },
			origin: 'https://attacker.example',
			source: window
		});
		const stopImmediatePropagation = vi.spyOn(
			spoofedMessage,
			'stopImmediatePropagation'
		);

		window.dispatchEvent(spoofedMessage);

		expect(stopImmediatePropagation).toHaveBeenCalledTimes(1);
	});

	/*
	 * FE#1134 (Frank, 30 Nov): a 1:1 opened dark while a bigger group call was
	 * light. Every call gets the same appearance input: the person's scheme,
	 * contrast and text size, whatever the conversation type or intent.
	 */
	it.each([
		['single', true],
		['single', false],
		['group', true],
		['group', false],
		['circle', true],
		['circle', false]
	] as const)(
		"opens the %s call (video %s) in the person's own appearance",
		async (callType, isVideo) => {
			for (const theme of [
				'dark-high-contrast',
				'light-medium-contrast',
				'dark'
			] as const) {
				const client = createClient();
				const { result, unmount } = renderHook(() =>
					useElementCallWidget(client, {
						roomId: CALL_ROOM,
						isVideo,
						callType,
						appearance: { theme, fontScale: 1.25 }
					})
				);
				await waitFor(() => expect(result.current.url).not.toBeNull());
				const params = new URLSearchParams(
					new URL(result.current.url!).hash.slice(2)
				);
				expect(params.get('theme')).toBe(theme);
				expect(params.get('fontScale')).toBe('1.25');
				expect(params.get('callIntent')).toBe(
					isVideo ? 'video' : 'audio'
				);
				unmount();
			}
		}
	);

	it('gives the group call the same live theme update as the 1:1', async () => {
		for (const callType of ['single', 'group'] as const) {
			widgetApiMocks.apiInstances.length = 0;
			const client = createClient();
			const { result, rerender, unmount } = renderHook(
				({ theme }: { theme: ElementCallAppearance['theme'] }) =>
					useElementCallWidget(client, {
						roomId: CALL_ROOM,
						isVideo: true,
						callType,
						appearance: { theme, fontScale: 1 }
					}),
				{ initialProps: { theme: 'light' } }
			);
			await waitFor(() => expect(result.current.url).not.toBeNull());
			const iframe = document.createElement('iframe');
			iframe.src = result.current.url!;
			act(() => result.current.attachIframe(iframe));
			const api = widgetApiMocks.apiInstances[0];
			act(() => api.emit('ready', new CustomEvent('ready')));
			rerender({ theme: 'dark' });
			expect(api.updateTheme).toHaveBeenLastCalledWith({
				name: 'dark',
				fontScale: 1
			});
			unmount();
		}
	});

	it('updates appearance after ready without moving the iframe or changing start media', async () => {
		const client = createClient();
		type Input = {
			client: typeof client;
			theme: ElementCallAppearance['theme'];
			fontScale: number;
		};
		const initial: Input = {
			client,
			theme: 'light-medium-contrast',
			fontScale: 1.25
		};
		const start = { audioEnabled: false, videoEnabled: true } as const;
		const { result, rerender } = renderHook(
			({ client, theme, fontScale }: Input) =>
				useElementCallWidget(client, {
					roomId: CALL_ROOM,
					isVideo: true,
					callType: 'single',
					callStart: start,
					appearance: { theme, fontScale }
				}),
			{ initialProps: initial }
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());
		const src = result.current.url!;
		const params = new URLSearchParams(new URL(src).hash.slice(2));
		expect(params.get('fontScale')).toBe('1.25');
		expect(params.get('theme')).toBe('light-medium-contrast');
		expect(params.get('roomId')).toBe(CALL_ROOM);
		expect(params.get('audioEnabled')).toBe('false');
		expect(params.get('videoEnabled')).toBe('true');
		const iframe = document.createElement('iframe');
		iframe.src = src;
		act(() => result.current.attachIframe(iframe));
		const api = widgetApiMocks.apiInstances[0];
		const attach = result.current.attachIframe;

		rerender({ ...initial, theme: 'dark-medium-contrast', fontScale: 1.5 });
		expect(api.updateTheme).not.toHaveBeenCalled();
		act(() => api.emit('ready', new CustomEvent('ready')));
		expect(api.updateTheme).toHaveBeenLastCalledWith({
			name: 'dark-medium-contrast',
			fontScale: 1.5
		});

		const activeDevices = { audio_enabled: false, video_enabled: true };
		const mediaEvent = 'io.element.device_mute';
		act(() =>
			api.emit(
				`action:${mediaEvent}`,
				new CustomEvent(mediaEvent, {
					cancelable: true,
					detail: {
						action: mediaEvent,
						requestId: 'appearance-devices',
						widgetId: 'widget',
						data: activeDevices
					}
				})
			)
		);
		expect(result.current.devices).toEqual(activeDevices);

		const next: Input = {
			...initial,
			theme: 'dark-high-contrast',
			fontScale: 2
		};
		rerender(next);
		expect(api.updateTheme).toHaveBeenLastCalledWith({
			name: 'dark-high-contrast',
			fontScale: 2
		});
		rerender({ ...next, theme: 'dark', fontScale: 1 });
		expect(api.updateTheme).toHaveBeenLastCalledWith({
			name: 'dark',
			fontScale: 1
		});
		expect(api.updateTheme).toHaveBeenCalledTimes(3);
		expect(result.current.devices).toEqual(activeDevices);
		expect(result.current.url).toBe(src);
		expect(result.current.attachIframe).toBe(attach);
		expect(iframe.src).toBe(src);
		expect(api.stop).not.toHaveBeenCalled();
		expect(widgetApiMocks.apiInstances).toEqual([api]);

		// Refresh the Matrix client at the same identity and retain the exact address.
		rerender({
			...next,
			client: createClient(),
			theme: 'dark',
			fontScale: 1
		});
		await waitFor(() => expect(result.current.url).toBe(src));
		expect(iframe.src).toBe(src);
	});

	it('answers a call error and hands it to the error report (ORISO-Frontend#2926)', async () => {
		vi.mocked(reportCallError).mockClear();
		const onClose = vi.fn();
		// One client for the whole test: the hook rebuilds its URL whenever the
		// client changes, so a new client per render kept clearing the URL and
		// the iframe was often attached while it was null (no widget channel).
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true,
				onClose
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());
		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));
		const api = widgetApiMocks.apiInstances[0];

		const request = {
			action: 'org.oriso.call.error',
			requestId: 'error-1',
			widgetId: 'widget',
			data: {
				code: 'FAILED_TO_START_LIVEKIT',
				category: 'NETWORK_CONNECTIVITY'
			}
		};
		const event = new CustomEvent('org.oriso.call.error', {
			cancelable: true,
			detail: request
		});
		act(() => api.emit('action:org.oriso.call.error', event));

		expect(event.defaultPrevented).toBe(true);
		expect(api.transport.reply).toHaveBeenCalledWith(request, {});
		expect(reportCallError).toHaveBeenCalledWith(request.data);
		// Reporting is all it does: the error page stays until the person
		// closes it, so the call surface must not close here.
		expect(onClose).not.toHaveBeenCalled();
	});

	it('uses the ContentLoaded lifecycle and handles the first-party widget actions', async () => {
		const onClose = vi.fn();
		const onAlwaysOnScreenChange = vi.fn();
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true,
				onClose,
				onAlwaysOnScreenChange
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));

		expect(widgetApiMocks.widgetDefinitions[0]).toMatchObject({
			waitForIframeLoad: false
		});
		const api = widgetApiMocks.apiInstances[0];

		// Events fed before capability negotiation are dropped, so callers
		// wait for this before sending what the widget must see.
		expect(result.current.ready).toBe(false);
		act(() => api.emit('ready', new CustomEvent('ready')));
		expect(result.current.ready).toBe(true);
		// Must match the `theme=light` pin in the widget URL — a ready-time
		// update to any other scheme would flip the call after launch.
		expect(api.updateTheme).toHaveBeenCalledWith({ name: 'light' });

		const closeRequest = {
			action: 'io.element.close',
			requestId: 'close-1',
			widgetId: 'widget',
			data: {}
		};
		const closeEvent = new CustomEvent('io.element.close', {
			cancelable: true,
			detail: closeRequest
		});
		act(() => api.emit('action:io.element.close', closeEvent));
		expect(closeEvent.defaultPrevented).toBe(true);
		expect(api.transport.reply).toHaveBeenCalledWith(closeRequest, {});
		expect(onClose).toHaveBeenCalledTimes(1);

		const muteRequest = {
			action: 'io.element.device_mute',
			requestId: 'mute-1',
			widgetId: 'widget',
			data: { audio_enabled: false, video_enabled: true }
		};
		act(() =>
			api.emit(
				'action:io.element.device_mute',
				new CustomEvent('io.element.device_mute', {
					cancelable: true,
					detail: muteRequest
				})
			)
		);
		expect(api.transport.reply).toHaveBeenCalledWith(
			muteRequest,
			muteRequest.data
		);

		const stickyRequest = {
			action: 'set_always_on_screen',
			requestId: 'sticky-1',
			widgetId: 'widget',
			data: { value: true }
		};
		act(() =>
			api.emit(
				'action:set_always_on_screen',
				new CustomEvent('set_always_on_screen', {
					cancelable: true,
					detail: stickyRequest
				})
			)
		);
		expect(api.transport.reply).toHaveBeenCalledWith(stickyRequest, {
			success: true
		});
		expect(onAlwaysOnScreenChange).toHaveBeenCalledWith(true);

		for (const action of [
			'io.element.join',
			'io.element.tile_layout',
			'io.element.spotlight_layout'
		]) {
			const request = {
				action,
				requestId: `${action}-1`,
				widgetId: 'widget',
				data: {}
			};
			const event = new CustomEvent(action, {
				cancelable: true,
				detail: request
			});
			act(() => api.emit(`action:${action}`, event));
			expect(event.defaultPrevented).toBe(true);
			expect(api.transport.reply).toHaveBeenCalledWith(request, {});
		}

		await act(() => result.current.hangup());
		expect(api.transport.send).toHaveBeenCalledWith('im.vector.hangup', {});
	});

	it('tracks the call’s microphone and camera and switches them from the host', async () => {
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, { roomId: CALL_ROOM, isVideo: true })
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());
		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));
		const api = widgetApiMocks.apiInstances[0];
		expect(result.current.devices).toBeNull();

		// The call reports each change of its own.
		act(() =>
			api.emit(
				'action:io.element.device_mute',
				new CustomEvent('io.element.device_mute', {
					cancelable: true,
					detail: {
						action: 'io.element.device_mute',
						requestId: 'report-1',
						widgetId: 'widget',
						data: { audio_enabled: true, video_enabled: true }
					}
				})
			)
		);
		expect(result.current.devices).toEqual({
			audio_enabled: true,
			video_enabled: true
		});

		// The dock asks for a change; the call answers with its new state.
		api.transport.send.mockResolvedValueOnce({
			audio_enabled: false,
			video_enabled: true
		});
		await act(() => result.current.setDevices({ audio_enabled: false }));
		expect(api.transport.send).toHaveBeenCalledWith(
			'io.element.device_mute',
			{ audio_enabled: false }
		);
		expect(result.current.devices).toEqual({
			audio_enabled: false,
			video_enabled: true
		});
	});

	it('forwards local echoes, state updates, and allowed to-device events', async () => {
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true
			})
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));
		const api = widgetApiMocks.apiInstances[0];
		const rawEvent = {
			type: 'io.element.call.encryption_keys',
			content: { key: 'test-key' }
		};
		const roomEvent = {
			getRoomId: () => CALL_ROOM,
			getEffectiveEvent: () => rawEvent,
			getType: () => 'io.element.call.encryption_keys',
			getWireType: () => 'm.room.encrypted'
		};
		const stateEvent = {
			...roomEvent,
			getEffectiveEvent: () => ({
				type: 'org.matrix.msc3401.call.member',
				state_key: '@user:oriso.example',
				content: {}
			}),
			getType: () => 'org.matrix.msc3401.call.member'
		};
		const forbiddenEvent = {
			...roomEvent,
			getEffectiveEvent: () => ({
				type: 'm.room.message',
				content: { body: 'private counselling message' }
			}),
			getType: () => 'm.room.message'
		};
		let encryptedType = 'm.room.encrypted';
		const decryptionListeners = new Set<
			(event: unknown, error?: Error) => void
		>();
		const decryptedRawEvent = {
			type: 'io.element.call.reaction',
			content: { emoji: '👍' }
		};
		const encryptedEvent = {
			...roomEvent,
			getType: () => encryptedType,
			getEffectiveEvent: () => decryptedRawEvent,
			on: (
				eventName: string,
				listener: (event: unknown, error?: Error) => void
			) => {
				if (eventName === 'Event.decrypted') {
					decryptionListeners.add(listener);
				}
			},
			off: (
				eventName: string,
				listener: (event: unknown, error?: Error) => void
			) => {
				if (eventName === 'Event.decrypted') {
					decryptionListeners.delete(listener);
				}
			}
		};

		act(() => {
			client.emitTest('Room.localEchoUpdated', roomEvent);
			client.emitTest('Room.localEchoUpdated', forbiddenEvent);
			client.emitTest('Room.timeline', encryptedEvent, {}, false);
			client.emitTest('RoomState.events', stateEvent, {
				roomId: CALL_ROOM
			});
			client.emitTest('RoomState.events', forbiddenEvent, {
				roomId: CALL_ROOM
			});
			client.emitTest('toDeviceEvent', roomEvent);
			client.emitTest('toDeviceEvent', forbiddenEvent);
		});

		expect(api.feedEvent).toHaveBeenCalledWith(rawEvent, CALL_ROOM);
		expect(api.feedEvent).toHaveBeenCalledTimes(1);
		expect(decryptionListeners).toHaveLength(1);

		act(() => {
			encryptedType = 'io.element.call.reaction';
			decryptionListeners.forEach((listener) => listener(encryptedEvent));
		});
		expect(api.feedEvent).toHaveBeenCalledWith(
			decryptedRawEvent,
			CALL_ROOM
		);
		expect(api.feedEvent).toHaveBeenCalledTimes(2);
		expect(decryptionListeners).toHaveLength(0);
		expect(api.feedStateUpdate).toHaveBeenCalledWith(
			stateEvent.getEffectiveEvent()
		);
		expect(api.feedStateUpdate).toHaveBeenCalledTimes(1);
		expect(api.feedToDevice).toHaveBeenCalledWith(rawEvent, true);
		expect(api.feedToDevice).toHaveBeenCalledTimes(1);
	});

	it('feeds the widget an identity it may read but not send', async () => {
		/*
		 * The live wire of the whole transport.
		 *
		 * Identity moved out of room state — which Matrix does not encrypt —
		 * into an encrypted timeline event. The feed below filtered by the
		 * set of types the widget may SEND, so with the transport changed and
		 * this line left alone the event would have been dropped here: every
		 * test green, the capability granted, and every face in the call
		 * showing initials. It is now the RECEIVE set, which is wider by
		 * exactly this event.
		 */
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, { roomId: CALL_ROOM, isVideo: true })
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());
		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));
		const api = widgetApiMocks.apiInstances[0];

		const identityRaw = {
			type: 'org.oriso.call.identity',
			content: {
				kind: 'animal',
				file: 'fox.svg',
				bg: '#165E83',
				ink: '#ffffff'
			}
		};
		// It arrives sealed, as it must: that is the point of the move.
		let type = 'm.room.encrypted';
		const listeners = new Set<(event: unknown, error?: Error) => void>();
		const identityEvent = {
			getRoomId: () => CALL_ROOM,
			getType: () => type,
			getWireType: () => 'm.room.encrypted',
			getEffectiveEvent: () => identityRaw,
			on: (name: string, listener: (event: unknown) => void) => {
				if (name === 'Event.decrypted') listeners.add(listener);
			},
			off: (name: string, listener: (event: unknown) => void) => {
				if (name === 'Event.decrypted') listeners.delete(listener);
			}
		};

		act(() => {
			client.emitTest('Room.timeline', identityEvent, {}, false);
		});
		// Nothing is fed while it is still ciphertext.
		expect(api.feedEvent).not.toHaveBeenCalled();

		act(() => {
			type = 'org.oriso.call.identity';
			listeners.forEach((listener) => listener(identityEvent));
		});
		expect(api.feedEvent).toHaveBeenCalledWith(identityRaw, CALL_ROOM);
		expect(api.feedEvent).toHaveBeenCalledTimes(1);
	});

	it('reports, and does not silently swallow, a call event that never decrypts', async () => {
		vi.useFakeTimers();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const client = createClient();
			const { result } = renderHook(() =>
				useElementCallWidget(client, {
					roomId: CALL_ROOM,
					isVideo: true
				})
			);
			await vi.waitFor(() => expect(result.current.url).not.toBeNull());
			const iframe = document.createElement('iframe');
			iframe.src = result.current.url!;
			act(() => result.current.attachIframe(iframe));
			const api =
				widgetApiMocks.apiInstances[
					widgetApiMocks.apiInstances.length - 1
				];

			const decryptionListeners = new Set<
				(event: unknown, error?: Error) => void
			>();
			const stuckEvent = {
				getRoomId: () => CALL_ROOM,
				getId: () => '$stuck-key-event',
				getType: () => 'm.room.encrypted',
				getWireType: () => 'm.room.encrypted',
				getEffectiveEvent: () => ({ type: 'm.room.encrypted' }),
				on: (name: string, l: (e: unknown, err?: Error) => void) => {
					if (name === 'Event.decrypted') decryptionListeners.add(l);
				},
				off: (name: string, l: (e: unknown, err?: Error) => void) => {
					if (name === 'Event.decrypted')
						decryptionListeners.delete(l);
				}
			};

			act(() => {
				client.emitTest('Room.timeline', stuckEvent, {}, false);
			});
			expect(decryptionListeners.size).toBe(1);

			// A failed decryption must NOT drop the listener: Megolm keys often
			// arrive later and the SDK retries. It must be reported, though.
			act(() => {
				decryptionListeners.forEach((l) =>
					l(stuckEvent, new Error('The sender key is unknown'))
				);
			});
			expect(decryptionListeners.size).toBe(1);
			expect(api.feedEvent).not.toHaveBeenCalled();
			expect(warn).toHaveBeenCalledWith(
				'[call] call event still undecrypted, waiting for the key:',
				'$stuck-key-event',
				'The sender key is unknown'
			);

			// Only after the timeout is the event truly lost — and that loss is
			// what makes a connected call silent, so it must be loud.
			act(() => {
				vi.advanceTimersByTime(5 * 60 * 1000);
			});
			expect(decryptionListeners.size).toBe(0);
			expect(error).toHaveBeenCalledWith(
				'[call] dropping call event that never decrypted:',
				'$stuck-key-event',
				'in',
				CALL_ROOM,
				'— media keys carried by this event are lost'
			);
		} finally {
			warn.mockRestore();
			error.mockRestore();
			vi.useRealTimers();
		}
	});

	it('releases camera and microphone when the call ends, however it ended', async () => {
		const client = createClient();
		const { result, unmount } = renderHook(() =>
			useElementCallWidget(client, { roomId: CALL_ROOM, isVideo: true })
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));
		expect(iframe.src).toBe(result.current.url);

		// Element Call hanging up on its own side unmounts the iframe, which
		// calls the ref callback with null. Stopping the widget channel alone
		// would leave the iframe document — and its capture — alive.
		await act(async () => result.current.attachIframe(null));
		expect(iframe.src).toBe('about:blank');

		// And the same must hold when the surface simply unmounts.
		const second = document.createElement('iframe');
		second.src = result.current.url!;
		act(() => result.current.attachIframe(second));
		unmount();
		expect(second.src).toBe('about:blank');
	});

	it('preserves a mounted iframe across React ref callback replacement', async () => {
		const client = createClient();
		const firstClose = vi.fn();
		const nextClose = vi.fn();
		function Host({
			onClose,
			frameKey = 0
		}: {
			onClose: () => void;
			frameKey?: number;
		}) {
			const widget = useElementCallWidget(client, {
				roomId: CALL_ROOM,
				isVideo: true,
				onClose
			});
			return (
				<>
					{widget.url && (
						<iframe
							key={frameKey}
							title="Call lifecycle"
							src={widget.url}
							ref={widget.attachIframe}
						/>
					)}
					<output>{widget.error?.message}</output>
				</>
			);
		}
		const view = render(<Host onClose={firstClose} />);
		await waitFor(() =>
			expect(view.getByTitle('Call lifecycle')).toBeTruthy()
		);
		const iframe = view.getByTitle('Call lifecycle') as HTMLIFrameElement;
		const source = iframe.src;
		view.rerender(<Host onClose={nextClose} />);
		await act(async () => {});
		expect(iframe.src).toBe(source);
		expect(view.container.querySelector('output')?.textContent).toBe('');
		const closeRequest = {
			action: 'io.element.close',
			requestId: 'rerender-close',
			widgetId: 'widget',
			data: {}
		};
		const closeEvent = new CustomEvent('io.element.close', {
			cancelable: true,
			detail: closeRequest
		});
		const api = widgetApiMocks.apiInstances.at(-1)!;
		act(() => api.emit('action:io.element.close', closeEvent));
		expect(nextClose).toHaveBeenCalledTimes(1);
		expect(firstClose).not.toHaveBeenCalled();
		expect(api.transport.reply).toHaveBeenCalledWith(closeRequest, {});
		view.rerender(<Host onClose={nextClose} frameKey={1} />);
		await act(async () => {});
		const replacement = view.getByTitle(
			'Call lifecycle'
		) as HTMLIFrameElement;
		expect(replacement).not.toBe(iframe);
		expect(iframe.src).toBe('about:blank');
		expect(replacement.src).toBe(source);
		expect(view.container.querySelector('output')?.textContent).toBe('');
		view.unmount();
		await act(async () => {});
		expect(replacement.src).toBe('about:blank');
	});

	it('keeps a live call running through the client refresh that blanks its URL', async () => {
		/*
		 * A token refresh hands this hook a new `client`, and the preparation
		 * effect answers by setting `url` to null while it rebuilds. React
		 * sees the ref callback's identity change, detaches with null and
		 * re-attaches the SAME node — and the re-attachment happens while
		 * `url` is still null.
		 *
		 * The re-attachment used to return before claiming the node, so the
		 * microtask that decides whether an iframe has really gone found
		 * nothing attached and navigated a RUNNING call to `about:blank`. The
		 * rebuilt URL is byte-identical for the same account, so nothing
		 * navigated it back.
		 */
		const client = createClient();
		const { result, rerender } = renderHook(
			({ c }: { c: ReturnType<typeof createClient> }) =>
				useElementCallWidget(c, { roomId: CALL_ROOM, isVideo: true }),
			{ initialProps: { c: client } }
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());
		const source = result.current.url!;

		const iframe = document.createElement('iframe');
		iframe.src = source;
		act(() => result.current.attachIframe(iframe));
		const detach = result.current.attachIframe;

		// The refresh: same account, new client object.
		rerender({ c: createClient() });
		expect(result.current.url).toBeNull();

		// What React does in that one commit.
		act(() => detach(null));
		act(() => result.current.attachIframe(iframe));
		await act(async () => {});

		expect(iframe.src).toBe(source);

		// And the rebuilt URL still finds a live iframe to talk to.
		await waitFor(() => expect(result.current.url).toBe(source));
		act(() => result.current.attachIframe(iframe));
		expect(iframe.src).toBe(source);
	});

	it('keeps the negotiated widget channel through a token refresh (Verbindung verloren)', async () => {
		/*
		 * Frank on Dev, 1 Dec: an audio call ended after about a minute and a
		 * half with "Verbindung verloren", alone in the call, media fine.
		 *
		 * A token refresh hands this hook a new client. The ref callback's
		 * identity changes, React re-attaches the SAME iframe, and the hook
		 * used to stop the channel and open a new ClientWidgetApi on it. The
		 * widget negotiated its capabilities once, after content_loaded, and
		 * never does it again for a document that is already running, so the
		 * new channel had none. Element Call's next keepalive of its delayed
		 * leave event got "Missing capability" and MatrixRTC ended the call.
		 */
		const before = createClient();
		const { result, rerender } = renderHook(
			({ c }: { c: ReturnType<typeof createClient> }) =>
				useElementCallWidget(c, { roomId: CALL_ROOM, isVideo: true }),
			{ initialProps: { c: before } }
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());
		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));
		const api = widgetApiMocks.apiInstances.at(-1)!;
		act(() => api.emit('ready', new CustomEvent('ready')));
		expect(result.current.ready).toBe(true);

		const after = createClient();
		(after as any)._unstable_updateDelayedEvent = vi
			.fn()
			.mockResolvedValue({});
		const detach = result.current.attachIframe;
		rerender({ c: after });
		act(() => detach(null));
		act(() => result.current.attachIframe(iframe));
		await waitFor(() => expect(result.current.url).toBe(iframe.src));
		act(() => result.current.attachIframe(iframe));
		await act(async () => {});

		// One channel for the life of the iframe, still ready.
		expect(widgetApiMocks.apiInstances).toHaveLength(1);
		expect(api.stop).not.toHaveBeenCalled();
		expect(result.current.ready).toBe(true);

		// And it now speaks through the refreshed client.
		await api.driver.updateDelayedEvent('delay-1', 'restart');
		expect(
			(after as any)._unstable_updateDelayedEvent
		).toHaveBeenCalledWith('delay-1', 'restart');
	});

	it('ends the widget channel when the session signs out', async () => {
		/*
		 * A token refresh never hands this hook a null client: the service
		 * swaps the old SDK for the new one before announcing it. Only a
		 * sign-out (or a failed start) does. A call still open then must not
		 * keep a channel that sends through the removed session.
		 */
		const before = createClient();
		const { result, rerender } = renderHook(
			({ c }: { c: ReturnType<typeof createClient> | null }) =>
				useElementCallWidget(c as any, {
					roomId: CALL_ROOM,
					isVideo: true
				}),
			{
				initialProps: {
					c: before as ReturnType<typeof createClient> | null
				}
			}
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());
		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));
		const api = widgetApiMocks.apiInstances.at(-1)!;
		act(() => api.emit('ready', new CustomEvent('ready')));

		const detach = result.current.attachIframe;
		rerender({ c: null });
		act(() => detach(null));
		act(() => result.current.attachIframe(iframe));
		await act(async () => {});

		expect(api.stop).toHaveBeenCalled();
		expect(result.current.ready).toBe(false);
	});

	it('keeps a live call running when the same iframe is re-attached', async () => {
		const client = createClient();
		const { result } = renderHook(() =>
			useElementCallWidget(client, { roomId: CALL_ROOM, isVideo: true })
		);
		await waitFor(() => expect(result.current.url).not.toBeNull());

		const iframe = document.createElement('iframe');
		iframe.src = result.current.url!;
		act(() => result.current.attachIframe(iframe));

		// React hands the same element to a new ref callback whenever that
		// callback's identity changes. Releasing the devices here would kill
		// the media of a call that is still running.
		act(() => result.current.attachIframe(iframe));
		expect(iframe.src).toBe(result.current.url);

		// Swapping in a different iframe must still release the old one.
		const replacement = document.createElement('iframe');
		replacement.src = result.current.url!;
		act(() => result.current.attachIframe(replacement));
		expect(iframe.src).toBe('about:blank');
		expect(replacement.src).toBe(result.current.url);
	});

	describe('knocking in the call (ElementCall#109)', () => {
		const KNOCK_STATE = 'org.oriso.call.knock_state';
		const SET_KNOCK = 'org.oriso.call.set_knock';

		const mount = async (initial: {
			knockState: { waiting: number; knock: boolean | null } | null;
			onSetKnock?: (knock: boolean) => Promise<boolean>;
		}) => {
			const client = createClient();
			const hook = renderHook(
				(props: typeof initial) =>
					useElementCallWidget(client, {
						roomId: CALL_ROOM,
						isVideo: true,
						...props
					}),
				{ initialProps: initial }
			);
			await waitFor(() => expect(hook.result.current.url).not.toBeNull());
			const iframe = document.createElement('iframe');
			iframe.src = hook.result.current.url!;
			act(() => hook.result.current.attachIframe(iframe));
			const api = widgetApiMocks.apiInstances[0];
			return { ...hook, api };
		};

		const knockStateSends = (api: any) =>
			api.transport.send.mock.calls.filter(
				(call: unknown[]) => call[0] === KNOCK_STATE
			);

		const setKnock = (api: any, data: unknown) => {
			const request = {
				action: SET_KNOCK,
				requestId: 'set-knock-1',
				widgetId: 'widget',
				data
			};
			const event = new CustomEvent(SET_KNOCK, {
				cancelable: true,
				detail: request
			});
			act(() => api.emit(`action:${SET_KNOCK}`, event));
			return { request, event };
		};

		it('sends the state once the call is ready, and again when the count changes', async () => {
			const { api, rerender } = await mount({
				knockState: { waiting: 0, knock: true }
			});
			// Before capability negotiation the call would drop it.
			expect(knockStateSends(api)).toHaveLength(0);

			act(() => api.emit('ready', new CustomEvent('ready')));
			expect(knockStateSends(api)).toEqual([
				[KNOCK_STATE, { waiting: 0, knock: true }]
			]);

			rerender({ knockState: { waiting: 2, knock: true } });
			expect(knockStateSends(api).at(-1)).toEqual([
				KNOCK_STATE,
				{ waiting: 2, knock: true }
			]);

			// Same state again: nothing new to tell.
			rerender({ knockState: { waiting: 2, knock: true } });
			expect(knockStateSends(api)).toHaveLength(2);
		});

		it('sends knock null when the call has no link, and refuses set_knock', async () => {
			const onSetKnock = vi.fn();
			const { api } = await mount({
				knockState: { waiting: 1, knock: null },
				onSetKnock
			});
			act(() => api.emit('ready', new CustomEvent('ready')));
			expect(knockStateSends(api)).toEqual([
				[KNOCK_STATE, { waiting: 1, knock: null }]
			]);

			const { request, event } = setKnock(api, { knock: false });
			expect(event.defaultPrevented).toBe(true);
			expect(onSetKnock).not.toHaveBeenCalled();
			expect(api.transport.reply).toHaveBeenCalledWith(request, {
				error: { message: expect.any(String) }
			});
		});

		it('sends nothing for somebody who may not see knocks', async () => {
			const { api } = await mount({ knockState: null });
			act(() => api.emit('ready', new CustomEvent('ready')));
			expect(knockStateSends(api)).toHaveLength(0);
		});

		it('changes the link on set_knock, answers, and confirms the stored state', async () => {
			const onSetKnock = vi.fn().mockResolvedValue(false);
			const { api } = await mount({
				knockState: { waiting: 3, knock: true },
				onSetKnock
			});
			act(() => api.emit('ready', new CustomEvent('ready')));

			const { request } = setKnock(api, { knock: false });
			expect(onSetKnock).toHaveBeenCalledWith(false);
			await waitFor(() =>
				expect(api.transport.reply).toHaveBeenCalledWith(request, {})
			);
			expect(knockStateSends(api).at(-1)).toEqual([
				KNOCK_STATE,
				{ waiting: 3, knock: false }
			]);
		});

		it('answers with an error when the change did not land, so the call flips back', async () => {
			const onSetKnock = vi
				.fn()
				.mockRejectedValue(new Error('CATCH_ALL'));
			const { api } = await mount({
				knockState: { waiting: 0, knock: true },
				onSetKnock
			});
			act(() => api.emit('ready', new CustomEvent('ready')));

			const { request } = setKnock(api, { knock: false });
			await waitFor(() =>
				expect(api.transport.reply).toHaveBeenCalledWith(request, {
					error: { message: expect.any(String) }
				})
			);
			expect(api.transport.reply).not.toHaveBeenCalledWith(request, {});
			// And the truth again, in case the call lost track.
			expect(knockStateSends(api).at(-1)).toEqual([
				KNOCK_STATE,
				{ waiting: 0, knock: true }
			]);
		});

		it('refuses a set_knock without a boolean', async () => {
			const onSetKnock = vi.fn();
			const { api } = await mount({
				knockState: { waiting: 0, knock: true },
				onSetKnock
			});
			const { request } = setKnock(api, { knock: 'yes' });
			expect(onSetKnock).not.toHaveBeenCalled();
			expect(api.transport.reply).toHaveBeenCalledWith(request, {
				error: { message: expect.any(String) }
			});
		});
	});
	describe('call design: the window belongs to the call (S2)', () => {
		const WINDOW = 'org.oriso.call.window';
		const WINDOW_STATE = 'org.oriso.call.window_state';

		type Props = Parameters<typeof useElementCallWidget>[1];

		const mount = async (initial: Partial<Props>) => {
			const client = createClient();
			const hook = renderHook(
				(props: Partial<Props>) =>
					useElementCallWidget(client, {
						roomId: CALL_ROOM,
						isVideo: true,
						...props
					}),
				{ initialProps: initial }
			);
			await waitFor(() => expect(hook.result.current.url).not.toBeNull());
			const iframe = document.createElement('iframe');
			iframe.src = hook.result.current.url!;
			act(() => hook.result.current.attachIframe(iframe));
			const api = widgetApiMocks.apiInstances[0];
			return { ...hook, api };
		};

		const fragment = (url: string) =>
			new URLSearchParams(new URL(url).hash.slice(2));

		let requests = 0;
		const request = (api: any, action: string, data: unknown) => {
			const detail = {
				action,
				requestId: `${action}-${++requests}`,
				widgetId: 'widget',
				data
			};
			const event = new CustomEvent(action, {
				cancelable: true,
				detail
			});
			act(() => api.emit(`action:${action}`, event));
			return { detail, event };
		};

		it('asks the call for its own window buttons only when the host hides its own', async () => {
			const on = await mount({ hostChrome: true });
			expect(
				fragment(on.result.current.url!).get('orisoHostChrome')
			).toBe('1');
			on.unmount();
			widgetApiMocks.apiInstances.length = 0;
			const off = await mount({});
			expect(
				fragment(off.result.current.url!).has('orisoHostChrome')
			).toBe(false);
		});

		it('passes the kind of conversation, not its size (S6b)', async () => {
			const group = await mount({ callType: 'group' });
			expect(
				fragment(group.result.current.url!).get('orisoCallType')
			).toBe('group');
			group.unmount();
			const single = await mount({ callType: 'single' });
			expect(
				fragment(single.result.current.url!).get('orisoCallType')
			).toBe('single');
			single.unmount();
			const unknown = await mount({});
			expect(
				fragment(unknown.result.current.url!).has('orisoCallType')
			).toBe(false);
		});

		it('offers "Link teilen" only with somebody to make the link (S8)', async () => {
			const withHandler = await mount({
				invite: true,
				onInviteLink: async () => 'https://app.oriso.test/c/1'
			});
			expect(
				fragment(withHandler.result.current.url!).get('orisoInvite')
			).toBe('1');
			withHandler.unmount();
			const without = await mount({ invite: true });
			expect(
				fragment(without.result.current.url!).has('orisoInvite')
			).toBe(false);
		});

		it('answers invite_link with the url, or with an error string', async () => {
			const onInviteLink = vi
				.fn()
				.mockResolvedValueOnce('https://app.oriso.test/c/1')
				.mockResolvedValueOnce(null)
				.mockRejectedValueOnce(new Error('CATCH_ALL'));
			const { api } = await mount({ invite: true, onInviteLink });

			const ok = request(api, 'org.oriso.call.invite_link', {});
			expect(ok.event.defaultPrevented).toBe(true);
			await waitFor(() =>
				expect(api.transport.reply).toHaveBeenCalledWith(ok.detail, {
					url: 'https://app.oriso.test/c/1'
				})
			);
			const none = request(api, 'org.oriso.call.invite_link', {});
			await waitFor(() =>
				expect(api.transport.reply).toHaveBeenCalledWith(none.detail, {
					error: expect.any(String)
				})
			);
			const failed = request(api, 'org.oriso.call.invite_link', {});
			await waitFor(() =>
				expect(api.transport.reply).toHaveBeenCalledWith(
					failed.detail,
					{
						error: expect.any(String)
					}
				)
			);
		});

		it('runs minimise and toggle_fullscreen and answers {}', async () => {
			const onWindowCommand = vi.fn();
			const { api } = await mount({ hostChrome: true, onWindowCommand });

			const minimise = request(api, WINDOW, { command: 'minimise' });
			expect(minimise.event.defaultPrevented).toBe(true);
			expect(onWindowCommand).toHaveBeenLastCalledWith('minimise');
			expect(api.transport.reply).toHaveBeenCalledWith(
				minimise.detail,
				{}
			);

			const toggle = request(api, WINDOW, {
				command: 'toggle_fullscreen'
			});
			expect(onWindowCommand).toHaveBeenLastCalledWith(
				'toggle_fullscreen'
			);
			expect(api.transport.reply).toHaveBeenCalledWith(toggle.detail, {});
		});

		it('refuses an unknown window command', async () => {
			const onWindowCommand = vi.fn();
			const { api } = await mount({ hostChrome: true, onWindowCommand });
			const { detail } = request(api, WINDOW, { command: 'close' });
			expect(onWindowCommand).not.toHaveBeenCalled();
			expect(api.transport.reply).toHaveBeenCalledWith(detail, {
				error: { message: expect.any(String) }
			});
		});

		it('tells the call the window state once ready and on every change', async () => {
			const { api, rerender } = await mount({
				hostChrome: true,
				windowState: { fullscreen: false }
			});
			const sends = () =>
				api.transport.send.mock.calls.filter(
					(call: unknown[]) => call[0] === WINDOW_STATE
				);
			expect(sends()).toHaveLength(0);

			act(() => api.emit('ready', new CustomEvent('ready')));
			expect(sends()).toEqual([[WINDOW_STATE, { fullscreen: false }]]);

			rerender({ hostChrome: true, windowState: { fullscreen: true } });
			expect(sends().at(-1)).toEqual([
				WINDOW_STATE,
				{ fullscreen: true }
			]);

			// The same state in a new object is not a change.
			rerender({ hostChrome: true, windowState: { fullscreen: true } });
			expect(sends()).toHaveLength(2);
		});

		it('tells the call its counsellors once ready and whenever the list changes', async () => {
			const COUNSELLORS = 'org.oriso.call.counsellors';
			const { api, rerender } = await mount({ counsellors: [] });
			const sends = () =>
				api.transport.send.mock.calls.filter(
					(call: unknown[]) => call[0] === COUNSELLORS
				);
			expect(sends()).toHaveLength(0);

			act(() => api.emit('ready', new CustomEvent('ready')));
			expect(sends()).toEqual([[COUNSELLORS, { userIds: [] }]]);

			rerender({ counsellors: ['@counsellor:example'] });
			expect(sends().at(-1)).toEqual([
				COUNSELLORS,
				{ userIds: ['@counsellor:example'] }
			]);

			// The same people in a new array are not a change.
			rerender({ counsellors: ['@counsellor:example'] });
			expect(sends()).toHaveLength(2);
		});

		describe('UserService#1662: the call loses its link live', () => {
			const INVITE_AVAILABLE = 'org.oriso.call.invite_available';
			const onInviteLink = async () => 'https://app.oriso.test/c/1';
			const sends = (api: any) =>
				api.transport.send.mock.calls.filter(
					(call: unknown[]) => call[0] === INVITE_AVAILABLE
				);

			it('tells the call once ready and on every change, without a new address', async () => {
				const { api, rerender, result } = await mount({
					invite: true,
					onInviteLink
				});
				const url = result.current.url;
				act(() => api.emit('ready', new CustomEvent('ready')));
				expect(sends(api)).toEqual([
					[INVITE_AVAILABLE, { available: true }]
				]);

				rerender({
					invite: true,
					onInviteLink,
					inviteAvailable: false
				});
				expect(sends(api).at(-1)).toEqual([
					INVITE_AVAILABLE,
					{ available: false }
				]);
				expect(result.current.url).toBe(url);

				rerender({
					invite: true,
					onInviteLink,
					inviteAvailable: false
				});
				expect(sends(api)).toHaveLength(2);

				rerender({ invite: true, onInviteLink, inviteAvailable: true });
				expect(sends(api).at(-1)).toEqual([
					INVITE_AVAILABLE,
					{ available: true }
				]);
			});

			it('says nothing when the call never offered a link', async () => {
				const { api } = await mount({ inviteAvailable: false });
				act(() => api.emit('ready', new CustomEvent('ready')));
				expect(sends(api)).toHaveLength(0);
			});
		});

		describe('#211 review: the share button over the call', () => {
			const HOST_SHARE = 'org.oriso.call.host_share';
			const sends = (api: any) =>
				api.transport.send.mock.calls.filter(
					(call: unknown[]) => call[0] === HOST_SHARE
				);

			it('tells the call whether it is shown, once ready and on a change', async () => {
				const { api, rerender } = await mount({
					hostShareShown: false
				});
				act(() => api.emit('ready', new CustomEvent('ready')));
				expect(sends(api)).toEqual([[HOST_SHARE, { shown: false }]]);
				rerender({ hostShareShown: true });
				expect(sends(api).at(-1)).toEqual([
					HOST_SHARE,
					{ shown: true }
				]);
				rerender({ hostShareShown: true });
				expect(sends(api)).toHaveLength(2);
			});

			it('says nothing for null', async () => {
				const { api } = await mount({});
				act(() => api.emit('ready', new CustomEvent('ready')));
				expect(sends(api)).toHaveLength(0);
			});

			it('takes the place the call asks for, and refuses an unknown one', async () => {
				const onHostSharePlace = vi.fn();
				const { api } = await mount({ onHostSharePlace });
				const ok = request(api, 'org.oriso.call.host_share_place', {
					place: 'header'
				});
				expect(ok.event.defaultPrevented).toBe(true);
				expect(onHostSharePlace).toHaveBeenLastCalledWith('header');
				expect(api.transport.reply).toHaveBeenCalledWith(ok.detail, {});
				const bad = request(api, 'org.oriso.call.host_share_place', {
					place: 'middle'
				});
				expect(onHostSharePlace).toHaveBeenCalledOnce();
				expect(api.transport.reply).toHaveBeenCalledWith(bad.detail, {
					error: expect.anything()
				});
			});
		});

		it('sends no counsellor list when the host gives none', async () => {
			const { api } = await mount({});
			act(() => api.emit('ready', new CustomEvent('ready')));
			expect(
				api.transport.send.mock.calls.some(
					(call: unknown[]) =>
						call[0] === 'org.oriso.call.counsellors'
				)
			).toBe(false);
		});
	});
});
