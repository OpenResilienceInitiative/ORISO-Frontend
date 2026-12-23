// @vitest-environment oriso-jsdom
/**
 * #2976: the message row decides whether the AI image check applies to its
 * room (Träger × chat type, through the conversation feature resolver) and
 * shows the safety mark from the attachment's real outcome.
 */
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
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
import type { ConversationFeatureSettings } from '../../globalState/interfaces/ConversationFeatureSettings';

const attachmentProps = vi.hoisted(() => ({
	last: null as null | {
		aiImageCheckActive?: boolean;
		onAiImageCheckChange?: (state: 'checking' | 'approved' | null) => void;
	}
}));

vi.mock('./MessageAttachment', () => ({
	MessageAttachment: (props: typeof attachmentProps.last) => {
		attachmentProps.last = props;
		return <div data-testid="attachment" />;
	}
}));
vi.mock('../../globalState', async (original) => {
	const react = await import('react');
	return {
		...(await original<typeof import('../../globalState')>()),
		NotificationsContext: react.createContext({
			addNotification: () => {}
		}),
		useTenant: () => ({ settings: {} })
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
	settings
}: {
	children: React.ReactNode;
	settings: AgencySettingsInterface;
}) => {
	const context = React.useContext(ActiveSessionContext);
	return (
		<ActiveSessionContext.Provider
			value={{
				...context,
				agencyFeaturePolicy: { agencyId: 101, state: 'ready', settings }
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
		sideRoom
	}: {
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
			>
				<MessageItemComponent
					{...mockMessageItemComponentProps({
						userId: MOCK_ASKER_MATRIX_ID,
						isMyMessage: true,
						attachments: [
							{
								title: 'photo.png',
								downloadUrl: '',
								type: 'image',
								mediaType: 'image/png'
							}
						],
						file: { name: 'photo.png', type: 'image/png' }
					})}
					sideRoom={sideRoom}
				/>
			</WithPolicy>
		</MessageContextShell>
	);
};

describe('MessageItemComponent with the AI image check (#2976)', () => {
	beforeEach(() => {
		attachmentProps.last = null;
	});
	afterEach(cleanup);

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
			renderRow(
				{ featureMediaAiScanEnabled: true, [key]: true },
				{ conversationType, isGroup }
			);
			expect(attachmentProps.last?.aiImageCheckActive).toBe(true);
		}
	);

	it('does not borrow another chat type’s switch', () => {
		renderRow(
			{
				featureMediaAiScanEnabled: true,
				featureMediaAiScanGroupChatsEnabled: true
			},
			{ conversationType: 'AGENCY_COUNSELLING' }
		);

		expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
	});

	it.each([
		['supervision', 'featureMediaAiScanSupervisionChatsEnabled'],
		['team', 'featureMediaAiScanTeamDiscussionsEnabled']
	] as const)(
		'reads the %s side room by its own switch',
		(sideRoom, key) => {
			renderRow(
				{ featureMediaAiScanEnabled: true, [key]: true },
				{ sideRoom }
			);
			expect(attachmentProps.last?.aiImageCheckActive).toBe(true);
			cleanup();
			renderRow(
				{
					featureMediaAiScanEnabled: true,
					featureMediaAiScanOneOnOneChatsEnabled: true
				},
				{ sideRoom }
			);
			expect(attachmentProps.last?.aiImageCheckActive).toBe(false);
		}
	);

	it('puts the safety mark next to the delivery ticks from the real outcome', () => {
		renderRow({
			featureMediaAiScanEnabled: true,
			featureMediaAiScanOneOnOneChatsEnabled: true
		});
		expect(document.querySelector('.messageItem__aiImageCheck')).toBeNull();

		act(() => attachmentProps.last?.onAiImageCheckChange?.('checking'));
		expect(
			document.querySelector('.messageItem__aiImageCheck--checking')
		).not.toBeNull();

		act(() => attachmentProps.last?.onAiImageCheckChange?.('approved'));
		expect(
			screen.getByTitle('message.aiImageCheck.approved')
		).toBeTruthy();

		act(() => attachmentProps.last?.onAiImageCheckChange?.(null));
		expect(document.querySelector('.messageItem__aiImageCheck')).toBeNull();
	});
});
