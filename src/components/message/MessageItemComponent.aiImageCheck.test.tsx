// @vitest-environment oriso-jsdom
/**
 * #2976: the message row decides whether the AI image check applies to its
 * room (Träger × chat type, through the conversation feature resolver) and
 * shows the safety mark from the attachment's real outcome.
 */
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { ActiveSessionContext } from '../../globalState';
import { MessageItemComponent } from './MessageItemComponent';
import { MessageContextShell } from './messageStoryShell';
import {
	MOCK_ASKER_MATRIX_ID,
	mockActiveSession1on1,
	mockMessageItemComponentProps
} from './MessageItemComponent.mocks';
import { canonicalAgencySettings } from '../../test/fixtures/conversationPolicyFixtures';
import type { AgencySettingsInterface } from '../../globalState/interfaces';
import type {
	AgencyConversationPolicy,
	ConversationFeatureSettings
} from '../../globalState/interfaces/ConversationFeatureSettings';

const attachmentProps = vi.hoisted(() => ({
	last: null as null | {
		aiImageCheckActive?: boolean;
		aiImageCheckUnresolved?: 'loading' | 'unavailable';
		onRetryAiImageCheckPolicy?: () => void;
		aiImageCheckConsent?: 'given' | 'missing' | 'loading';
		onRecheckAiImageCheckConsent?: () => void;
		onAiImageCheckChange?: (state: 'checking' | 'approved' | null) => void;
	}
}));

vi.mock('./MessageAttachment', () => ({
	MessageAttachment: (props: typeof attachmentProps.last) => {
		attachmentProps.last = props;
		return <div data-testid="attachment" />;
	}
}));
const deployment = vi.hoisted(() => ({
	aiUrl: '',
	tenantSettings: {} as Record<string, unknown>
}));
const isCoveredBySenderAiConsent = vi.hoisted(() => vi.fn());
vi.mock('../../services/mediaAiSenderConsent', async (original) => ({
	...(await original<typeof import('../../services/mediaAiSenderConsent')>()),
	isCoveredBySenderAiConsent
}));
vi.mock('../../resources/scripts/runtimeConfig', async (original) => ({
	...(await original<
		typeof import('../../resources/scripts/runtimeConfig')
	>()),
	getMediaScannerAiUrl: () => deployment.aiUrl
}));
vi.mock('../../globalState', async (original) => {
	const react = await import('react');
	return {
		...(await original<typeof import('../../globalState')>()),
		NotificationsContext: react.createContext({
			addNotification: () => {}
		}),
		useTenant: () => ({ settings: deployment.tenantSettings })
	};
});
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const AI_OFF: ConversationFeatureSettings = {
	featureMediaAiScanEnabled: false,
	featureMediaAiScanAnonymousChatsEnabled: false,
	featureMediaAiScanOneOnOneChatsEnabled: false,
	featureMediaAiScanGroupChatsEnabled: false,
	featureMediaAiScanSupervisionChatsEnabled: false,
	featureMediaAiScanTeamDiscussionsEnabled: false
};

const WithPolicy = ({
	children,
	settings,
	policy
}: {
	children: React.ReactNode;
	settings: AgencySettingsInterface;
	policy?: Partial<AgencyConversationPolicy>;
}) => {
	const context = React.useContext(ActiveSessionContext);
	return (
		<ActiveSessionContext.Provider
			value={{
				...context,
				agencyFeaturePolicy: {
					agencyId: 101,
					state: 'ready',
					settings,
					...policy
				}
			}}
		>
			{children}
		</ActiveSessionContext.Provider>
	);
};

const renderRow = (
	features: ConversationFeatureSettings,
	{
		conversationType = 'AGENCY_COUNSELLING',
		isGroup = false,
		sideRoom,
		policy,
		encrypted = false,
		row = {}
	}: {
		row?: Partial<React.ComponentProps<typeof MessageItemComponent>>;
		encrypted?: boolean;
		policy?: Partial<AgencyConversationPolicy>;
		conversationType?: string;
		isGroup?: boolean;
		sideRoom?: 'supervision' | 'team';
	} = {}
) => {
	const session = mockActiveSession1on1();
	return render(
		<MessageContextShell
			activeSession={{
				...session,
				isGroup,
				item: { ...session.item, conversationType } as never
			}}
		>
			<WithPolicy
				settings={canonicalAgencySettings({ ...AI_OFF, ...features })}
				policy={policy}
			>
				<MessageItemComponent
					{...mockMessageItemComponentProps({
						userId: MOCK_ASKER_MATRIX_ID,
						rid: '!room:example.org',
						messageTime: '1767000000000',
						isMyMessage: true,
						attachments: [
							{
								title: 'photo.png',
								downloadUrl: '',
								type: 'image',
								mediaType: 'image/png',
								...(encrypted && {
									encryptedFile: {
										url: 'mxc://hs/media-1'
									} as never
								})
							}
						],
						file: { name: 'photo.png', type: 'image/png' }
					})}
					_id="$photo"
					{...row}
					sideRoom={sideRoom}
				/>
			</WithPolicy>
		</MessageContextShell>
	);
};

describe('MessageItemComponent with the AI image check (#2976)', () => {
	beforeEach(() => {
		attachmentProps.last = null;
		deployment.aiUrl = '';
		deployment.tenantSettings = {};
		isCoveredBySenderAiConsent.mockReset();
		isCoveredBySenderAiConsent.mockResolvedValue(true);
	});
	afterEach(cleanup);

	describe('the sender’s consent decides (product decision, 30 Dec 2026)', () => {
		const checkOn = {
			featureMediaAiScanOneOnOneChatsEnabled: true
		};

		it('asks for the picture’s own sender, room and time', async () => {
			renderRow(checkOn, { encrypted: true });
			expect(attachmentProps.last?.aiImageCheckConsent).toBe('loading');
			await act(async () => {});

			expect(isCoveredBySenderAiConsent).toHaveBeenCalledTimes(1);
			expect(isCoveredBySenderAiConsent).toHaveBeenCalledWith(
				{
					roomId: '!room:example.org',
					senderId: MOCK_ASKER_MATRIX_ID,
					sentAt: 1767000000000,
					eventId: '$photo',
					contentUri: 'mxc://hs/media-1',
					forwardOriginEventId: undefined
				},
				{ fresh: false }
			);
			expect(attachmentProps.last?.aiImageCheckConsent).toBe('given');
		});

		it.each(['$original', null])(
			'names the first message of a forwarded picture (%s)',
			async (forwardOriginEventId) => {
				renderRow(checkOn, {
					encrypted: true,
					row: { forwardOriginEventId }
				});
				await act(async () => {});

				expect(isCoveredBySenderAiConsent).toHaveBeenCalledWith(
					expect.objectContaining({ forwardOriginEventId }),
					{ fresh: false }
				);
			}
		);

		it('waits for the real id of a picture that is still being sent', async () => {
			renderRow(checkOn, {
				encrypted: true,
				row: { _id: '~!room:example.org:m1' }
			});
			await act(async () => {});

			expect(isCoveredBySenderAiConsent).not.toHaveBeenCalled();
			expect(attachmentProps.last?.aiImageCheckConsent).toBe('loading');
		});

		it('does not wait for the id of a picture that was never sent', async () => {
			renderRow(checkOn, {
				encrypted: true,
				row: { _id: '~!room:example.org:m1', sendFailed: true }
			});
			await act(async () => {});

			expect(attachmentProps.last?.aiImageCheckConsent).toBe('missing');
		});

		it('tells the attachment when there is none', async () => {
			isCoveredBySenderAiConsent.mockResolvedValue(false);
			renderRow(checkOn, { encrypted: true });
			await act(async () => {});

			expect(attachmentProps.last?.aiImageCheckConsent).toBe('missing');
		});

		it('looks it up again when the picture is to be checked again', async () => {
			renderRow(checkOn, { encrypted: true });
			await act(async () => {});
			isCoveredBySenderAiConsent.mockResolvedValue(false);

			act(() => attachmentProps.last?.onRecheckAiImageCheckConsent?.());
			expect(attachmentProps.last?.aiImageCheckConsent).toBe('loading');
			await act(async () => {});
			expect(attachmentProps.last?.aiImageCheckConsent).toBe('missing');
			// Not the shared answer from a moment ago.
			expect(isCoveredBySenderAiConsent).toHaveBeenLastCalledWith(
				expect.anything(),
				{ fresh: true }
			);
		});

		it('asks nobody while the check is off or no picture could be sent', async () => {
			renderRow({}, { encrypted: true });
			renderRow(checkOn, { encrypted: false });
			await act(async () => {});

			expect(isCoveredBySenderAiConsent).not.toHaveBeenCalled();
			expect(attachmentProps.last?.aiImageCheckConsent).toBe('missing');
		});
	});

	it('leaves the check off when the Träger did not switch it on', () => {
		renderRow({});

		expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
		expect(document.querySelector('.messageItem__aiImageCheck')).toBeNull();
	});

	it.each([
		['LIVE_CHAT', false, 'featureMediaAiScanAnonymousChatsEnabled'],
		['AGENCY_COUNSELLING', false, 'featureMediaAiScanOneOnOneChatsEnabled'],
		['SELF_HELP', true, 'featureMediaAiScanGroupChatsEnabled']
	] as const)(
		'turns it on in a %s room by its own chat-type switch',
		(conversationType, isGroup, key) => {
			renderRow({ [key]: true }, { conversationType, isGroup });
			expect(attachmentProps.last?.aiImageCheckActive).toBe(true);
		}
	);

	it('stays off while the agency only answers the old default: nobody is asked for consent', () => {
		renderRow({
			featureMediaAiScanEnabled: true,
			featureMediaAiScanOneOnOneChatsEnabled: true
		});
		expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
		expect(attachmentProps.last?.aiImageCheckUnresolved).toBeUndefined();
	});

	it('does not borrow another chat type’s switch', () => {
		renderRow(
			{
				featureMediaAiScanGroupChatsEnabled: true
			},
			{ conversationType: 'AGENCY_COUNSELLING' }
		);

		expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
	});

	it.each([
		['supervision', 'featureMediaAiScanSupervisionChatsEnabled'],
		['team', 'featureMediaAiScanTeamDiscussionsEnabled']
	] as const)('reads the %s side room by its own switch', (sideRoom, key) => {
		renderRow({ [key]: true }, { sideRoom });
		expect(attachmentProps.last?.aiImageCheckActive).toBe(true);
		cleanup();
		renderRow(
			{
				featureMediaAiScanOneOnOneChatsEnabled: true
			},
			{ sideRoom }
		);
		expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
	});

	it('puts the safety mark next to the delivery ticks from the real outcome', async () => {
		renderRow(
			{
				featureMediaAiScanOneOnOneChatsEnabled: true
			},
			{ encrypted: true }
		);
		await act(async () => {});
		expect(document.querySelector('.messageItem__aiImageCheck')).toBeNull();

		act(() => attachmentProps.last?.onAiImageCheckChange?.('checking'));
		expect(
			document.querySelector('.messageItem__aiImageCheck--checking')
		).not.toBeNull();

		act(() => attachmentProps.last?.onAiImageCheckChange?.('approved'));
		expect(screen.getByTitle('message.aiImageCheck.approved')).toBeTruthy();

		act(() => attachmentProps.last?.onAiImageCheckChange?.(null));
		expect(document.querySelector('.messageItem__aiImageCheck')).toBeNull();
	});

	describe('while the agency policy is not there yet', () => {
		it.each(['loading', 'unavailable'] as const)(
			'reports the switch as open (%s), not as off, where the check exists',
			(state) => {
				deployment.aiUrl = 'https://hs.test/_media_ai';
				const retry = vi.fn();
				renderRow({}, { policy: { state, settings: null, retry } });

				expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
				expect(attachmentProps.last?.aiImageCheckUnresolved).toBe(
					state
				);
				expect(attachmentProps.last?.onRetryAiImageCheckPolicy).toBe(
					retry
				);
			}
		);

		it('waits for the policy of this conversation when another one is still set', () => {
			deployment.aiUrl = 'https://hs.test/_media_ai';
			renderRow({}, { policy: { agencyId: 999 } });

			expect(attachmentProps.last?.aiImageCheckUnresolved).toBe(
				'loading'
			);
		});

		it('also waits when the Träger switched the check on but no AI path is set', () => {
			deployment.tenantSettings = {
				featureMediaAiScanOneOnOneChatsEnabled: true
			};
			renderRow({}, { policy: { state: 'unavailable', settings: null } });

			expect(attachmentProps.last?.aiImageCheckUnresolved).toBe(
				'unavailable'
			);
		});

		it.each(['loading', 'unavailable'] as const)(
			'keeps today’s path (%s) where the check is neither deployed nor switched on',
			(state) => {
				renderRow({}, { policy: { state, settings: null } });

				expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
				expect(
					attachmentProps.last?.aiImageCheckUnresolved
				).toBeUndefined();
			}
		);
	});
});
