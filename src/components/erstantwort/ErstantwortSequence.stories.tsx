import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';

import { ErstantwortSequence } from './ErstantwortSequence';
import { SaveCredentialsCard } from './SaveCredentialsCard';
import { NotificationChoiceCard } from './NotificationChoiceCard';
import { EnquiryReceivedIllustration } from './EnquiryReceivedIllustration';
import {
	ERSTANTWORT_PAYLOAD_VERSION,
	SYSTEM_NOTIFICATION_FIRST_RESPONSE
} from './erstantwortPayload';
import { ERSTANTWORT_CATALOGUE } from './erstantwortCatalogue';
import { resolveErstantwortBausteine } from './erstantwortResolve';
import { SYSTEM_NOTIFICATION_PREFIX } from '../message/messageConstants';
import { phone390Globals } from '../message/messageStoryShell';
import './ErstantwortSequence.styles.scss';

/**
 * **Erstantwort** — what the platform itself says to a ratsuchende person around
 * their first contact (ADR-018).
 *
 * One persisted `[SYSTEM_NOTIFICATION]` event with a versioned payload, rendered
 * here as a staged sequence of Carimat bubbles with typing dots between them.
 * **Carimat is a rendering identity, not a Matrix account** — nothing in these
 * stories corresponds to a room member, and no bot holds a Megolm key.
 *
 * These stories are the review surface for the whole sequence: reviewing it in
 * the running app needs an enquiry, a counsellor and a backend that emits the
 * event, and reviewing the *animation* there is close to impossible.
 *
 * Two properties worth checking in every story:
 *
 * - **No gendered notation anywhere.** ADR-018 §7 makes the platform voice
 *   gender-neutral by reformulation — "eine passende Ansprechperson", never
 *   `Berater*in` / `Berater_innen` / `Berater:innen`. `erstantwortCatalogue.test.ts`
 *   pins this; the stories are where it is seen.
 * - **An action Baustein carries no state of its own.** Its button disappears
 *   once the underlying state is satisfied — compare `PlatformDefaults` with
 *   `EverythingAlreadyDone` below.
 */
const meta = {
	id: 'components-chat-erstantwort',
	title: 'Chat/System messages/First response and FAQ',
	component: ErstantwortSequence,
	tags: ['autodocs'],
	parameters: {
		layout: 'padded',
		docs: {
			description: {
				component:
					'The Erstantwort Baustein sequence: one persisted event, staged Carimat bubbles, actions that read live state.'
			}
		}
	},
	/* Action buttons only render when a handler exists — no handler, no no-op
	   button. In the app `ErstantwortMessage` always supplies one, so the
	   stories do too, otherwise they would show a version of the sequence
	   nobody ever sees. */
	args: { onAction: () => undefined },
	argTypes: {
		staggerMs: {
			control: { type: 'range', min: 200, max: 3000, step: 100 },
			description:
				'Delay between two bubbles, and the duration of the typing dots that stand in for the next one.'
		},
		skipAnimation: {
			control: 'boolean',
			description:
				'Render the whole sequence at once — what a re-render of chat history does.'
		}
	}
} satisfies Meta<typeof ErstantwortSequence>;

export default meta;
type Story = StoryObj<typeof meta>;

const catalogueCopy = new Map<string, string>();
for (const entry of ERSTANTWORT_CATALOGUE) {
	catalogueCopy.set(entry.bodyKey, entry.defaultBody);
	if (entry.headlineKey)
		catalogueCopy.set(entry.headlineKey, entry.defaultHeadline ?? '');
	if (entry.action)
		catalogueCopy.set(entry.action.labelKey, entry.action.defaultLabel);
}
const translate = (key: string) => catalogueCopy.get(key) ?? '';

const platformDefaults = (state: {
	hasEmail: boolean;
	isTwoFactorEnabled: boolean;
	isTwoFactorActive: boolean;
	isAskerEmailEnabled?: boolean;
}) =>
	resolveErstantwortBausteine({
		trigger: 'AFTER_FIRST_MESSAGE',
		context: { conversationType: 'AGENCY_COUNSELLING' },
		translate,
		state
	}).bausteine;

const OPEN_STATE = {
	hasEmail: false,
	isTwoFactorEnabled: true,
	isTwoFactorActive: false
};

/**
 * The full platform-default sequence, staged. This is what an advice seeker in
 * Agency Counselling sees after sending the first message, before any Träger has
 * authored anything (the Admin editor is ORISO-Admin#601).
 *
 * Note the ordering, which is platform-owned and not configurable: the two
 * safety-bearing Bausteine — "send us no personal data" and the emergency
 * numbers — come **before** every optional action, because consent has to
 * precede data transmission.
 */
export const PlatformDefaults: Story = {
	args: {
		bausteine: platformDefaults(OPEN_STATE),
		staggerMs: 450,
		skipAnimation: false
	}
};

/**
 * The same sequence with the stagger switched off — how it looks when chat
 * history re-renders and nobody should sit through the animation twice.
 */
export const AllAtOnce: Story = {
	args: { ...PlatformDefaults.args, skipAnimation: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/Schön, dass Sie sich gemeldet haben/)
		).toBeVisible();
		await expect(
			canvas.queryByText('Wer Ihre Nachricht liest')
		).not.toBeInTheDocument();
	}
};

/**
 * **Live Chat.** Live Chat is synchronous, so the preview has no reply
 * deadline. The two safety Bausteine apply to every modality.
 */
export const LiveChat: Story = {
	args: {
		compactFaq: false,
		bausteine: resolveErstantwortBausteine({
			trigger: 'AFTER_FIRST_MESSAGE',
			context: { conversationType: 'LIVE_CHAT' },
			translate,
			state: OPEN_STATE
		}).bausteine,
		skipAnimation: true
	}
};

/**
 * **Actions already satisfied.** The person already has an e-mail address and
 *2FA is active, so both buttons are gone — while the wording stays, because it
 * is part of what they were told. Completion is read live from state that
 * already exists; no Baustein stores a "done" flag (ADR-018 §4).
 */
export const EverythingAlreadyDone: Story = {
	args: {
		bausteine: platformDefaults({
			hasEmail: true,
			isTwoFactorEnabled: true,
			isTwoFactorActive: true
		}),
		skipAnimation: true
	}
};

/**
 * **Träger switched the e-mail invitation off** (ORISO-Admin#602 switch 2).
 * The whole Baustein disappears, not just its button — leaving the prose would
 * reproduce exactly the contradiction the switch exists to remove: the chat
 * inviting an address the Träger has decided not to collect. U25 is the
 * reference case for this configuration.
 */
export const EmailInvitationSwitchedOff: Story = {
	args: {
		bausteine: platformDefaults({
			...OPEN_STATE,
			isAskerEmailEnabled: false
		}),
		skipAnimation: true
	}
};

/**
 * **Post-dispatch Bausteine** (ORISO-Frontend#825), offered in Agency
 * Counselling and Self-Help Groups and never in Live Chat. Credential saving is
 * the only remaining safety net for a Träger that switches the e-mail
 * invitation off, which makes it more important there, not less.
 */
export const AfterEnquiryDispatched: Story = {
	args: {
		bausteine: resolveErstantwortBausteine({
			trigger: 'AFTER_ENQUIRY_DISPATCHED',
			context: { conversationType: 'AGENCY_COUNSELLING' },
			translate,
			state: OPEN_STATE
		}).bausteine,
		skipAnimation: true,
		slots: {
			enquiryReceived: <EnquiryReceivedIllustration />,
			notificationChoice: (
				<NotificationChoiceCard onChoose={() => undefined} />
			),
			saveCredentials: <SaveCredentialsCard userName="katze_mika_1234" />
		}
	}
};

/**
 * **"Wie sollen wir Sie erreichen?", close up.** Three stacked, full-width
 * targets rather than a form: this lands on someone who has just written about
 * something hard and wants an answer, not homework — recognising an option is
 * cheaper than producing an address.
 *
 * The browser option never claims to be the equal of an e-mail. It reaches
 * this device and this browser only, and on iOS not until the page sits on the
 * home screen, so the hint says so instead of finding out later.
 */
export const NotificationChoice: Story = {
	args: {
		skipAnimation: true,
		bausteine: resolveErstantwortBausteine({
			trigger: 'AFTER_ENQUIRY_DISPATCHED',
			context: { conversationType: 'AGENCY_COUNSELLING' },
			translate,
			state: OPEN_STATE
		}).bausteine.filter((baustein) => baustein.id === 'notificationChoice'),
		slots: {
			notificationChoice: (
				<NotificationChoiceCard onChoose={() => undefined} />
			)
		}
	}
};

/**
 * **The same question where the browser cannot deliver.** No browser option is
 * offered at all — an unkept promise here means a person waits for a signal
 * that never arrives.
 */
export const NotificationChoiceWithoutBrowserSupport: Story = {
	...NotificationChoice,
	args: {
		...NotificationChoice.args,
		slots: {
			notificationChoice: (
				<NotificationChoiceCard
					isBrowserNotificationSupported={false}
					onChoose={() => undefined}
				/>
			)
		}
	}
};

/**
 * **A channel that already works says so.** The chosen option carries a check
 * mark and the word "Active", so nobody has to wonder whether the browser
 * signal is on. Derived from live account and browser state, never from a click.
 */
export const NotificationChoiceActive: Story = {
	...NotificationChoice,
	args: {
		...NotificationChoice.args,
		slots: {
			notificationChoice: (
				<NotificationChoiceCard
					chosen="BROWSER"
					controlled
					onChoose={() => undefined}
				/>
			)
		}
	},
	play: async ({ canvas }) => {
		await expect(canvas.getAllByText(/^(Active|Aktiv)$/)).toHaveLength(1);
		await expect(
			canvas.getByRole('button', { pressed: true })
		).toHaveTextContent(/Active|Aktiv/);
	}
};

/**
 * **The device limit, said without scaring anyone.** The reassurance comes
 * first and the limit second, because the limit alone reads as "you are about
 * to lose everything".
 *
 * What is true: the counsellor keeps the conversation and picks it up on any
 * device, so the counselling itself is never lost. Only the person's own view
 * of what they already wrote depends on this device — and that is exactly what
 * the Ersatzschlüssel from ADR-019 restores.
 */
export const DeviceLimit: Story = {
	args: {
		skipAnimation: true,
		bausteine: resolveErstantwortBausteine({
			trigger: 'AFTER_ENQUIRY_DISPATCHED',
			context: { conversationType: 'AGENCY_COUNSELLING' },
			translate,
			state: OPEN_STATE
		}).bausteine.filter((baustein) => baustein.id === 'deviceLimit')
	}
};

/**
 * **The whole post-dispatch sequence on a 390px phone**, staged as it actually
 * arrives. The reference user is older and on a phone: every target is stacked
 * and full width, and nothing needs a precise tap.
 */
export const AfterEnquiryDispatchedMobile: Story = {
	...AfterEnquiryDispatched,
	globals: phone390Globals,
	args: { ...AfterEnquiryDispatched.args, skipAnimation: false }
};

/**
 * **Credential saving, close up.** Three things to check, each a decision
 * rather than a detail:
 *
 * - **No download anywhere.** A `zugangsdaten.txt` in the download folder is a
 *   lasting trace on a device somebody else may use — hence the shared-device
 *   warning too.
 * - **The password is not shown, and is not claimed to be.** It is hashed in
 *   Keycloak and gone from the browser after the post-registration redirect;
 *   "Passwort jetzt setzen" reaches the existing profile flow, where the person
 *   chooses one they actually know and Keycloak overwrites the generated one.
 * - **The login name field carries `name="username"` and
 *   `autocomplete="username"`**, which is what lets a password manager
 *   associate the credential. The Credential Management API is Chromium-only
 *   and is deliberately *not* the mechanism.
 */
export const SaveCredentials: Story = {
	args: {
		skipAnimation: true,
		bausteine: resolveErstantwortBausteine({
			trigger: 'AFTER_ENQUIRY_DISPATCHED',
			context: { conversationType: 'AGENCY_COUNSELLING' },
			translate,
			state: OPEN_STATE
		}).bausteine.filter((baustein) => baustein.id === 'saveCredentials'),
		slots: {
			saveCredentials: <SaveCredentialsCard userName="katze_mika_1234" />
		}
	}
};

/**
 * **A single Baustein with derived link targets.** Derived content is rendered
 * from configuration, never from a text field, so the department's privacy
 * policy and imprint cannot be contradicted by something a Träger typed.
 */
export const DerivedLinks: Story = {
	args: {
		skipAnimation: true,
		bausteine: [
			{
				id: 'dataProtection',
				body: 'Wie wir mit Ihren Daten umgehen, steht in der Datenschutzerklärung.',
				links: [
					{
						label: 'Datenschutzerklärung',
						url: 'https://example.test/datenschutz'
					},
					{
						label: 'Impressum',
						url: 'https://example.test/impressum'
					}
				]
			}
		]
	}
};

/**
 * **An event from a newer server.** The payload declares a version this
 * frontend does not know, so nothing renders at all rather than a
 * half-understood sequence. The event stays persisted; a later frontend renders
 * it correctly.
 */
export const UnsupportedPayloadVersion: Story = {
	args: {
		skipAnimation: true,
		bausteine: resolveErstantwortBausteine({
			rawMessage: `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
				type: SYSTEM_NOTIFICATION_FIRST_RESPONSE,
				version: ERSTANTWORT_PAYLOAD_VERSION + 1,
				bausteine: [{ id: 'greeting', body: 'Aus der Zukunft.' }]
			})}`,
			translate,
			state: OPEN_STATE
		}).bausteine
	},
	parameters: {
		docs: {
			description: {
				story: 'Renders nothing. That is the correct outcome, not a broken story.'
			}
		}
	}
};

/** The sequence at phone width — the majority surface for advice seekers. */
export const Mobile: Story = {
	args: { ...PlatformDefaults.args, skipAnimation: true },
	globals: phone390Globals
};

const storedDisclosure = {
	id: 'whoReadsAlong',
	headline: 'Wer Ihre Nachricht liest',
	body: 'Das Beratungsteam hat diesen Hinweis zu Ihrer Anfrage gespeichert.'
};

/**
 * Frozen content can be read without leaving the chat or opening setup. One
 * complete message: greeting, questions (emergency numbers last, red,
 * collapsed) and goodbye share one bubble (Frank, 15.10.).
 */
export const CompactFaq: Story = {
	args: {
		bausteine: resolveErstantwortBausteine({
			rawMessage: `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
				type: SYSTEM_NOTIFICATION_FIRST_RESPONSE,
				version: ERSTANTWORT_PAYLOAD_VERSION,
				bausteine: [
					{
						id: 'greeting',
						body: 'Schön, dass Sie sich gemeldet haben.'
					},
					storedDisclosure,
					{
						id: 'emergencyNumbers',
						headline: 'Wenn es nicht warten kann',
						body: 'Telefonseelsorge 0800 111 0 111.'
					},
					{ id: 'closing', body: 'Bis bald.' }
				]
			})}`,
			translate,
			state: OPEN_STATE
		}).bausteine,
		skipAnimation: true
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const question = await canvas.findByText(storedDisclosure.headline);
		const detail = question.closest('details');
		await expect(detail).not.toHaveAttribute('open');
		await userEvent.click(question);
		await expect(detail).toHaveAttribute('open');
		await expect(canvas.getByText(storedDisclosure.body)).toBeVisible();
		await userEvent.click(question);
		await expect(detail).not.toHaveAttribute('open');
		// Crisis numbers: last question, collapsed, red with a phone icon.
		const emergency = canvas
			.getByText('Wenn es nicht warten kann')
			.closest('details');
		await expect(emergency).not.toHaveAttribute('open');
		await expect(emergency).toHaveClass('erstantwort__faq--emergency');
		await userEvent.click(canvas.getByText('Wenn es nicht warten kann'));
		await expect(canvas.getByText(/0800 111 0 111/)).toBeVisible();
	}
};

/** Actual split-panel widths, independent of the browser viewport. */
export const StructuredMessageWidths: Story = {
	args: { bausteine: [] },
	parameters: { layout: 'fullscreen' },
	render: () => (
		<div>
			{[320, 390, 412, 820, 1440, 360].map((width) => (
				<div
					key={width}
					data-testid={`chat-column-${width}`}
					style={{ width, maxWidth: '100%' }}
				>
					<ErstantwortSequence
						skipAnimation
						bausteine={[
							{
								id: 'short',
								body: 'Ihre Nachricht ist angekommen.'
							},
							{
								id: 'notificationChoice',
								body: 'Wie sollen wir Sie erreichen? Sie können E-Mail, Browser oder beides wählen.'
							}
						]}
						slots={{
							notificationChoice: (
								<NotificationChoiceCard
									onChoose={() => undefined}
								/>
							)
						}}
					/>
				</div>
			))}
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const width of [320, 390, 412, 820, 1440, 360]) {
			const host = canvas.getByTestId(`chat-column-${width}`);
			const first = within(host).getByText(
				'Ihre Nachricht ist angekommen.'
			).parentElement!;
			const second = within(host).getByText(
				'Wie sollen wir Sie erreichen? Sie können E-Mail, Browser oder beides wählen.'
			).parentElement!;
			expect(
				Math.abs(
					first.getBoundingClientRect().width -
						second.getBoundingClientRect().width
				)
			).toBeLessThan(1);
			expect(first.getBoundingClientRect().left).toBe(
				second.getBoundingClientRect().left
			);
			expect(second.getBoundingClientRect().right).toBeLessThanOrEqual(
				host.getBoundingClientRect().right + 1
			);
			expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth + 1);
			const buttons = within(second).getAllByRole('button');
			const optionHost = buttons[0].parentElement!.parentElement!;
			const wide = optionHost.clientWidth >= 560;
			const message = canvas
				.getByTestId(`chat-column-${width}`)
				.querySelector(
					// Each Carimat message carries the measure (Frank, 04.12.).
					'[data-testid="erstantwort-sequence"] .carimatMessageContainer'
				)!;
			const actualWidth = host.clientWidth;
			expect(message.getBoundingClientRect().width).toBe(
				Math.min(
					actualWidth,
					actualWidth >= 600 && actualWidth <= 899 ? 640 : 720
				)
			);
			expect(
				parseFloat(getComputedStyle(second).borderBottomRightRadius)
			).toBeGreaterThan(0);
			expect(
				Math.abs(
					buttons[0].getBoundingClientRect().top -
						buttons[1].getBoundingClientRect().top
				) < 1
			).toBe(wide);
			if (wide)
				expect(
					buttons[2].getBoundingClientRect().width
				).toBeGreaterThan(buttons[0].getBoundingClientRect().width);
		}
	}
};

/* ---------------------------------------------------------------------------
 * Entrance exploration (Frank, 04.12.). The welcome card and the e-mail card
 * are two Carimat messages. Frank picked the dots morph from five explored
 * variants (rise, avatar spring, pop, height expand, dots morph).
 * "Replay" remounts the sequence so the entrance can be watched again.
 * ------------------------------------------------------------------------- */
const EntranceReplay = (
	args: React.ComponentProps<typeof ErstantwortSequence>
) => {
	const [run, setRun] = React.useState(0);
	return (
		<div>
			<button
				type="button"
				data-testid="entrance-replay"
				onClick={() => setRun((current) => current + 1)}
				style={{ marginBottom: 16, minHeight: 44, padding: '0 16px' }}
			>
				Replay
			</button>
			<ErstantwortSequence key={run} {...args} />
		</div>
	);
};

const entranceStory = (
	entrance: NonNullable<
		React.ComponentProps<typeof ErstantwortSequence>['entrance']
	>,
	description: string
): Story => ({
	args: {
		bausteine: platformDefaults(OPEN_STATE),
		entrance,
		staggerMs: 450,
		skipAnimation: false
	},
	render: (args) => <EntranceReplay {...args} />,
	parameters: { docs: { description: { story: description } } }
});

/** Dots morph (shipped): one short beat of typing dots, then the bubble grows out of them. */
export const EntranceDotsMorph = entranceStory(
	'dotsMorph',
	'Dots morph: dots for one beat (450 ms), then the bubble is revealed from the dots’ size outward in 260 ms.'
);

/** Reference: no entrance — what reduced motion and history re-renders get. */
export const EntranceNone = entranceStory(
	'none',
	'No entrance: the message is simply there. Reference, and the reduced-motion result of every variant.'
);

export const EntranceDotsMorphMobile: Story = {
	...EntranceDotsMorph,
	globals: phone390Globals
};
