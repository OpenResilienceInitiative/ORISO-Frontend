import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, waitFor } from 'storybook/test';
import { ActiveSessionContext } from '../../globalState';
import type { AgencySettingsInterface } from '../../globalState/interfaces';
import { canonicalAgencySettings } from '../../test/fixtures/conversationPolicyFixtures';
import { MessageAttachment } from './MessageAttachment';
import { MessageItemComponent } from './MessageItemComponent';
import {
	MOCK_ASKER_MATRIX_ID,
	MOCK_CONSULTANT_MATRIX_ID,
	mockActiveSession,
	mockMessageItemComponentProps
} from './MessageItemComponent.mocks';
import { MessageContextShell } from './messageStoryShell';
import {
	AiImageCheckScannerFixture,
	type AiScannerScenario
} from './__storybook__/aiImageCheckScannerFixture';
import './message.styles';

/**
 * #2976, wired: the real `MessageAttachment` in a room whose Träger switched
 * the AI image check on, driven by what the scanner answers. Only the
 * answers over the wire are invented (see `aiImageCheckScannerFixture`); the
 * scanner client seals the keys and decrypts the released picture for real.
 *
 * The visual catalogue of the states is "Components/Chat/AI image
 * check/States"; this file proves that the chat reaches them.
 */
const meta = {
	component: MessageAttachment,
	parameters: { layout: 'padded' },
	// Each story answers for the scanner through page-wide stand-ins; on one
	// Docs page the last story would answer for all of them.
	tags: ['!autodocs']
} satisfies Meta<typeof MessageAttachment>;

export default meta;
type Story = StoryObj<typeof meta>;

const Frame = ({ children }: { children: React.ReactNode }) => (
	<div style={{ maxWidth: 340 }}>{children}</div>
);

const Wired = ({
	scenario,
	asSender = false,
	switchState = { aiImageCheckActive: true, aiImageCheckConsent: 'given' }
}: {
	scenario: AiScannerScenario;
	asSender?: boolean;
	switchState?: Pick<
		React.ComponentProps<typeof MessageAttachment>,
		| 'aiImageCheckActive'
		| 'aiImageCheckConsent'
		| 'aiImageCheckUnresolved'
		| 'onRetryAiImageCheckPolicy'
	>;
}) => (
	<Frame>
		<AiImageCheckScannerFixture scenario={scenario} asSender={asSender}>
			{(attachment, file) => (
				<MessageAttachment
					attachment={attachment}
					file={file}
					hasRenderedMessage
					rid="!storybook-ai-image-check:example.org"
					mediaCheckState="safe"
					isOwnMessage={asSender}
					{...switchState}
				/>
			)}
		</AiImageCheckScannerFixture>
	</Frame>
);

/** The args are fixed by the fixture; every story renders its own scenario. */
const noArgs = {} as Story['args'];

/**
 * The fixture draws and encrypts the demo picture before the attachment
 * renders; on a busy CI runner that alone can exceed the 1 s default wait.
 */
const fixtureReady = { timeout: 10_000 };

export const CheckingRecipient: Story = {
	name: 'Prüfung läuft — Empfänger',
	args: noArgs,
	render: () => <Wired scenario="checking" />,
	play: async ({ canvas, canvasElement }) => {
		await expect(
			await canvas.findByRole(
				'progressbar',
				{ name: 'Die KI prüft das Bild …' },
				fixtureReady
			)
		).toBeVisible();
		await expect(
			canvasElement.querySelector('.attachmentGate__overlay .aiImageScan')
		).not.toBeNull();
		// The recipient's copy is still with the scanner: nothing behind it.
		await expect(
			canvasElement.querySelector('.attachmentGate__backdrop')
		).toBeNull();
	}
};

export const CheckingSender: Story = {
	name: 'Prüfung läuft — Absender sieht das eigene Bild unscharf',
	args: noArgs,
	render: () => <Wired scenario="checking" asSender />,
	play: async ({ canvas, canvasElement }) => {
		await canvas.findByRole(
			'progressbar',
			{ name: 'Die KI prüft das Bild …' },
			fixtureReady
		);
		const backdrop = canvasElement.querySelector(
			'.attachmentGate__backdrop'
		);
		await expect(backdrop).not.toBeNull();
		await expect(backdrop).toHaveAttribute('alt', '');
	}
};

export const Safe: Story = {
	name: 'Bild sicher — sofort sichtbar, öffnet im Vollbild',
	args: noArgs,
	render: () => <Wired scenario="safe" />,
	play: async ({ canvas, canvasElement, userEvent }) => {
		await expect(
			await canvas.findByRole(
				'img',
				{ name: 'ausblick.png' },
				fixtureReady
			)
		).toBeVisible();
		await expect(canvas.getByText('Bild sicher')).toBeVisible();
		await expect(
			canvasElement.querySelector('.attachmentCard__action')
		).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', {
				name: 'ausblick.png im Vollbild öffnen'
			})
		);
		await expect(await screen.findByRole('dialog')).toBeVisible();
	}
};

export const NotSafe: Story = {
	name: 'Nicht sicher — niemand kann es öffnen',
	args: noArgs,
	render: () => <Wired scenario="unsafe" />,
	play: async ({ canvas, canvasElement }) => {
		await expect(
			await canvas.findByText(
				'Zurückgehalten: Die KI-Bildprüfung hat das Bild als nicht sicher eingestuft.',
				undefined,
				fixtureReady
			)
		).toBeVisible();
		await expect(canvasElement.querySelector('img')).toBeNull();
		await expect(canvasElement.querySelector('a')).toBeNull();
		await expect(canvasElement.querySelector('button')).toBeNull();
	}
};

export const NotSafeUnexplained: Story = {
	name: 'Nicht sicher — Urteil fehlt, erneut prüfen',
	args: noArgs,
	render: () => <Wired scenario="verdictUnknown" />,
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole(
				'button',
				{ name: 'Erneut prüfen' },
				fixtureReady
			)
		).toBeVisible();
		await expect(
			canvas.queryByRole('button', {
				name: 'Auf eigenes Risiko herunterladen'
			})
		).toBeNull();
	}
};

export const Uncertain: Story = {
	name: 'Nicht eindeutig — auf eigenes Risiko',
	args: noArgs,
	render: () => <Wired scenario="uncertain" />,
	play: async ({ canvas, canvasElement }) => {
		await expect(
			await canvas.findByRole(
				'button',
				{ name: 'Auf eigenes Risiko herunterladen' },
				fixtureReady
			)
		).toBeEnabled();
		await expect(canvasElement.querySelector('img')).toBeNull();
	}
};

export const Unreachable: Story = {
	name: 'Prüfung nicht erreichbar — erneut prüfen oder eigenes Risiko',
	args: noArgs,
	render: () => <Wired scenario="down" />,
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole(
				'button',
				{ name: 'Erneut prüfen' },
				fixtureReady
			)
		).toBeVisible();
		await expect(
			canvas.getByRole('button', {
				name: 'Auf eigenes Risiko herunterladen'
			})
		).toBeVisible();
	}
};

export const NotDeployed: Story = {
	name: 'Schalter an, KI-Pfad nicht bereitgestellt — bleibt gesperrt',
	args: noArgs,
	render: () => <Wired scenario="notDeployed" />,
	play: async ({ canvas, canvasElement }) => {
		await expect(
			await canvas.findByText(
				'KI-Bildprüfung gerade nicht erreichbar (Netzwerk oder Dienst).',
				undefined,
				fixtureReady
			)
		).toBeVisible();
		// Fail-closed: never shown through the virus-only path on its own.
		await expect(canvasElement.querySelector('img')).toBeNull();
	}
};

export const NotAiChecked: Story = {
	name: 'Ohne Einwilligung des Absenders — nicht an die KI, „Nicht KI-geprüft“',
	args: noArgs,
	render: () => (
		<Wired
			// The AI would refuse it, so a picture proves that nobody asked.
			scenario="unsafe"
			switchState={{
				aiImageCheckActive: true,
				aiImageCheckConsent: 'missing'
			}}
		/>
	),
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole(
				'img',
				{ name: 'ausblick.png' },
				fixtureReady
			)
		).toBeVisible();
		await expect(canvas.getByText('Nicht KI-geprüft')).toBeVisible();
		await expect(canvas.queryByText('Bild sicher')).toBeNull();
	}
};

export const SettingsUnavailable: Story = {
	name: 'Einstellungen der Beratungsstelle nicht erreichbar — bleibt gesperrt',
	args: noArgs,
	render: () => (
		<Wired
			scenario="safe"
			switchState={{
				aiImageCheckUnresolved: 'unavailable',
				onRetryAiImageCheckPolicy: () => undefined
			}}
		/>
	),
	play: async ({ canvas, canvasElement }) => {
		await expect(
			await canvas.findByRole(
				'button',
				{ name: 'Erneut prüfen' },
				fixtureReady
			)
		).toBeVisible();
		// Nobody knows whether the AI check applies: no picture, no scan, and
		// no own-risk download past the open question.
		await expect(canvasElement.querySelector('img')).toBeNull();
		await expect(
			canvas.queryByRole('button', {
				name: 'Auf eigenes Risiko herunterladen'
			})
		).toBeNull();
	}
};

export const OwnRiskConfirmation: Story = {
	name: 'Eigenes Risiko — Rückfrage, dann nur Download',
	args: noArgs,
	render: () => <Wired scenario="unavailable" />,
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			await canvas.findByRole(
				'button',
				{ name: 'Auf eigenes Risiko herunterladen' },
				fixtureReady
			)
		);
		await expect(await screen.findByRole('dialog')).toHaveTextContent(
			'Ungeprüftes Bild herunterladen?'
		);
	}
};

const WithAiCheckPolicy = ({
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

const InTheChat = ({
	scenario,
	own,
	senderConsents = true
}: {
	scenario: AiScannerScenario;
	own: boolean;
	senderConsents?: boolean;
}) => (
	<MessageContextShell activeSession={mockActiveSession()}>
		<WithAiCheckPolicy
			settings={canonicalAgencySettings({
				featureMediaAiScanEnabled: false,
				featureMediaAiScanOneOnOneChatsEnabled: true
			})}
		>
			<AiImageCheckScannerFixture
				scenario={scenario}
				asSender={own}
				consentOf={
					senderConsents
						? own
							? MOCK_CONSULTANT_MATRIX_ID
							: MOCK_ASKER_MATRIX_ID
						: undefined
				}
			>
				{(attachment, file) => (
					<MessageItemComponent
						{...mockMessageItemComponentProps({
							isMyMessage: own,
							isNotRead: false,
							userId: own
								? MOCK_CONSULTANT_MATRIX_ID
								: MOCK_ASKER_MATRIX_ID,
							askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
							displayName: own
								? 'Karina P'
								: 'Sanftes Alpaka Kala',
							message: '',
							attachments: [attachment],
							file
						})}
					/>
				)}
			</AiImageCheckScannerFixture>
		</WithAiCheckPolicy>
	</MessageContextShell>
);

export const InChatSafeWithMark: Story = {
	name: 'Im Chat — sicher, Marke neben den Haken',
	args: noArgs,
	render: () => <InTheChat scenario="safe" own />,
	play: async ({ canvas }) => {
		await canvas.findByRole('img', { name: 'ausblick.png' }, fixtureReady);
		const mark = (
			await canvas.findByText('Von der KI-Bildprüfung freigegeben')
		).parentElement as HTMLElement;
		await expect(mark).toHaveClass('messageItem__aiImageCheck--approved');
		await expect(mark.closest('.messageItem__messageTime')).not.toBeNull();
	}
};

export const InChatChecking: Story = {
	name: 'Im Chat — Prüfung läuft (Empfänger)',
	args: noArgs,
	render: () => <InTheChat scenario="checking" own={false} />,
	play: async ({ canvas }) => {
		const mark = (
			await canvas.findByText(
				'KI-Bildprüfung läuft',
				undefined,
				fixtureReady
			)
		).parentElement as HTMLElement;
		await expect(mark).toHaveClass('messageItem__aiImageCheck--checking');
	}
};

export const InChatNotAiChecked: Story = {
	name: 'Im Chat — nicht KI-geprüft, keine Marke (Empfänger)',
	args: noArgs,
	render: () => (
		<InTheChat scenario="unsafe" own={false} senderConsents={false} />
	),
	play: async ({ canvas, canvasElement }) => {
		await canvas.findByRole('img', { name: 'ausblick.png' }, fixtureReady);
		// The bubble fades in first.
		await waitFor(() =>
			expect(canvas.getByText('Nicht KI-geprüft')).toBeVisible()
		);
		await expect(
			canvasElement.querySelector('.messageItem__aiImageCheck')
		).toBeNull();
	}
};
