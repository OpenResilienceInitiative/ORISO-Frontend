// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	ActiveSessionContext,
	AUTHORITIES,
	E2EEContext,
	ServerSettingsContext,
	TenantContext,
	UserDataContext
} from '../../globalState';
import type { TenantDataInterface } from '../../globalState/interfaces';
import { MessageTimeline } from '../session/MessageTimeline';
import { MessageItemComponent, type MessageItem } from './MessageItemComponent';
import {
	MOCK_ASKER_MATRIX_ID,
	mockActiveSession1on1,
	mockE2EEContext,
	mockE2eeParams,
	mockMessageItemComponentProps,
	mockServerSettingsContext,
	mockUserData
} from './MessageItemComponent.mocks';

import { apiPutSessionData } from '../../api/apiPutSessionData';
vi.mock('../../api/apiPutSessionData', () => ({
	apiPutSessionData: vi.fn().mockResolvedValue(undefined)
}));
const reloadAliasSession = vi.fn();
vi.mock('../overlay/Overlay', () => ({
	OVERLAY_FUNCTIONS: { CLOSE: 'CLOSE' },
	Overlay: ({
		item,
		handleOverlay
	}: React.ComponentProps<typeof import('../overlay/Overlay').Overlay>) => (
		<div>
			{item.nestedComponent}
			{item.buttonSet?.map((button) => (
				<button
					key={button.label}
					type="button"
					disabled={button.disabled}
					onClick={() => handleOverlay(button.function)}
				>
					{button.label}
				</button>
			))}
		</div>
	)
}));

const preferenceApi = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
const ruleApi = vi.hoisted(() =>
	vi.fn(async () => ({
		sessionId: 73,
		rule: 'ALWAYS_ASK',
		someAccessWithoutAsking: false
	}))
);
vi.mock('../../api/apiCaseHandover', async (original) => ({
	...(await original<typeof import('../../api/apiCaseHandover')>()),
	apiGetCaseHandoverConsentRule: ruleApi,
	apiGetCaseHandoverConsentPreference: preferenceApi.get,
	apiSaveCaseHandoverConsentPreference: preferenceApi.put
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		i18n: { language: 'de' },
		t: (_key: string, fallback?: unknown) =>
			typeof fallback === 'string' ? fallback : _key
	})
}));

/* Pulled in transitively through the Erstantwort illustration; lottie-web
   touches a canvas 2D context at import time and jsdom has none. Same stub as
   SessionListItemComponent.test.tsx. */
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));

/**
 * The wiring test the Träger switch never had (VERDRAHTUNG §5.2 no. 1, inventory
 * finding L5). `isBausteinSilenced` and its unit test have existed since ADR-018
 * landed; what was missing is the single line that carries the tenant setting
 * from the provider into `ErstantwortMessage`, so the silencing never fired in
 * the product. This test renders the real call site rather than the resolver, so
 * a future refactor that drops the prop again goes red here.
 */

const EMAIL_BAUSTEIN_BODY =
	'Sie können freiwillig eine E-Mail-Adresse hinterlegen. Der Inhalt der Beratung steht nie in dieser E-Mail.';
const GREETING_BAUSTEIN_BODY = 'Schön, dass Sie sich gemeldet haben.';

const erstantwortEvent = `[SYSTEM_NOTIFICATION]${JSON.stringify({
	type: 'FIRST_RESPONSE',
	version: 1,
	bausteine: [
		{ id: 'greeting', body: GREETING_BAUSTEIN_BODY },
		{
			id: 'whoReadsAlong',
			headline: 'Wer liest meine Nachricht?',
			body: 'Nur die zuständige Stelle liest diese Anfrage.'
		},
		{
			id: 'emailNotification',
			body: EMAIL_BAUSTEIN_BODY,
			action: { kind: 'ADD_EMAIL', label: 'E-Mail-Adresse angeben' }
		}
	]
})}`;

const tenantWith = (featureAskerEmailEnabled?: boolean): TenantDataInterface =>
	({
		id: 1,
		name: 'Testträger',
		settings: {
			/* Only the key under test is set; the switch must be read as an
			   independent flag, not inferred from its neighbours. */
			...(featureAskerEmailEnabled === undefined
				? {}
				: { featureAskerEmailEnabled })
		}
	}) as unknown as TenantDataInterface;

const renderErstantwortMessage = (
	tenant: TenantDataInterface,
	{
		raw = erstantwortEvent,
		/* The first reply greets the advice seeker; a counsellor sees none of it
		   (C-W3), so the fixture reads as the advice seeker unless a test says
		   otherwise. */
		account = { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
		modality = 'AGENCY_COUNSELLING',
		session = {},
		agency,
		timelineMessages,
		ownEvent = false,
		previewMode
	} = {} as {
		raw?: string;
		account?: Record<string, unknown>;
		modality?: string;
		session?: Record<string, unknown>;
		agency?: Record<string, unknown>;
		timelineMessages?: MessageItem[];
		ownEvent?: boolean;
		previewMode?: 'read' | 'interactive';
	}
) =>
	render(
		<MemoryRouter>
			<TenantContext.Provider value={{ tenant, setTenant: () => {} }}>
				<ServerSettingsContext.Provider
					value={mockServerSettingsContext() as any}
				>
					<E2EEContext.Provider value={mockE2EEContext() as any}>
						<UserDataContext.Provider
							value={
								{
									userData: mockUserData({
										userId: MOCK_ASKER_MATRIX_ID,
										email: undefined,
										...account
									} as any),
									setUserData: () => {},
									reloadUserData: async () => null as any
								} as any
							}
						>
							<ActiveSessionContext.Provider
								value={
									{
										activeSession: {
											...mockActiveSession1on1(),
											...(agency ? { agency } : {}),
											item: {
												...mockActiveSession1on1().item,
												conversationType: modality,
												...session
											}
										},
										reloadActiveSession: reloadAliasSession,
										readActiveSession: () => {}
									} as any
								}
							>
								{timelineMessages ? (
									<MessageTimeline
										messages={timelineMessages}
										clientName="asker"
										isMyMessage={() => false}
										handleDecryptionErrors={() => {}}
										handleDecryptionSuccess={() => {}}
										e2eeParams={mockE2eeParams() as any}
									/>
								) : (
									<MessageItemComponent
										{...mockMessageItemComponentProps({
											message: raw,
											isMyMessage: ownEvent,
											/* Old enough that the stagger is skipped —
										   the whole sequence must be in the DOM
										   synchronously for a truthful assertion. */
											messageTime: '1',
											t: null
										})}
										handleDecryptionErrors={() => {}}
										handleDecryptionSuccess={() => {}}
										e2eeParams={mockE2eeParams() as any}
										previewMode={previewMode}
									/>
								)}
							</ActiveSessionContext.Provider>
						</UserDataContext.Provider>
					</E2EEContext.Provider>
				</ServerSettingsContext.Provider>
			</TenantContext.Provider>
		</MemoryRouter>
	);

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('C-W3: the first reply addresses only the advice seeker', () => {
	it('shows the counsellor nothing of the advice seeker welcome', () => {
		const { container } = renderErstantwortMessage(tenantWith(true), {
			account: { grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] }
		});
		expect(screen.queryByText(GREETING_BAUSTEIN_BODY)).toBeNull();
		expect(screen.queryByText('Wer liest meine Nachricht?')).toBeNull();
		expect(screen.queryByText(EMAIL_BAUSTEIN_BODY)).toBeNull();
		expect(container.querySelector('.messageItem--erstantwort')).toBeNull();
	});

	it('keeps the welcome for the advice seeker', () => {
		renderErstantwortMessage(tenantWith(true), {
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
		});
		expect(screen.getByText(GREETING_BAUSTEIN_BODY)).toBeTruthy();
		expect(screen.getByText('Wer liest meine Nachricht?')).toBeTruthy();
	});
});

describe('MessageItemComponent — Träger switch for the asker e-mail', () => {
	it('drops the e-mail Baustein when the Träger switched the invitation off', () => {
		renderErstantwortMessage(tenantWith(false));

		expect(screen.queryByText(EMAIL_BAUSTEIN_BODY)).toBeNull();
		expect(
			screen.queryByRole('button', { name: 'E-Mail-Adresse angeben' })
		).toBeNull();
		// The rest of the sequence is untouched — the switch silences one
		// Baustein, it does not suppress the Erstantwort.
		expect(screen.getByText(GREETING_BAUSTEIN_BODY)).toBeTruthy();
	});

	it('keeps the e-mail Baustein when the Träger switched the invitation on', () => {
		renderErstantwortMessage(tenantWith(true));

		expect(screen.getByText(EMAIL_BAUSTEIN_BODY)).toBeTruthy();
		expect(
			screen.getByRole('button', { name: /notificationChoice.email/ })
		).toBeTruthy();
	});

	/* The setting is opt-out (TenantSettings.BOOLEAN_FIELD_DEFAULTS): a tenant
	   that has never opened the card sends no key at all, and `undefined` must
	   keep today's behaviour. Reading it as "off" would silently take the
	   Baustein away from every existing Träger. */
	it('keeps the e-mail Baustein when the Träger never configured the switch', () => {
		renderErstantwortMessage(tenantWith(undefined));

		expect(screen.getByText(EMAIL_BAUSTEIN_BODY)).toBeTruthy();
	});

	/* Without a tenant nothing allows the advice seeker's e-mail collection
	   (useAccountEmailCollectionAllowed); the e-mail Baustein only stayed
	   here while this fixture read as a counsellor. The sequence itself
	   still renders. */
	it('still renders the first reply when no tenant is loaded at all', () => {
		renderErstantwortMessage(undefined as unknown as TenantDataInterface);

		expect(screen.getByText(GREETING_BAUSTEIN_BODY)).toBeTruthy();
	});
});

it('offers the regular channels after the frozen FAQ without an optional popup', () => {
	vi.stubGlobal('Notification', {
		permission: 'default',
		requestPermission: vi.fn()
	});
	renderErstantwortMessage(tenantWith(true));
	const faq = screen.getByText('Wer liest meine Nachricht?');
	const choice = screen.getByRole('button', {
		name: /notificationChoice.both/
	});
	expect(faq.closest('summary')).not.toBeNull();
	expect(
		faq.compareDocumentPosition(choice) & Node.DOCUMENT_POSITION_FOLLOWING
	).toBeTruthy();
	expect(screen.getByText(EMAIL_BAUSTEIN_BODY)).toBeTruthy();
	expect(
		screen.queryByRole('button', { name: 'E-Mail-Adresse angeben' })
	).toBeNull();
	expect(screen.queryByRole('dialog')).toBeNull();
	vi.unstubAllGlobals();
});

it('retains browser-only regular continuation with tenant email disabled', () => {
	vi.stubGlobal('Notification', {
		permission: 'default',
		requestPermission: vi.fn()
	});
	renderErstantwortMessage(tenantWith(false));
	expect(
		screen.getByRole('button', { name: /notificationChoice.browser / })
	).toBeTruthy();
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
	expect(
		screen.queryByRole('button', { name: /notificationChoice.both/ })
	).toBeNull();
	expect(screen.queryByText(EMAIL_BAUSTEIN_BODY)).toBeNull();
});
it('suppresses repeated setup through the persisted regular call site when email is already active', () => {
	renderErstantwortMessage(tenantWith(true), {
		account: {
			grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
			email: 'asker@example.org',
			emailNotifications: {
				emailNotificationsEnabled: true,
				settings: { newChatMessageNotificationEnabled: true }
			}
		}
	});
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
	expect(screen.getByText(EMAIL_BAUSTEIN_BODY)).toBeTruthy();
});
for (const testCase of [
	{ raw: erstantwortEvent.replace('"version":1', '"version":2') },
	{ modality: 'LIVE_CHAT' },
	{
		raw: `[SYSTEM_NOTIFICATION]${JSON.stringify({ type: 'FIRST_RESPONSE', version: 1, bausteine: [{ id: 'greeting', body: GREETING_BAUSTEIN_BODY }] })}`
	}
]) {
	it(`does not invent an async invitation for ${JSON.stringify(testCase)}`, () => {
		vi.stubGlobal('Notification', {
			permission: 'default',
			requestPermission: vi.fn()
		});
		renderErstantwortMessage(tenantWith(true), testCase);
		expect(
			screen.queryByRole('button', { name: /notificationChoice/ })
		).toBeNull();
	});
}

it.each([
	[
		'legacy team agency',
		{
			conversationType: undefined,
			teamSession: true,
			registrationType: 'REGISTERED'
		},
		true
	],
	[
		'legacy anonymous',
		{ conversationType: undefined, registrationType: 'ANONYMOUS' },
		false
	],
	['explicit self help', { conversationType: 'SELF_HELP' }, true],
	['explicit internal', { conversationType: 'INTERNAL_GROUP' }, false],
	['future unknown', { conversationType: 'FUTURE_MODE' }, false]
])(
	'uses the server channel context at the real message caller: %s',
	(_label, session, allowsEmail) => {
		renderErstantwortMessage(tenantWith(true), { session });
		expect(
			Boolean(
				screen.queryByRole('button', {
					name: /notificationChoice.email/
				})
			)
		).toBe(allowsEmail);
	}
);

describe('persisted NONE grant notification continuation', () => {
	const grant = (handover?: unknown) =>
		'[SYSTEM_NOTIFICATION]' +
		JSON.stringify({
			type: 'CASE_HANDOVER_GRANTED',
			description: 'The counsellor has taken over.',
			...(handover ? { handover } : {})
		});
	it('shows completed takeover details and adds notification setup only after a manual dialog action', () => {
		const result = renderErstantwortMessage(tenantWith(true), {
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
			raw: grant({
				requestId: 42,
				clientConsent: 'NONE',
				accessType: 'TAKEOVER'
			})
		});
		expect(screen.getByText('The counsellor has taken over.')).toBeTruthy();
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(
			result.container.querySelector('.notificationChoiceHost')
		).toBeNull();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		expect(
			within(screen.getByRole('dialog')).queryByRole('switch')
		).toBeNull();
		fireEvent.click(
			within(screen.getByRole('dialog')).getByRole('button', {
				name: 'caseHandover.consent.info.notificationsAction'
			})
		);
		const setup = result.container.querySelector('.notificationChoiceHost');
		expect(setup).toBeTruthy();
		expect(setup?.closest('.messageItem__message')).toBeNull();
	});
	it.each([
		undefined,
		{ requestId: 42, clientConsent: 'UNKNOWN', accessType: 'TAKEOVER' }
	])(
		'preserves legacy or malformed grant descriptions without reconstructing current policy',
		(metadata) => {
			renderErstantwortMessage(tenantWith(true), {
				account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
				raw: grant(metadata)
			});
			expect(
				screen.getByText('The counsellor has taken over.')
			).toBeTruthy();
			expect(
				screen.queryByRole('button', {
					name: 'caseHandover.consent.info.more'
				})
			).toBeNull();
		}
	);
});

describe('standing preference stays inside the persisted access-grant message', () => {
	it.each(['NONE', 'OPT_IN', 'OPT_OUT'])(
		'loads the scoped preference from the existing %s grant explanation',
		async (clientConsent) => {
			preferenceApi.get.mockReset().mockResolvedValue({
				sessionId: 73,
				alwaysAskBeforeAdditionalAccess: false
			});
			const result = renderErstantwortMessage(tenantWith(true), {
				account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
				session: { id: 73, status: 2 },
				raw:
					'[SYSTEM_NOTIFICATION]' +
					JSON.stringify({
						type: 'CASE_HANDOVER_GRANTED',
						description: 'Access has been granted.',
						handover: {
							requestId: 42,
							clientConsent,
							accessType: 'TAKEOVER'
						}
					})
			});
			const action = screen.getByRole('button', {
				name: 'caseHandover.consent.info.more'
			});
			expect(
				action.closest('.messageItem__message--systemNotification')
			).toBeTruthy();
			expect(
				screen.queryByRole('button', {
					name: 'caseHandover.consent.info.title'
				})
			).toBeNull();
			expect(preferenceApi.get).not.toHaveBeenCalled();
			fireEvent.click(action);
			expect(
				(await screen.findByRole('switch')).matches(':checked')
			).toBe(false);
			expect(preferenceApi.get).toHaveBeenCalledWith(73);
			expect(
				result.container.querySelectorAll(
					'.messageItem__message--systemNotification'
				)
			).toHaveLength(1);
		}
	);
	it('does not fabricate an access-setting event from the pre-acceptance FIRST_RESPONSE greeting', () => {
		renderErstantwortMessage(tenantWith(true), {
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
			session: { id: 73, status: 1 }
		});
		expect(
			screen.queryByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		).toBeNull();
		expect(
			screen.queryByRole('button', {
				name: 'caseHandover.consent.info.title'
			})
		).toBeNull();
	});
});

describe('initial acceptance is its own persisted chat event', () => {
	const acceptance = (
		metadata: unknown = {
			sessionId: 73,
			acceptedAt: '2026-10-09T10:20:00Z'
		}
	) =>
		'[SYSTEM_NOTIFICATION]' +
		JSON.stringify({
			type: 'INQUIRY_ACCEPTED',
			username: 'public-counsellor',
			description: 'Your enquiry was accepted.',
			acceptance: metadata
		});
	it.each([undefined, '', '   '])(
		'states the acceptance once, in the headline, whatever the description: %j',
		(description) => {
			renderErstantwortMessage(tenantWith(true), {
				raw:
					'[SYSTEM_NOTIFICATION]' +
					JSON.stringify({
						type: 'INQUIRY_ACCEPTED',
						username: 'public-counsellor',
						description,
						acceptance: {
							sessionId: 73,
							acceptedAt: '2026-10-09T10:20:00Z'
						}
					}),
				session: { id: 73, status: 2 },
				agency: { name: 'Known counselling agency' },
				account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
			});
			expect(
				screen.getByText('caseHandover.accepted.title')
			).toBeTruthy();
			expect(
				screen.queryByText('notifications.events.inquiryAccepted.text')
			).toBeNull();
			expect(screen.queryByText('caseHandover.accepted.copy')).toBeNull();
		}
	);
	it('shows who can read the counselling inside the accepted message', async () => {
		preferenceApi.get.mockReset().mockResolvedValue({
			sessionId: 73,
			alwaysAskBeforeAdditionalAccess: true
		});
		const result = renderErstantwortMessage(tenantWith(true), {
			raw: acceptance(),
			session: { id: 73, status: 2 },
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
		});
		const direct = await screen.findByRole('switch');
		expect(direct.matches(':checked')).toBe(false);
		expect(
			direct.closest('.messageItem__message--systemNotification')
		).toBeTruthy();
		expect(
			screen.getByText('caseHandover.acceptedAccess.alwaysAsk')
		).toBeTruthy();
		expect(preferenceApi.get).toHaveBeenCalledWith(73);
		expect(
			result.container.querySelectorAll(
				'.messageItem__message--systemNotification'
			)
		).toHaveLength(1);
	});
	it('shows the translated acceptance text, never the description frozen in the server language', () => {
		renderErstantwortMessage(tenantWith(true), {
			raw:
				'[SYSTEM_NOTIFICATION]' +
				JSON.stringify({
					type: 'INQUIRY_ACCEPTED',
					description: 'Die Anfrage wurde angenommen.',
					acceptance: {
						sessionId: 73,
						acceptedAt: '2026-10-09T10:20:00Z'
					}
				}),
			session: { id: 73, status: 2 },
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
		});
		expect(screen.getByText('caseHandover.accepted.title')).toBeTruthy();
		expect(screen.queryByText('Die Anfrage wurde angenommen.')).toBeNull();
	});
	it('explains advice, cover and access behind "learn more"', async () => {
		preferenceApi.get.mockReset().mockResolvedValue({
			sessionId: 73,
			alwaysAskBeforeAdditionalAccess: true
		});
		renderErstantwortMessage(tenantWith(true), {
			raw: acceptance(),
			session: { id: 73, status: 2 },
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
		});
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		const dialog = screen.getByRole('dialog');
		expect(
			dialog.querySelectorAll(
				'.caseHandoverConsentInfo__sections section'
			)
		).toHaveLength(2);
	});
	it.each([
		undefined,
		{},
		{ sessionId: 99, acceptedAt: '2026-10-09T10:20:00Z' },
		{ sessionId: 73, acceptedAt: 'bad-date' }
	])(
		'does not expose settings for an unbound or malformed event: %j',
		(metadata) => {
			const raw =
				'[SYSTEM_NOTIFICATION]' +
				JSON.stringify({
					type: 'INQUIRY_ACCEPTED',
					description: 'Your enquiry was accepted.',
					...(metadata === undefined ? {} : { acceptance: metadata })
				});
			renderErstantwortMessage(tenantWith(true), {
				raw,
				session: { id: 73, status: 2 },
				account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
			});
			expect(
				screen.queryByRole('button', {
					name: 'caseHandover.consent.info.more'
				})
			).toBeNull();
		}
	);
	it.each(['LIVE_CHAT', 'INTERNAL_GROUP', 'SELF_HELP'])(
		'does not expose agency preference in %s',
		(modality) => {
			renderErstantwortMessage(tenantWith(true), {
				raw: acceptance(),
				modality,
				session: { id: 73, status: 2 },
				account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
			});
			expect(
				screen.queryByRole('button', {
					name: 'caseHandover.consent.info.more'
				})
			).toBeNull();
		}
	);
	it('does not expose asker preference to counsellors', () => {
		renderErstantwortMessage(tenantWith(true), {
			raw: acceptance(),
			session: { id: 73, status: 2 },
			account: { grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] }
		});
		expect(
			screen.queryByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		).toBeNull();
	});
});

it('keeps initial acceptance in the real chronological message rail on remount, with one notice and no invented first-response action', async () => {
	const diagnostics = vi.spyOn(console, 'error');
	try {
		const message = (id: string, time: number, body: string) =>
			({
				...mockMessageItemComponentProps({
					message: body,
					messageTime: String(time),
					t: null
				}),
				_id: id
			}) as MessageItem;
		const timelineMessages = [
			message('enquiry', 1, 'Original enquiry'),
			message(
				'acceptance',
				2,
				'[SYSTEM_NOTIFICATION]' +
					JSON.stringify({
						type: 'INQUIRY_ACCEPTED',
						acceptance: {
							sessionId: 73,
							acceptedAt: '2026-10-09T10:20:00Z'
						},
						description: 'Accepted in the timeline'
					})
			),
			message('answer', 3, 'The later answer')
		];
		const setup = () =>
			renderErstantwortMessage(tenantWith(true), {
				timelineMessages,
				session: { id: 73, status: 2 },
				account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] }
			});
		let result = setup();
		const check = async () => {
			await screen.findByRole('button', {
				name: 'caseHandover.consent.info.more'
			});
			const rows = [...result.container.querySelectorAll('.messageItem')];
			expect(rows.map((row) => row.textContent)).toEqual([
				expect.stringContaining('Original enquiry'),
				expect.stringContaining('caseHandover.accepted.title'),
				expect.stringContaining('The later answer')
			]);
			expect(
				screen.getAllByRole('button', {
					name: 'caseHandover.consent.info.more'
				})
			).toHaveLength(1);
			expect(
				result.container.querySelectorAll(
					'.messageItem__message--systemNotification'
				)
			).toHaveLength(1);
		};
		await check();
		result.unmount();
		result = setup();
		await check();
		expect(
			result.container.querySelector('[topicicon], [topic], [variant]')
		).toBeNull();
		expect(
			diagnostics.mock.calls.some((args) =>
				args.map(String).join(' ').includes('topicIcon')
			)
		).toBe(false);
	} finally {
		diagnostics.mockRestore();
	}
});

it.each([
	['CO_ACCESS', 'caseHandover.consent.info.noticeTitle'],
	['TAKEOVER', 'caseHandover.systemMessage.tookOverTitle']
])(
	'names the immutable %s grant correctly in its recorded access topic',
	(accessType, expectedTitle) => {
		const result = renderErstantwortMessage(tenantWith(true), {
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
			session: { id: 73, status: 2 },
			raw:
				'[SYSTEM_NOTIFICATION]' +
				JSON.stringify({
					type: 'CASE_HANDOVER_GRANTED',
					description: 'The recorded access was granted.',
					handover: {
						requestId: 42,
						clientConsent: 'NONE',
						accessType
					}
				})
		});
		const message = within(result.container);
		expect(message.getByText(expectedTitle)).toBeTruthy();
		expect(
			message.getByText('The recorded access was granted.')
		).toBeTruthy();
		if (accessType === 'CO_ACCESS')
			expect(
				message.queryByText('caseHandover.systemMessage.tookOverTitle')
			).toBeNull();
	}
);

describe('a takeover notice is a system message for its sender too (#1188)', () => {
	const takeover =
		'[SYSTEM_NOTIFICATION]' +
		JSON.stringify({
			type: 'CASE_HANDOVER_GRANTED',
			description:
				'Wegen eines Ausfalls hat Maggie deinen Fall übernommen.',
			handover: {
				requestId: 7,
				clientConsent: 'NONE',
				accessType: 'TAKEOVER'
			}
		});

	it('keeps the system header and the incoming side for the counsellor who posted it', () => {
		const { container } = renderErstantwortMessage(tenantWith(true), {
			account: { grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] },
			raw: takeover,
			ownEvent: true
		});

		expect(
			screen.getByText('caseHandover.systemMessage.tookOverTitle')
		).toBeTruthy();
		expect(container.querySelector('.messageItem--right')).toBeNull();
		expect(
			container.querySelector('.messageItem__message--myMessage')
		).toBeNull();
	});

	it('still puts an ordinary own message on the right', () => {
		const { container } = renderErstantwortMessage(tenantWith(true), {
			account: { grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] },
			raw: 'Hallo Lisa, hier ist Maggie.',
			ownEvent: true
		});

		expect(container.querySelector('.messageItem--right')).toBeTruthy();
	});
});

describe('stored notice text frozen in the session language (#1844)', () => {
	const notice = (payload: Record<string, unknown>) =>
		'[SYSTEM_NOTIFICATION]' + JSON.stringify(payload);
	const accepted = notice({
		type: 'INQUIRY_ACCEPTED',
		description:
			'Die Anfrage wurde angenommen. Sie können das Gespräch beginnen.',
		acceptance: { sessionId: 73, acceptedAt: '2026-10-09T10:20:00Z' }
	});
	const takeover = notice({
		type: 'CASE_HANDOVER_GRANTED',
		username: 'Maggie',
		description: 'Während der Abwesenheit übernimmt Maggie deine Beratung.',
		handover: {
			requestId: 7,
			clientConsent: 'NONE',
			accessType: 'TAKEOVER'
		}
	});

	it('words the acceptance in the counsellor language too', () => {
		renderErstantwortMessage(tenantWith(true), {
			raw: accepted,
			session: { id: 73, status: 2 },
			account: { grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] }
		});
		expect(
			screen.getByText('notifications.events.inquiryAccepted.text')
		).toBeTruthy();
		expect(screen.queryByText(/Die Anfrage wurde angenommen/)).toBeNull();
	});

	/* The takeover description is the client-safe text the admin configured for
	   the reason (UserService resolves it in the session language, built-in
	   default otherwise). It is what the advice seeker is meant to read, so it
	   wins over the generic client wording. */
	it.each([AUTHORITIES.ASKER_DEFAULT, AUTHORITIES.CONSULTANT_DEFAULT])(
		'shows the admin-configured takeover text for %s',
		(authority) => {
			renderErstantwortMessage(tenantWith(true), {
				raw: takeover,
				session: { id: 73, status: 2 },
				account: { grantedAuthorities: [authority] }
			});
			expect(
				screen.getByText(
					'Während der Abwesenheit übernimmt Maggie deine Beratung.'
				)
			).toBeTruthy();
			expect(
				screen.queryByText('caseHandover.systemMessage.tookOverBody')
			).toBeNull();
		}
	);

	it.each([AUTHORITIES.ASKER_DEFAULT, AUTHORITIES.CONSULTANT_DEFAULT])(
		'words a takeover without stored text in the viewer language for %s',
		(authority) => {
			renderErstantwortMessage(tenantWith(true), {
				raw: notice({
					type: 'CASE_HANDOVER_GRANTED',
					username: 'Maggie',
					handover: {
						requestId: 7,
						clientConsent: 'NONE',
						accessType: 'TAKEOVER'
					}
				}),
				session: { id: 73, status: 2 },
				account: { grantedAuthorities: [authority] }
			});
			expect(
				screen.getByText('caseHandover.systemMessage.tookOverBody')
			).toBeTruthy();
		}
	);

	it('keeps the stored co-access text, which names the granted duration', () => {
		renderErstantwortMessage(tenantWith(true), {
			raw: notice({
				type: 'CASE_HANDOVER_GRANTED',
				username: 'Maggie',
				description: 'Maggie can read this session for 4 hours.',
				handover: {
					requestId: 7,
					clientConsent: 'OPT_IN',
					accessType: 'CO_ACCESS'
				}
			}),
			session: { id: 73, status: 2 },
			account: { grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] }
		});
		expect(
			screen.getByText('Maggie can read this session for 4 hours.')
		).toBeTruthy();
	});
});

/* #420: the Activity Timeline preview renders these rows read-only. Their text
   must stay in the accessibility tree (no `inert` around it); only the write
   controls go. */
describe('read-only preview keeps the cards readable, without their controls', () => {
	const expectReadable = (text: string) => {
		const node = screen.getByText(text);
		expect(node.closest('[inert]')).toBeNull();
		expect(node.closest('[aria-hidden="true"]')).toBeNull();
	};

	it('embedded in the Activity Timeline (#1824): text without actions or notification setup, even when writable', () => {
		const result = renderErstantwortMessage(tenantWith(true), {
			previewMode: 'interactive'
		});
		expectReadable(GREETING_BAUSTEIN_BODY);
		expect(
			screen.queryByRole('button', { name: 'E-Mail-Adresse angeben' })
		).toBeNull();
		expect(
			result.container.querySelector('.notificationChoiceHost')
		).toBeNull();
	});

	it('shows the Erstantwort text, but no action or notification-setup buttons', () => {
		const result = renderErstantwortMessage(tenantWith(true), {
			previewMode: 'read'
		});
		expectReadable(GREETING_BAUSTEIN_BODY);
		expectReadable(EMAIL_BAUSTEIN_BODY);
		expectReadable('Wer liest meine Nachricht?');
		expect(
			screen.queryByRole('button', { name: 'E-Mail-Adresse angeben' })
		).toBeNull();
		expect(
			result.container.querySelector('.notificationChoiceHost')
		).toBeNull();
		expect(result.container.querySelector('[inert]')).toBeNull();
	});

	it('shows the case-handover notice text, but no settings button', () => {
		const result = renderErstantwortMessage(tenantWith(true), {
			previewMode: 'read',
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
			session: { id: 73, status: 2 },
			raw:
				'[SYSTEM_NOTIFICATION]' +
				JSON.stringify({
					type: 'CASE_HANDOVER_GRANTED',
					description: 'Access has been granted.',
					handover: {
						requestId: 42,
						clientConsent: 'OPT_IN',
						accessType: 'TAKEOVER'
					}
				})
		});
		expectReadable('Access has been granted.');
		expect(
			screen.queryByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		).toBeNull();
		expect(result.container.querySelector('[inert]')).toBeNull();
	});

	it('shows who can read the counselling, but no settings controls', async () => {
		const result = renderErstantwortMessage(tenantWith(true), {
			previewMode: 'read',
			account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
			session: { id: 73, status: 2 },
			raw:
				'[SYSTEM_NOTIFICATION]' +
				JSON.stringify({
					type: 'INQUIRY_ACCEPTED',
					username: 'public-counsellor',
					description: 'Your enquiry was accepted.',
					acceptance: {
						sessionId: 73,
						acceptedAt: '2026-10-09T10:20:00Z'
					}
				})
		});
		await screen.findByText('caseHandover.acceptedAccess.alwaysAsk');
		expectReadable('caseHandover.acceptedAccess.alwaysAsk');
		expect(screen.queryByRole('switch')).toBeNull();
		expect(
			screen.queryByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		).toBeNull();
		expect(result.container.querySelector('[inert]')).toBeNull();
	});
});

it('carries the concrete session into display-name actions and refreshes it after saving', async () => {
	reloadAliasSession.mockClear();
	renderErstantwortMessage(tenantWith(true), {
		raw:
			'[SYSTEM_NOTIFICATION]' +
			JSON.stringify({
				type: 'FIRST_RESPONSE',
				version: 1,
				bausteine: [
					{
						id: 'displayName',
						body: 'Choose a name',
						action: {
							kind: 'SET_DISPLAY_NAME',
							label: 'Edit alias'
						}
					}
				]
			}),
		account: { grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
		session: { id: 51 }
	});
	fireEvent.click(screen.getByRole('button', { name: 'Edit alias' }));
	fireEvent.change(
		screen.getByRole('textbox', { name: 'profile.data.displayName' }),
		{
			target: { value: 'Alias for this session' }
		}
	);
	fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));
	await waitFor(() =>
		expect(apiPutSessionData).toHaveBeenCalledWith(51, {
			displayName: 'Alias for this session'
		})
	);
	await waitFor(() => expect(reloadAliasSession).toHaveBeenCalledOnce());
});
