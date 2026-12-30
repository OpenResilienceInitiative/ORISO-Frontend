import * as React from 'react';
import { Box, Button, Typography } from '@mui/material';
import MicNoneRoundedIcon from '@mui/icons-material/MicNoneRounded';
import MeetingRoomRoundedIcon from '@mui/icons-material/MeetingRoomRounded';
import VerifiedUserRoundedIcon from '@mui/icons-material/VerifiedUserRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import MicOffRoundedIcon from '@mui/icons-material/MicOffRounded';
import { ConsentCompletionPanel } from '../../registration/consentCompletion/ConsentCompletionPanel';
import { registrationMd3 as color } from '../../registration/registrationDesign/registrationDesign';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { HandoverGateButton } from './HandoverGateButton';

const meta = {
	title: 'Molecules/HandoverGateButton',
	component: HandoverGateButton,
	args: { label: 'Der Gruppe beitreten', onEnter: fn() },
	parameters: { layout: 'padded' }
} satisfies Meta<typeof HandoverGateButton>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Incomplete: Story = {
	args: {
		state: 'incomplete',
		status: 'Bitte bestätigen Sie den Datenschutz.'
	}
};
export const Ready: Story = {
	args: { state: 'ready', status: 'Bereit zum Beitritt als Gast' },
	play: async ({ canvas, args }) => {
		await userEvent.click(canvas.getByRole('button'));
		expect(args.onEnter).toHaveBeenCalledTimes(1);
	}
};
export const SigningIn: Story = {
	args: {
		state: 'entering',
		label: 'Anmeldung läuft …',
		status: 'Ihre Anfrage wird gesendet.'
	}
};
export const Waiting: Story = {
	args: {
		state: 'waiting',
		label: 'Warten auf Einlass',
		status: 'Die Gruppenleitung lässt Sie ein.'
	}
};
export const Retry: Story = {
	args: {
		state: 'retry',
		label: 'Erneut versuchen',
		status: 'Anmeldung fehlgeschlagen.'
	}
};

const steps = [
	{
		label: 'Bot-Prüfung läuft',
		icon: <VerifiedUserRoundedIcon fontSize="small" />
	},
	{
		label: 'Identität wird bestätigt',
		icon: <BadgeRoundedIcon fontSize="small" />
	},
	{
		label: 'Gruppenraum wird vorbereitet',
		icon: <MeetingRoomRoundedIcon fontSize="small" />
	}
];
const checksAt = (step: number) =>
	steps.map((check, index) => ({ ...check, complete: index < step }));
export const Checks: Story = {
	name: 'Prüfschritte · Anmeldung',
	args: {
		state: 'verifying',
		label: 'Anmeldung läuft …',
		checks: checksAt(1)
	}
};

const events = [
	'Bot-Prüfung bestanden',
	'Identität bestätigt',
	'Raum vorbereitet',
	'Einlass gewährt'
];
/** The operator supplies events below the preview. Neither time nor a click
 * on the gate can complete a check or grant admission. */
const AdmissionDemo = ({ acceptedBefore }: { acceptedBefore: boolean }) => {
	const [heard, setHeard] = React.useState(false);
	const [step, setStep] = React.useState(0);
	const [accepted, setAccepted] = React.useState(false);
	const [muted, setMuted] = React.useState(false);
	const needsVoice = !heard && !muted;
	const [joined, setJoined] = React.useState(false);
	const checkbox = React.useRef<HTMLInputElement>(null);
	const admitted = step === events.length;
	const waiting = step === steps.length;
	const needsConsent = admitted && !acceptedBefore && !accepted;
	const state =
		needsVoice || needsConsent
			? 'incomplete'
			: admitted
				? 'ready'
				: waiting
					? 'waiting'
					: 'verifying';
	const status = needsVoice
		? 'Bitte testen Sie Ihr Mikrofon.'
		: needsConsent
			? 'Bitte stimmen Sie den Gruppenregeln zu.'
			: admitted
				? 'Sie können jetzt beitreten.'
				: waiting
					? 'Die Gruppenleitung entscheidet über den Einlass.'
					: undefined;
	const reset = () => {
		setStep(0);
		setHeard(false);
		setAccepted(false);
		setMuted(false);
		setJoined(false);
	};
	return (
		<Box sx={{ maxWidth: 600, mx: 'auto', color: color.onSurface, py: 2 }}>
			<Typography component="h1" sx={{ fontSize: 24, fontWeight: 700 }}>
				Der Gruppe beitreten
			</Typography>
			<Box
				sx={{ my: 3, display: 'flex', gap: 1.5, alignItems: 'center' }}
			>
				{muted ? (
					<MicOffRoundedIcon />
				) : (
					<MicNoneRoundedIcon
						sx={{
							color: heard ? color.primaryText : color.secondary
						}}
					/>
				)}
				<Box>
					<Typography fontWeight={600}>Mikrofon</Typography>
					<Typography
						sx={{ fontSize: 14, color: color.onSurfaceVariant }}
					>
						{muted
							? 'Stummgeschaltet'
							: heard
								? 'Stimme erkannt'
								: 'Noch kein Ton erkannt'}
					</Typography>
				</Box>
			</Box>
			<Box sx={{ mt: 3 }}>
				{admitted && !acceptedBefore && !joined && (
					<ConsentCompletionPanel
						ariaLabel="Gruppenregeln"
						checked={accepted}
						inputRef={checkbox}
						onChange={() => {
							setAccepted(!accepted);
						}}
						label="Ich stimme den Gruppenregeln zu."
					/>
				)}
				{joined ? (
					<Typography role="status" fontWeight={700}>
						Sie sind der Gruppe beigetreten.
					</Typography>
				) : (
					<HandoverGateButton
						state={state}
						label={
							admitted
								? 'Jetzt teilnehmen'
								: waiting
									? 'Bitte warten'
									: !needsVoice
										? 'Anmeldung läuft …'
										: 'Der Gruppe beitreten'
						}
						status={status}
						checks={checksAt(step)}
						promptFor={
							needsVoice
								? 'microphone'
								: needsConsent
									? 'consent'
									: undefined
						}
						onClosedPress={() => {
							if (needsConsent) checkbox.current?.focus();
						}}
						onEnter={() => setJoined(true)}
					/>
				)}
			</Box>
			<Box
				sx={{
					mt: 5,
					borderTop: '1px solid var(--m3-outline-variant)',
					pt: 2
				}}
			>
				<Typography
					sx={{ fontSize: 13, color: color.onSurfaceVariant }}
				>
					Storybook ·{' '}
					{acceptedBefore
						? 'Zustimmung liegt vor'
						: 'Zustimmung erforderlich'}
				</Typography>
				<Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
					{!admitted && (
						<Button
							variant="outlined"
							sx={{
								textTransform: 'none',
								color: color.primaryText,
								borderColor: color.outline
							}}
							onClick={() => {
								if (needsVoice) setHeard(true);
								else setStep(step + 1);
							}}
						>
							{needsVoice ? 'Stimme simulieren' : events[step]}
						</Button>
					)}
					{needsVoice && (
						<Button
							startIcon={<MicOffRoundedIcon />}
							sx={{
								textTransform: 'none',
								color: color.onSurface
							}}
							onClick={() => setMuted(true)}
						>
							Mikrofon ausschalten
						</Button>
					)}
					<Button
						sx={{
							textTransform: 'none',
							color: color.onSurfaceVariant
						}}
						onClick={reset}
					>
						Zurücksetzen
					</Button>
				</Box>
			</Box>
		</Box>
	);
};

export const Admission: Story = {
	name: 'Einlass · Zustimmung erforderlich',
	args: { state: 'incomplete' },
	render: () => <AdmissionDemo acceptedBefore={false} />
};
export const AdmissionAccepted: Story = {
	name: 'Einlass · bereits zugestimmt',
	args: { state: 'incomplete' },
	render: () => <AdmissionDemo acceptedBefore />
};

export const KeyboardGuidance: Story = {
	name: 'Fast geschafft · Tastaturfokus',
	args: { state: 'incomplete' },
	render: () => <AdmissionDemo acceptedBefore />,
	play: async ({ canvas }) => {
		const gate = canvas.getByRole('button', {
			name: 'Der Gruppe beitreten'
		});
		const before = gate.getBoundingClientRect();
		await userEvent.tab();
		await expect(gate).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect(gate).toHaveAccessibleName('Fast geschafft!');
		const style = getComputedStyle(gate);
		await expect(style.outlineStyle).toBe('solid');
		await expect(style.outlineWidth).toBe('2px');
		await expect(style.outlineOffset).toBe('4px');
		await expect(style.boxShadow).toBe('none');
		await expect(gate.getBoundingClientRect().top).toBe(before.top);
	}
};
