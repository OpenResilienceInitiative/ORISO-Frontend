import * as React from 'react';
import { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Stage } from '../../stage/stage';
import { GlobalComponentContext } from '../../../globalState/provider/GlobalComponentContext';
import { AgencySpecificContext } from '../../../globalState';
import { LegalLinksContext } from '../../../globalState/provider/LegalLinksProvider';
import {
	desktop1440Globals,
	phone390Globals
} from '../../message/messageStoryShell';
import { expectWaitingRoomLayout } from '../../app/registrationLoader/waitingRoomLayoutContract';
import { CallEntryRoom, CallEntryRoomProps } from './CallEntryRoom';
import { CallDeviceControls, CallDevices } from './callEntryTypes';
import type { Pseudonym } from '../../../utils/pseudonymGenerator';
import { useLiveCallDevices } from './useLiveCallDevices';
import { storyLegalLinks as legalLinks } from '../storyLegalLinks';

/**
 * **Call entry** — the waiting room before a video or phone call
 * (ORISO-Frontend#1386). Prototype: Storybook only, nothing calls Element
 * Call yet.
 *
 * Built from the shared waiting-room parts (frame, bar, gate), so every
 * story checks the same layout contract as the registration, live chat and
 * self-help rooms. The audio-only call has its own design (`VoiceCheck`),
 * not the video one with the picture hidden.
 *
 * Device names and microphone levels are fixtures. "Live devices" asks the
 * browser for the real ones.
 */

const meta: Meta<typeof CallEntryRoom> = {
	title: 'Entry flows/Call entry/Device check',
	component: CallEntryRoom,
	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story) => (
			<GlobalComponentContext.Provider value={{ Stage } as never}>
				<LegalLinksContext.Provider value={legalLinks}>
					<AgencySpecificContext.Provider
						value={{
							specificAgency: null,
							setSpecificAgency: () => undefined
						}}
					>
						<Box sx={{ minHeight: '100vh' }}>
							<Story />
						</Box>
					</AgencySpecificContext.Provider>
				</LegalLinksContext.Provider>
			</GlobalComponentContext.Provider>
		)
	]
};
export default meta;

type Story = StoryObj<typeof CallEntryRoom>;

const devices: CallDevices = {
	camera: [
		{ id: 'cam-1', label: 'FaceTime HD-Kamera' },
		{ id: 'cam-2', label: 'Logitech C920' }
	],
	microphone: [
		{ id: 'mic-1', label: 'MacBook Pro-Mikrofon' },
		{ id: 'mic-2', label: 'AirPods Pro' }
	],
	speaker: [
		{ id: 'spk-1', label: 'MacBook Pro-Lautsprecher' },
		{ id: 'spk-2', label: 'AirPods Pro' }
	]
};

/** Fixed animal and User-ID, so screenshots and tests do not reroll. */
const owl: Pseudonym = {
	displayName: 'freundliche Eule Mika',
	avatar: { file: 'owl.svg', bg: '#FCE2C4', iconColor: '#1b1b1c' },
	animalLabel: 'Eule',
	name: 'Mika'
};

const TAKEN_USERNAME = 'eule_mika_taken';
/** Every User-ID is free, except the one a story marks as taken. */
const freeUsername = (username: string) =>
	Promise.resolve(username !== TAKEN_USERNAME);

/** The tone takes no time in tests; nothing is played. */
const silentTone = () => Promise.resolve();

const base: Partial<CallEntryRoomProps> = {
	devices,
	topic: 'Schuldnerberatung',
	initialIdentity: owl,
	initialUsername: 'eule_mika_4821',
	playTone: silentTone,
	checkUsername: freeUsername,
	onJoin: () => undefined,
	onBlockerAction: () => undefined
};

const ready: Partial<CallEntryRoomProps> = {
	...base,
	initialPassword: 'Sonnenblume-2026!',
	initialMicHeard: true,
	micLevel: 0.55
};

const gate = (canvasElement: HTMLElement) =>
	canvasElement.ownerDocument.querySelector<HTMLElement>(
		'[data-cy="call-entry-gate"]'
	)!;

/** The User-ID check answers after a short pause; then the gate opens. */
const gateOpens = async (canvasElement: HTMLElement) =>
	waitFor(() =>
		expect(gate(canvasElement).getAttribute('data-cy-state')).toBe('ready')
	);

const expectProgress = async (canvasElement: HTMLElement, fill: number) =>
	waitFor(() =>
		expect(
			gate(canvasElement).parentElement!.getAttribute('data-cy-progress')
		).toBe(String(fill))
	);

/** A retry is clickable, but its bar stays empty: nothing has been checked. */
const expectRetryNotProgress = async (canvasElement: HTMLElement) => {
	const button = gate(canvasElement);
	expect(button).toHaveAttribute('data-cy-state', 'retry');
	await expect(
		button.querySelector('[data-cy="handover-gate-track"]')
	).toBeNull();
	expect(button).toBeEnabled();
	expect(
		button.parentElement!.querySelector('progress, [role=progressbar]')
	).toBeNull();
};

/* ---------- Video ---------- */

export const VideoReady: Story = {
	name: 'Video · ready',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video' },
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectProgress(canvasElement, 100);
		await waitFor(() =>
			expect(gate(canvasElement).getAttribute('data-cy-state')).toBe(
				'ready'
			)
		);
	}
};

/** FE#2542: knocked, waiting on this page until the counsellor lets in. */
export const VideoWaitingToBeLetIn: Story = {
	name: 'Video · angeklopft, wartet auf Einlass',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		joining: true,
		waiting: true,
		closing: null,
		onStopWaiting: fn()
	},
	play: async ({ canvasElement, canvas, args }) => {
		const button = gate(canvasElement);
		await expect(button.getAttribute('data-cy-state')).toBe('queued');
		await expect(button).toBeDisabled();
		await expect(button).toHaveTextContent(
			'Sie werden gleich hereingelassen'
		);
		await expect(
			canvasElement.querySelector('[data-cy="handover-gate-glow"]')
		).not.toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Nicht mehr warten' })
		);
		await expect(args.onStopWaiting).toHaveBeenCalledOnce();
		await expectWaitingRoomLayout(canvasElement);
	}
};

/** FE#2542: turned down; the page says so and "Beitreten" knocks again. */
export const VideoTurnedDown: Story = {
	name: 'Video · nicht hereingelassen',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', turnedDown: true, closing: null },
	play: async ({ canvasElement }) => {
		const button = gate(canvasElement);
		await waitFor(() =>
			expect(button.getAttribute('data-cy-state')).toBe('ready')
		);
		await expect(button).toHaveTextContent(
			'Sie wurden nicht hereingelassen'
		);
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const VideoCameraOff: Story = {
	name: 'Video · camera off',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', initialCameraOn: false },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// The camera may stay off; the gate is still open.
		await expect(canvas.getByText('Ihre Kamera ist aus')).toBeVisible();
		// Without a picture the others see the chosen animal.
		await expect(canvas.getByTestId('video-avatar')).toBeVisible();
		await waitFor(() =>
			expect(gate(canvasElement).getAttribute('data-cy-state')).toBe(
				'ready'
			)
		);
	}
};

export const VideoNoCamera: Story = {
	name: 'Video · no camera found',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', cameraAvailable: false },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// Nothing to switch on: the camera switch cannot pretend otherwise.
		await expect(canvas.getByTestId('toggle-camera')).toBeDisabled();
		await expect(canvas.getByTestId('video-avatar')).toBeVisible();
		await waitFor(() =>
			expect(gate(canvasElement).getAttribute('data-cy-state')).toBe(
				'ready'
			)
		);
	}
};

export const VideoPasswordMissing: Story = {
	name: 'Video · password still missing',
	globals: desktop1440Globals,
	args: {
		...base,
		modality: 'video',
		initialMicHeard: true,
		micLevel: 0.3
	},
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectProgress(canvasElement, 67);
		await expect(canvas.getByText('Noch offen: Passwort')).toBeVisible();
		// The User-ID is there: a press on the closed gate pulses "Passwort",
		// which leaves it alone; "Alle 3" would replace it (Frank, 9 Dec).
		const key = () => canvas.getByRole('button', { name: 'Passwort' });
		await expect(key()).not.toHaveAttribute('data-attention');
		await userEvent.click(gate(canvasElement));
		await expect(key()).toHaveAttribute('data-attention', 'true');
		await expect(
			canvas.getByRole('button', { name: 'Alle 3' })
		).not.toHaveAttribute('data-attention');
		await expect(
			canvas.getByText(/oben „Passwort“ antippen/)
		).toBeVisible();
		await userEvent.type(
			canvasElement.querySelector<HTMLInputElement>(
				'input[autocomplete="new-password"]'
			)!,
			'Sonnenblume-2026!'
		);
		await expectProgress(canvasElement, 100);
		await waitFor(() =>
			expect(gate(canvasElement).getAttribute('data-cy-state')).toBe(
				'ready'
			)
		);
	}
};

export const VideoSwitchesAndSpeaker: Story = {
	name: 'Video · mic switch and speaker test',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video' },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// A stable name; `aria-pressed` says whether the device is on.
		const mic = canvas.getByRole('button', {
			name: 'Mikrofon',
			pressed: true
		});
		await expect(
			canvas.getByRole('button', { name: 'Kamera', pressed: true })
		).toBeVisible();
		await userEvent.click(mic);
		await expect(mic).toHaveAttribute('aria-pressed', 'false');
		await expect(mic).toHaveAccessibleName('Mikrofon');
		// The test tone opens with the speaker (Frank, 2026-12-05).
		expect(canvas.queryByTestId('speaker-test')).toBeNull();
		await userEvent.click(canvas.getByTestId('device-switch-speaker'));
		await userEvent.click(canvas.getByTestId('speaker-test'));
		await userEvent.click(
			await canvas.findByRole('button', { name: 'Ja' })
		);
		// The check on the speaker's button says it; the sentence stays
		// for screen readers only (Frank, 2026-12-07: nothing twice).
		await expect(canvas.getByTestId('device-done-speaker')).toBeVisible();
		await expect(
			canvas.getByText('Ihr Lautsprecher funktioniert.')
		).toBeInTheDocument();
	}
};

export const VideoUserIdTooShort: Story = {
	name: 'Video · User-ID too short',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', initialUsername: 'eu' },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// The registration's rule (5–30 characters), not "not empty".
		await expectProgress(canvasElement, 67);
		await expect(canvas.getByText('Noch offen: User-ID')).toBeVisible();
	}
};

export const VideoUserIdGeneratedOnly: Story = {
	name: 'Video · User-ID generated only',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		initialUsername: 'not-a-suggestion',
		usernameEditable: false
	},
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// The Träger allows no typed names; the suggest buttons still work.
		const field = canvasElement.querySelector<HTMLInputElement>(
			'input[autocomplete="username"]'
		);
		await expect(field).toHaveAttribute('readonly');
		const suggest = canvas.getByRole('button', { name: 'User-ID' });
		await expect(suggest).toBeEnabled();
		await userEvent.click(suggest);
		await waitFor(() =>
			expect(field?.value).toMatch(/^[a-z0-9_]+_[1-9][0-9]{3}$/)
		);
	}
};

export const VideoPostcodeForRegisteredLink: Story = {
	name: 'Video · postcode for a registered direct link (#1795)',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', askPostcode: true },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// The gate waits for five digits; the field says what it is for.
		await expectProgress(canvasElement, 75);
		await expect(
			canvas.getByText('Noch offen: Postleitzahl')
		).toBeVisible();
		const field = canvasElement.querySelector<HTMLInputElement>(
			'input[autocomplete="postal-code"]'
		);
		await userEvent.type(field as HTMLInputElement, '10115');
		await waitFor(() => expect(field?.value).toBe('10115'));
		await expectProgress(canvasElement, 100);
	}
};

export const VideoUserIdTaken: Story = {
	name: 'Video · User-ID already taken',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', initialUsername: TAKEN_USERNAME },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// The backend has the last word, as in the registration.
		await expect(
			await canvas.findByText('Diese User-ID ist bereits vergeben.')
		).toBeVisible();
		await expectProgress(canvasElement, 67);
		await expect(canvas.getByText('Noch offen: User-ID')).toBeVisible();
	}
};

export const VideoChooseDevice: Story = {
	name: 'Video · choose a microphone',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video' },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		await userEvent.click(canvas.getByTestId('device-switch-microphone'));
		await userEvent.click(canvas.getByTestId('device-picker-microphone'));
		const menu = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await menu.findByRole('menuitem', { name: 'AirPods Pro' })
		);
		await expect(
			canvas.getByTestId('device-picker-microphone')
		).toHaveAccessibleName('Mikrofon: AirPods Pro');
	}
};

export const VideoChangeAvatar: Story = {
	name: 'Video · roll a new avatar and User-ID',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', initialCameraOn: false },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// The animal on the preview; the identity block no longer repeats it.
		expect(canvas.queryByTestId('call-entry-avatar')).toBeNull();
		const avatar = canvas.getByTestId('video-avatar');
		const before = avatar.innerHTML;
		await userEvent.click(canvas.getByRole('button', { name: 'Avatar' }));
		await waitFor(() => expect(avatar.innerHTML).not.toBe(before));
		const userId = canvas.getByRole('textbox', { name: /User-ID/ });
		await userEvent.click(canvas.getByRole('button', { name: 'User-ID' }));
		await waitFor(() =>
			expect((userId as HTMLInputElement).value).not.toBe(
				'eule_mika_4821'
			)
		);
	}
};

/**
 * UserService#1662, "Gast wählt": the guest joins without an account by
 * default (temporary, password hidden, no postcode) or creates one. The
 * stage plays the part of `DirectLinkCallEntry`, which keeps the choice.
 */
const AccountChoiceStage = (
	args: CallEntryRoomProps & { startWithAccount?: boolean }
) => {
	const { startWithAccount = false, ...room } = args;
	const [temporary, setTemporary] = useState(!startWithAccount);
	return (
		<CallEntryRoom
			{...room}
			hidePassword={temporary}
			askPostcode={!temporary}
			accountChoice={{
				temporary,
				onToggle: () => setTemporary((current) => !current)
			}}
		/>
	);
};

export const VideoGuestChoosesWithoutAccount: Story = {
	name: 'Video · guest chooses · without account (default, #1662)',
	globals: desktop1440Globals,
	args: { ...base, modality: 'video', initialMicHeard: true, micLevel: 0.55 },
	render: (args) => <AccountChoiceStage {...args} />,
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expect(
			canvas.getByRole('button', { name: 'Konto anlegen' })
		).toBeVisible();
		await expect(
			canvasElement.querySelector('input[autocomplete="postal-code"]')
		).toBeNull();
		await gateOpens(canvasElement);
	}
};

export const VideoGuestChoosesWithAccount: Story = {
	name: 'Video · guest chooses · account chosen (#1662)',
	globals: desktop1440Globals,
	args: { ...base, modality: 'video', initialMicHeard: true, micLevel: 0.55 },
	render: (args) => <AccountChoiceStage {...args} />,
	play: async ({ canvasElement, canvas }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: 'Konto anlegen' })
		);
		await expect(
			canvas.getByRole('button', { name: 'Ohne Konto beitreten' })
		).toBeVisible();
		await waitFor(() =>
			expect(
				canvasElement.querySelector('input[autocomplete="postal-code"]')
			).not.toBeNull()
		);
	}
};

export const VideoGuestChoosesPhone: Story = {
	name: 'Video · guest chooses · phone (#1662)',
	globals: phone390Globals,
	args: { ...base, modality: 'video', initialMicHeard: true, micLevel: 0.55 },
	render: (args) => <AccountChoiceStage {...args} />,
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expect(
			canvas.getByRole('button', { name: 'Konto anlegen' })
		).toBeVisible();
	}
};

/**
 * #2792 (product owner, iPhone, phone language English): the whole room
 * speaks the phone's language, and the picture with its device checks comes
 * first, above the bar, before the identity.
 */
export const VideoGuestPhoneEnglish: Story = {
	name: 'Video · guest · phone, English: preview first (#2792)',
	globals: { ...phone390Globals, locale: 'en' },
	args: { ...base, modality: 'video', initialMicHeard: true, micLevel: 0.55 },
	render: (args) => <AccountChoiceStage {...args} />,
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// For screen readers only: the status line above says it.
		await expect(
			await canvas.findByRole('heading', {
				name: /^Quick picture and sound check/
			})
		).toBeInTheDocument();
		await expect(gate(canvasElement)).toHaveTextContent('Join video call');
		// No German prototype copy left on an English page.
		await expect(canvasElement.ownerDocument.body.textContent).not.toMatch(
			/Sehen und hören|Prüfen Sie|beitreten|Noch offen/
		);
		const top = (testId: string) =>
			canvas.getByTestId(testId).getBoundingClientRect().top;
		await expect(top('call-entry-media-column')).toBeLessThan(
			top('call-entry-identity-column')
		);
		// The preview is on the first screen, not under the bar.
		const preview = canvas
			.getByTestId('video-check')
			.getBoundingClientRect();
		await expect(preview.bottom).toBeLessThanOrEqual(
			gate(canvasElement).getBoundingClientRect().top
		);
	}
};

export const VideoPhoneGatePointsAtAllThree: Story = {
	name: 'Video · phone · closed gate points at "Alle 3"',
	globals: phone390Globals,
	args: {
		...base,
		// No User-ID yet: "Alle 3" fills both and replaces nothing typed.
		initialUsername: '',
		modality: 'video',
		initialMicHeard: true,
		micLevel: 0.3
	},
	play: async ({ canvasElement, canvas }) => {
		// Frank, 2026-12-08: a press on the closed gate pulses "Alle 3",
		// the one tap that fills User-ID and password, and brings it into
		// view. The keyboard gets the same (#2842 review): the closed gate
		// stays focusable and Enter points at "Alle 3" too.
		await expectWaitingRoomLayout(canvasElement);
		gate(canvasElement).focus();
		await expect(gate(canvasElement)).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		const all = canvas.getByRole('button', { name: 'Alle 3' });
		await expect(all).toHaveAttribute('data-attention', 'true');
		const box = all.getBoundingClientRect();
		await expect(box.top).toBeGreaterThanOrEqual(0);
		await expect(box.bottom).toBeLessThanOrEqual(
			gate(canvasElement).getBoundingClientRect().top
		);
		await userEvent.click(all);
		await gateOpens(canvasElement);
		await expect(
			canvas.getByRole('button', { name: 'Alle 3' })
		).not.toHaveAttribute('data-attention');
	}
};

export const VideoPhone: Story = {
	name: 'Video · phone',
	globals: phone390Globals,
	args: { ...ready, modality: 'video' },
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		// Frank, 2026-12-05: no repeated heading, the devices in one row
		// (the open one shows its device, the others are icons), the four
		// suggest buttons in one row.
		const doc = canvasElement.ownerDocument;
		const rect = (selector: string) =>
			doc.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
		await expect(rect('h1').height).toBeLessThanOrEqual(1);
		const camera = rect('[data-testid="device-picker-camera"]');
		const microphone = rect('[data-testid="device-switch-microphone"]');
		const speaker = rect('[data-testid="device-switch-speaker"]');
		await expect(Math.abs(camera.top - microphone.top)).toBeLessThan(8);
		await expect(Math.abs(microphone.top - speaker.top)).toBeLessThan(2);
		await expect(camera.width).toBeGreaterThan(microphone.width * 3);
		const suggest = Array.from(
			doc.querySelectorAll<HTMLElement>(
				'[data-testid="call-entry-suggest-row"] > *'
			)
		).map((button) => button.getBoundingClientRect().top);
		await expect(suggest).toHaveLength(4);
		await expect(Math.max(...suggest) - Math.min(...suggest)).toBeLessThan(
			2
		);
		// Nothing in the suggest buttons is cut off.
		doc.querySelectorAll<HTMLElement>(
			'[data-testid="call-entry-suggest-row"] > *'
		).forEach((button) =>
			expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth)
		);
	}
};

/* ---------- Audio only ---------- */

export const AudioFirstLook: Story = {
	name: 'Audio · first look',
	globals: desktop1440Globals,
	args: { ...base, modality: 'audio', micLevel: 0 },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expect(canvas.getByTestId('voice-check')).toBeVisible();
		// No picture in a phone call — not a hidden one either.
		expect(canvas.queryByTestId('video-check')).toBeNull();
		expect(canvas.queryByTestId('device-picker-camera')).toBeNull();
		await expectProgress(canvasElement, 33);
	}
};

export const AudioReady: Story = {
	name: 'Audio · ready',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'audio',
		initialSpeakerTest: 'heard',
		micLevel: 0.6
	},
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectProgress(canvasElement, 100);
	}
};

export const AudioHeardOnceSpeaking: Story = {
	name: 'Audio · the meter hears the voice',
	globals: desktop1440Globals,
	args: {
		...base,
		modality: 'audio',
		initialPassword: 'Sonnenblume-2026!',
		micLevel: 0.7
	},
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// A level above the threshold counts as "heard" — real, not a timer.
		// The microphone's button carries the check; screen readers hear it.
		await expect(
			await canvas.findByTestId('device-done-microphone')
		).toBeVisible();
		await expect(canvas.getByText('Wir hören Sie.')).toBeInTheDocument();
		await expectProgress(canvasElement, 100);
	}
};

export const AudioMuted: Story = {
	name: 'Audio · joining muted',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'audio', initialMicOn: false, micLevel: 0 },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expect(canvas.getByText(/Sie treten stumm bei/)).toBeVisible();
	}
};

export const AudioPasswordTooWeak: Story = {
	name: 'Audio · password does not meet the rules yet',
	globals: desktop1440Globals,
	args: {
		...base,
		modality: 'audio',
		initialMicHeard: true,
		initialPassword: 'kurz',
		micLevel: 0.3
	},
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectProgress(canvasElement, 67);
	}
};

export const AudioPhone: Story = {
	name: 'Audio · phone, speaker question',
	globals: phone390Globals,
	args: { ...ready, modality: 'audio', initialSpeakerTest: 'asking' },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// Frank, 2026-12-04/07: the checks took the phone's whole height.
		// The mute switch sits on the animal, no cards repeat the device
		// row's state, and the pickers share one row.
		const doc = canvasElement.ownerDocument;
		const meter = doc
			.querySelector<HTMLElement>(
				'[data-testid="voice-check"] [role="meter"]'
			)!
			.getBoundingClientRect();
		const toggle = doc
			.querySelector<HTMLElement>('[data-testid="toggle-mic"]')!
			.getBoundingClientRect();
		await expect(toggle.left).toBeLessThan(meter.right);
		await expect(toggle.bottom).toBeGreaterThan(
			meter.top + meter.height / 2
		);
		expect(
			doc.querySelectorAll('[data-testid="voice-check"] li')
		).toHaveLength(0);
		expect(canvas.queryByText(/Kopfhörern/)).toBeNull();
		// One row: the microphone open, the speaker an icon beside it.
		const mic = doc
			.querySelector<HTMLElement>(
				'[data-testid="device-picker-microphone"]'
			)!
			.getBoundingClientRect();
		const speaker = doc
			.querySelector<HTMLElement>(
				'[data-testid="device-switch-speaker"]'
			)!
			.getBoundingClientRect();
		await expect(Math.abs(mic.top - speaker.top)).toBeLessThan(8);
		// The speaker opens with its test; the question waits there.
		await userEvent.click(canvas.getByTestId('device-switch-speaker'));
		await expect(canvas.getByTestId('speaker-test-row')).toHaveAttribute(
			'data-state',
			'asking'
		);
	}
};

/* ---------- Consent on "Beitreten" ---------- */

/* Frank, 2026-10-16: the live chat's consent in every waiting room; for a
   call on by default, opened and ticked when joining. */
const consentPanel = (canvasElement: HTMLElement) =>
	canvasElement.ownerDocument.querySelector<HTMLElement>(
		'[data-cy="consent-completion"]'
	);

export const VideoJoinAsksConsent: Story = {
	name: 'Video · "Beitreten" asks for consent',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'video', onJoin: fn(), closing: null },
	play: async ({ args, canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		expect(consentPanel(canvasElement)).toBeNull();

		await gateOpens(canvasElement);
		await userEvent.click(gate(canvasElement));
		await waitFor(() => expect(consentPanel(canvasElement)).not.toBeNull());
		await expectWaitingRoomLayout(canvasElement);
		expect(args.onJoin).not.toHaveBeenCalled();

		// Without the tick the gate explains instead of joining.
		await userEvent.click(gate(canvasElement));
		await expect(
			await body.findByText(/Ohne Ihre Zustimmung/)
		).toBeInTheDocument();
		expect(args.onJoin).not.toHaveBeenCalled();

		await userEvent.click(body.getByRole('checkbox'));
		await userEvent.click(gate(canvasElement));
		expect(args.onJoin).toHaveBeenCalledTimes(1);
	}
};

export const SignedInSharedCallConsent: Story = {
	name: 'Shared video call · signed in, consent before joining',
	globals: phone390Globals,
	args: {
		...base,
		modality: 'video',
		signedIn: true,
		initialMicOn: false,
		initialCameraOn: false,
		micLevel: 0,
		onJoin: fn(),
		closing: null
	},
	play: async ({ args, canvas, canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await expectWaitingRoomLayout(canvasElement);
		await gateOpens(canvasElement);
		expect(canvas.queryByTestId('call-entry-identity-column')).toBeNull();
		await userEvent.click(gate(canvasElement));
		await waitFor(() => expect(consentPanel(canvasElement)).not.toBeNull());
		expect(args.onJoin).not.toHaveBeenCalled();
		await userEvent.click(body.getByRole('checkbox'));
		await userEvent.click(gate(canvasElement));
		expect(args.onJoin).toHaveBeenCalledTimes(1);
	}
};

export const VideoConsentDeclined: Story = {
	name: 'Video · the round X closes the consent',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		initialConsentOpen: true,
		onJoin: fn()
	},
	play: async ({ args, canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		// Ticked, then declined: the tick goes with the sheet.
		await userEvent.click(body.getByRole('checkbox'));
		await userEvent.click(
			body.getByRole('button', { name: 'Nicht zustimmen' })
		);
		await waitFor(() => expect(consentPanel(canvasElement)).toBeNull());
		expect(args.onJoin).not.toHaveBeenCalled();
		await expectWaitingRoomLayout(canvasElement);

		// Reopened, the sheet asks again instead of joining on the old tick.
		await gateOpens(canvasElement);
		await userEvent.click(gate(canvasElement));
		await waitFor(() => expect(consentPanel(canvasElement)).not.toBeNull());
		await expect(body.getByRole('checkbox')).not.toBeChecked();
		await userEvent.click(gate(canvasElement));
		expect(args.onJoin).not.toHaveBeenCalled();
	}
};

export const AudioConsentPhone: Story = {
	name: 'Audio · phone, consent open',
	globals: phone390Globals,
	args: { ...ready, modality: 'audio', initialConsentOpen: true },
	play: async ({ canvasElement }) => {
		expect(consentPanel(canvasElement)).not.toBeNull();
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const VideoConsentNoAgencyPolicy: Story = {
	name: 'Video · counselling centre without its own policy',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		initialConsentOpen: true,
		consent: {
			html: 'Für diese Beratungsstelle ist derzeit keine eigene Datenschutzerklärung hinterlegt. Wenn Sie fortfahren, nutzen Sie das Angebot auf eigenes Risiko. Mit dem Aktivieren des Kontrollkästchens stimmen Sie den Datenschutzhinweisen und Nutzungsbedingungen dieser Website zu. Diese Website verwendet Cookies.'
		}
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement.ownerDocument.body).findByText(
				/keine eigene Datenschutzerklärung/
			)
		).toBeInTheDocument();
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const VideoConsentOff: Story = {
	name: 'Video · consent switched off',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		consent: false,
		onJoin: fn(),
		closing: null
	},
	play: async ({ args, canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await gateOpens(canvasElement);
		await userEvent.click(gate(canvasElement));
		expect(consentPanel(canvasElement)).toBeNull();
		expect(args.onJoin).toHaveBeenCalledTimes(1);
	}
};

/* ---------- The closing animation (ORISO-Frontend#1737) ---------- */

const closingRoot = (canvasElement: HTMLElement) =>
	canvasElement.ownerDocument.querySelector('[data-closing-animation]');

/**
 * The call itself is not built yet. The room that swaps in marks its main area
 * with `data-closing-focal="call"`; this stand-in does the same when the join
 * runs, so the animation can end on it.
 */
const joinWithStandInCall = () => {
	const call = document.createElement('div');
	call.setAttribute('data-closing-focal', 'call');
	Object.assign(call.style, {
		position: 'fixed',
		left: '20%',
		top: '20%',
		width: '60%',
		height: '40%'
	});
	document.body.appendChild(call);
};
const removeStandInCall = () =>
	document
		.querySelectorAll('[data-closing-focal="call"]')
		.forEach((call) => call.remove());

export const VideoJoinClosesOverTheCall: Story = {
	name: 'Video · "Beitreten" closes the screen, then joins',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		consent: false,
		closing: 'call',
		onJoin: fn(joinWithStandInCall)
	},
	play: async ({ args, canvasElement }) => {
		const doc = canvasElement.ownerDocument;
		const onJoin = args.onJoin as ReturnType<typeof fn>;
		try {
			await expectWaitingRoomLayout(canvasElement);
			await gateOpens(canvasElement);
			await userEvent.click(gate(canvasElement));

			// The red comes first; the room is left only once it covers.
			expect(closingRoot(canvasElement)).not.toBeNull();
			expect(onJoin).not.toHaveBeenCalled();
			await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
			expect(
				closingRoot(canvasElement)?.getAttribute('data-closing-phase')
			).toMatch(/covered|reveal/);

			await waitFor(() => expect(closingRoot(canvasElement)).toBeNull(), {
				timeout: 6000
			});
			// Nothing is left shut, and the gate is back.
			expect(
				[...doc.body.children].filter((el) => el.hasAttribute('inert'))
			).toHaveLength(0);
			await gateOpens(canvasElement);
		} finally {
			removeStandInCall();
		}
	}
};

export const VideoFailedJoinGivesTheRoomBack: Story = {
	name: 'Video · a join that fails gives the room back at once',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		consent: false,
		closing: 'call',
		onJoin: fn(() => false)
	},
	play: async ({ args, canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await gateOpens(canvasElement);
		await userEvent.click(gate(canvasElement));
		await waitFor(() => expect(args.onJoin).toHaveBeenCalledTimes(1));

		// No call arrives, so there is nothing to wait for: the reveal starts at
		// once (the wait for a destination is 1.8 s) and ends on the button.
		await waitFor(
			() =>
				expect(
					closingRoot(canvasElement)?.getAttribute(
						'data-closing-phase'
					)
				).toMatch(/reveal/),
			{ timeout: 1200 }
		);
		await waitFor(() => expect(closingRoot(canvasElement)).toBeNull(), {
			timeout: 6000
		});
		await gateOpens(canvasElement);
	}
};

export const VideoConsentFirstThenCloses: Story = {
	name: 'Video · the consent is asked before anything closes',
	globals: desktop1440Globals,
	args: {
		...ready,
		modality: 'video',
		closing: 'call',
		onJoin: fn(joinWithStandInCall)
	},
	play: async ({ args, canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const onJoin = args.onJoin as ReturnType<typeof fn>;
		try {
			await expectWaitingRoomLayout(canvasElement);
			await gateOpens(canvasElement);
			// "Beitreten" opens the sheet; nothing closes over it.
			await userEvent.click(gate(canvasElement));
			await waitFor(() =>
				expect(consentPanel(canvasElement)).not.toBeNull()
			);
			expect(closingRoot(canvasElement)).toBeNull();

			// Without the tick the gate explains; still nothing closes.
			await userEvent.click(gate(canvasElement));
			await expect(
				await body.findByText(/Ohne Ihre Zustimmung/)
			).toBeInTheDocument();
			expect(closingRoot(canvasElement)).toBeNull();
			expect(onJoin).not.toHaveBeenCalled();

			// Ticked, it closes first and joins when covered.
			await userEvent.click(body.getByRole('checkbox'));
			await userEvent.click(gate(canvasElement));
			expect(closingRoot(canvasElement)).not.toBeNull();
			expect(onJoin).not.toHaveBeenCalled();
			await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
			await waitFor(() => expect(closingRoot(canvasElement)).toBeNull(), {
				timeout: 6000
			});
		} finally {
			removeStandInCall();
		}
	}
};

/* ---------- When the check cannot run ---------- */

export const PermissionDenied: Story = {
	name: 'Blocked · microphone denied',
	globals: desktop1440Globals,
	args: {
		...base,
		modality: 'video',
		micLevel: 0,
		blocker: 'permissionDenied'
	},
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectRetryNotProgress(canvasElement);
	}
};

export const PermissionDeniedPhone: Story = {
	name: 'Blocked · microphone denied, phone',
	globals: phone390Globals,
	args: {
		...base,
		modality: 'audio',
		micLevel: 0,
		blocker: 'permissionDenied'
	},
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

/** #2792: the steps and the retry say the same words, in the page's language. */
export const PermissionDeniedPhoneEnglish: Story = {
	name: 'Blocked · microphone denied, phone, English (#2792)',
	globals: { ...phone390Globals, locale: 'en' },
	args: {
		...base,
		modality: 'audio',
		micLevel: 0,
		blocker: 'permissionDenied'
	},
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		const notice = within(await canvas.findByTestId('call-notice'));
		await expect(
			notice.getByText('Your browser blocked the microphone')
		).toBeVisible();
		await expect(
			notice.getByText('Then choose “Check again”.')
		).toBeVisible();
		await expect(gate(canvasElement)).toHaveTextContent('Check again');
	}
};

export const NoDevice: Story = {
	name: 'Blocked · no microphone',
	globals: desktop1440Globals,
	args: { ...base, modality: 'audio', micLevel: 0, blocker: 'noDevice' },
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expectRetryNotProgress(canvasElement);
	}
};

export const DeviceBusy: Story = {
	name: 'Blocked · microphone busy',
	globals: desktop1440Globals,
	args: { ...base, modality: 'video', micLevel: 0, blocker: 'deviceBusy' },
	play: async ({ canvasElement, canvas }) => {
		await expectWaitingRoomLayout(canvasElement);
		// Busy is not a permission: no hint to unlock the browser.
		const notice = within(canvas.getByTestId('call-notice'));
		await expect(
			notice.getByText('Ihr Mikrofon ist gerade belegt')
		).toBeVisible();
		expect(notice.queryByText(/Schloss/)).toBeNull();
		await expectRetryNotProgress(canvasElement);
	}
};

export const NotOpenYet: Story = {
	name: 'Blocked · room not open yet',
	globals: desktop1440Globals,
	args: { ...base, modality: 'video', micLevel: 0, blocker: 'notOpenYet' },
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const CallEnded: Story = {
	name: 'Blocked · call ended',
	globals: desktop1440Globals,
	args: { ...base, modality: 'video', micLevel: 0, blocker: 'callEnded' },
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const LinkInvalid: Story = {
	name: 'Blocked · link no longer valid',
	globals: desktop1440Globals,
	args: { ...base, modality: 'audio', micLevel: 0, blocker: 'linkInvalid' },
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

/* ---------- Demo and live ---------- */

/** Invented level curve, so the rings can be seen moving. Not a measurement. */
const useDemoVoice = () => {
	const [level, setLevel] = useState(0);
	useEffect(() => {
		const started = Date.now();
		const id = setInterval(() => {
			const t = (Date.now() - started) / 1000;
			const syllables = Math.max(0, Math.sin(t * 9) * Math.sin(t * 1.3));
			setLevel(Math.min(1, syllables * 0.9));
		}, 60);
		return () => clearInterval(id);
	}, []);
	return level;
};

const DemoVoice = (props: CallEntryRoomProps) => (
	<CallEntryRoom {...props} micLevel={useDemoVoice()} />
);

export const AudioDemoSpeaking: Story = {
	name: 'Audio · demo: speaking (invented levels)',
	globals: desktop1440Globals,
	args: { ...ready, modality: 'audio' },
	render: (args) => <DemoVoice {...args} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

const Live = ({
	mediaDevices,
	...props
}: CallEntryRoomProps & { mediaDevices?: MediaDevices }) => {
	const [controls, setControls] = useState<CallDeviceControls>(() => ({
		micOn: props.initialMicOn ?? true,
		cameraOn: props.initialCameraOn ?? true,
		selection: props.initialSelection ?? {}
	}));
	const live = useLiveCallDevices(props.modality, controls, mediaDevices);
	return (
		<CallEntryRoom
			{...props}
			devices={live.devices}
			stream={live.stream}
			micLevel={live.micLevel}
			blocker={live.blocker}
			cameraAvailable={!live.cameraMissing}
			onCameraRetry={live.retry}
			onDeviceStateChange={setControls}
			onBlockerAction={live.retry}
			playTone={undefined}
		/>
	);
};

/**
 * Real devices. In the headless test run nobody answers the permission
 * prompt, so the room stays in whatever state the browser leaves it in
 * (waiting, denied or no device); the layout contract holds in each. The
 * scripted stories below pin the hook's behaviour itself.
 */
export const LiveVideo: Story = {
	name: 'Live devices · video (asks for camera and mic)',
	globals: desktop1440Globals,
	args: { ...base, modality: 'video', micLevel: 0 },
	render: (args) => <Live {...args} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const LiveAudio: Story = {
	name: 'Live devices · audio (asks for the mic)',
	globals: desktop1440Globals,
	args: { ...base, modality: 'audio', micLevel: 0 },
	render: (args) => <Live {...args} />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
	}
};

/** A real, silent microphone track, so the analyser has something to read. */
const silentMicrophone = () =>
	new AudioContext().createMediaStreamDestination().stream;

const scriptedDevices = (
	getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>
) =>
	({
		getUserMedia,
		enumerateDevices: () =>
			Promise.resolve([
				{
					kind: 'audioinput',
					deviceId: 'mic-1',
					label: 'Headset-Mikrofon'
				},
				{
					kind: 'audiooutput',
					deviceId: 'spk-1',
					label: 'Headset'
				}
			] as MediaDeviceInfo[])
	}) as unknown as MediaDevices;

const domError = (name: string) =>
	Promise.reject(Object.assign(new Error(name), { name }));

/** No webcam, a working microphone: the check goes on, camera off. */
let noWebcamAsks = 0;
const noWebcam = scriptedDevices((constraints) => {
	noWebcamAsks += 1;
	return constraints.video
		? domError('NotFoundError')
		: Promise.resolve(silentMicrophone());
});

export const LiveVideoNoWebcam: Story = {
	name: 'Live hook · video without a webcam (scripted devices)',
	globals: desktop1440Globals,
	args: {
		...base,
		modality: 'video',
		micLevel: 0,
		initialPassword: 'Sonnenblume-2026!'
	},
	render: (args) => <Live {...args} mediaDevices={noWebcam} />,
	play: async ({ canvasElement, canvas }) => {
		await expect(
			await canvas.findByTestId('device-switch-microphone')
		).toHaveAccessibleName('Mikrofon: Headset-Mikrofon');
		await expectWaitingRoomLayout(canvasElement);
		await expect(canvas.getByText('Ihre Kamera ist aus')).toBeVisible();
		const camera = canvas.getByRole('button', {
			name: 'Kamera',
			pressed: false
		});
		await expect(camera).toBeVisible();
		// A busy camera frees up without a device change: the switch asks
		// again instead of being dead until a reload.
		await expect(camera).toBeEnabled();
		const asked = noWebcamAsks;
		await userEvent.click(camera);
		await waitFor(() => expect(noWebcamAsks).toBeGreaterThan(asked));
		await expectWaitingRoomLayout(canvasElement);
	}
};

/** Hands out silent microphones and remembers them, to unplug one. */
const unpluggable = () => {
	const given: MediaStream[] = [];
	const media = scriptedDevices(() => {
		const stream = silentMicrophone();
		given.push(stream);
		return Promise.resolve(stream);
	});
	return { media, given };
};

let unplugTarget: ReturnType<typeof unpluggable> | null = null;

const LiveUnplug = (props: CallEntryRoomProps) => {
	const [devices] = useState(unpluggable);
	unplugTarget = devices;
	return <Live {...props} mediaDevices={devices.media} />;
};

export const LiveMicrophoneUnplugged: Story = {
	name: 'Live hook · heard microphone unplugged (scripted devices)',
	globals: desktop1440Globals,
	args: {
		...base,
		modality: 'audio',
		micLevel: 0,
		initialPassword: 'Sonnenblume-2026!',
		initialMicHeard: true
	},
	render: (args) => <LiveUnplug {...args} />,
	play: async ({ canvasElement }) => {
		await waitFor(() => expect(unplugTarget!.given).toHaveLength(1));
		await waitFor(() =>
			expect(gate(canvasElement).getAttribute('data-cy-state')).toBe(
				'ready'
			)
		);
		await expectWaitingRoomLayout(canvasElement);
		// What the browser fires when the device goes away.
		unplugTarget!.given[0]
			.getAudioTracks()[0]
			.dispatchEvent(new Event('ended'));
		// Asked again; the new microphone has not been heard yet.
		await waitFor(() => expect(unplugTarget!.given).toHaveLength(2));
		await waitFor(() =>
			expect(gate(canvasElement).getAttribute('data-cy-state')).toBe(
				'preparing'
			)
		);
		await expectWaitingRoomLayout(canvasElement);
	}
};

/** Denied once, allowed on "Erneut prüfen" (fresh on every render). */
const deniedOnce = () => {
	let asked = 0;
	return scriptedDevices(() =>
		asked++ === 0
			? domError('NotAllowedError')
			: Promise.resolve(silentMicrophone())
	);
};

const LiveDeniedOnce = (props: CallEntryRoomProps) => {
	const [mediaDevices] = useState(deniedOnce);
	return <Live {...props} mediaDevices={mediaDevices} />;
};

export const LiveRetryAfterDenied: Story = {
	name: 'Live hook · "Erneut prüfen" asks again (scripted devices)',
	globals: desktop1440Globals,
	args: { ...base, modality: 'audio', micLevel: 0 },
	render: (args) => <LiveDeniedOnce {...args} />,
	play: async ({ canvasElement, canvas }) => {
		await waitFor(() =>
			expect(gate(canvasElement)).toHaveTextContent('Erneut prüfen')
		);
		await expectWaitingRoomLayout(canvasElement);
		await userEvent.click(gate(canvasElement));
		await expect(await canvas.findByTestId('voice-check')).toBeVisible();
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const AudioGateHint: Story = {
	name: 'Audio · Mikrofonhinweis beim Beitritt',
	globals: phone390Globals,
	args: {
		...base,
		modality: 'audio',
		signedIn: true,
		micLevel: 0,
		onJoin: fn(),
		closing: null
	},
	play: async ({ canvasElement, args }) => {
		const button = gate(canvasElement);
		expect(button).toHaveAttribute('aria-disabled', 'true');
		button.focus();
		await userEvent.keyboard('{Enter}');
		expect(
			await within(button).findByText('Bitte sagen Sie kurz etwas.')
		).toBeVisible();
		expect(button).toHaveTextContent('Fast geschafft!');
		expect(args.onJoin).not.toHaveBeenCalled();
	}
};
export const AudioGateContinue: Story = {
	...AudioGateHint,
	name: 'Audio · mit ausgeschaltetem Mikrofon fortfahren',
	play: async (context) => {
		await AudioGateHint.play!(context);
		const { canvasElement, canvas, args } = context;
		const button = gate(canvasElement);
		await userEvent.click(canvas.getByTestId('toggle-mic'));
		await waitFor(() =>
			expect(button).toHaveAttribute('data-cy-state', 'ready')
		);
		expect(button).not.toHaveTextContent('Fast geschafft!');
		expect(args.onJoin).not.toHaveBeenCalled();
	}
};
