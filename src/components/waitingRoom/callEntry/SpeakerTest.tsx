import * as React from 'react';
import { useEffect, useRef } from 'react';
import { Box, Button, Typography } from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import VolumeOffRoundedIcon from '@mui/icons-material/VolumeOffRounded';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import { useCallEntryCopy } from './callEntryCopy';

export type SpeakerTestState =
	| 'idle'
	| 'playing'
	| 'asking'
	| 'heard'
	| 'notHeard';

const TONE_MS = 1200;

/** The two-note chime; closes the context when it is over. */
const chime = (ctx: AudioContext, resolve: () => void) => {
	const gain = ctx.createGain();
	gain.connect(ctx.destination);
	[659.25, 880].forEach((frequency, index) => {
		const start = ctx.currentTime + index * 0.5;
		const osc = ctx.createOscillator();
		osc.frequency.value = frequency;
		osc.connect(gain);
		gain.gain.setValueAtTime(0.0001, start);
		gain.gain.exponentialRampToValueAtTime(0.2, start + 0.04);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
		osc.start(start);
		osc.stop(start + 0.5);
	});
	setTimeout(() => {
		void ctx.close();
		resolve();
	}, TONE_MS);
};

/** Chrome and Edge can pick the output of an `AudioContext`. */
type SinkAudioContext = AudioContext & {
	setSinkId?: (sinkId: string) => Promise<void>;
};

/**
 * A short two-note chime through the chosen speaker (`setSinkId`), or the
 * default output where the browser cannot choose. Rejects, silently, when
 * the chosen speaker cannot be reached: a tone from another output would
 * make the answer about the wrong device. Safari has no speaker
 * choice at all (#1383), which is why the question afterwards matters more
 * than the picker.
 */
export const playTestTone = (sinkId?: string): Promise<void> =>
	new Promise((resolve, reject) => {
		const Ctx =
			globalThis.AudioContext ??
			(
				globalThis as unknown as {
					webkitAudioContext?: typeof AudioContext;
				}
			).webkitAudioContext;
		if (!Ctx) {
			setTimeout(resolve, TONE_MS);
			return;
		}
		const ctx: SinkAudioContext = new Ctx();
		const routed =
			sinkId && ctx.setSinkId ? ctx.setSinkId(sinkId) : Promise.resolve();
		routed.then(
			() => chime(ctx, resolve),
			(error: unknown) => {
				void ctx.close();
				reject(error);
			}
		);
	});

export interface SpeakerTestProps {
	state: SpeakerTestState;
	onChange: (next: SpeakerTestState) => void;
	/** One line under the video picture; a full card in the voice check. */
	compact?: boolean;
	/**
	 * Something else already shows "heard" (the check on the speaker's
	 * button): the sentence then stays for screen readers only, so the
	 * screen does not say it twice (Frank, 2026-12-07).
	 */
	heardShownElsewhere?: boolean;
	/**
	 * With `heardShownElsewhere`: where the keyboard goes after "Ja", e.g.
	 * the speaker's picker; the sentence stays in the live region for
	 * screen readers (#2842 review).
	 */
	focusAfterHeard?: (
		from: HTMLElement | null
	) => HTMLElement | null | undefined;
	/** The chosen speaker; the tone plays there. */
	sinkId?: string;
	playTone?: (sinkId?: string) => Promise<void>;
}

/**
 * Play a tone, then ask. The browser cannot know whether the person heard
 * it, so the person says so — Element Call has no speaker test (#1383).
 */
export const SpeakerTest = ({
	state,
	onChange,
	compact = false,
	heardShownElsewhere = false,
	focusAfterHeard,
	sinkId,
	playTone = playTestTone
}: SpeakerTestProps) => {
	const copy = useCallEntryCopy();
	// Each tone is one attempt; a newer one, another speaker or leaving
	// makes an older tone's end meaningless.
	const attempt = useRef(0);
	// Where the keyboard goes once the control it was on disappears.
	const focusNext = useRef<'yes' | 'play' | 'heard' | null>(null);
	const yes = useRef<HTMLButtonElement>(null);
	const heard = useRef<HTMLElement>(null);
	const playButton = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		attempt.current += 1;
	}, [sinkId]);
	useEffect(
		() => () => {
			attempt.current += 1;
		},
		[]
	);
	useEffect(() => {
		if (state === 'asking' && focusNext.current === 'yes') {
			yes.current?.focus();
		}
		if (state === 'notHeard' && focusNext.current === 'play') {
			playButton.current?.focus();
		}
		if (state === 'heard' && focusNext.current === 'heard') {
			const visible = heardShownElsewhere
				? focusAfterHeard?.(heard.current)
				: null;
			(visible ?? heard.current)?.focus();
		}
		focusNext.current = null;
	}, [state, heardShownElsewhere, focusAfterHeard]);

	const play = () => {
		const mine = ++attempt.current;
		onChange('playing');
		void playTone(sinkId).then(
			() => {
				if (mine !== attempt.current) return;
				focusNext.current = 'yes';
				onChange('asking');
			},
			// The chosen speaker cannot be reached: say so, like a tone
			// nobody heard ("wählen Sie oben ein anderes Gerät").
			() => {
				if (mine !== attempt.current) return;
				focusNext.current = 'play';
				onChange('notHeard');
			}
		);
	};
	const textSx = {
		fontSize: 14,
		lineHeight: '20px',
		color: registrationMd3.onSurfaceVariant
	};

	let body: React.ReactNode;
	if (state === 'asking') {
		body = (
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					gap: 1,
					flexWrap: 'wrap'
				}}
			>
				<Typography
					sx={{
						...textSx,
						color: registrationMd3.onSurface,
						fontWeight: 600
					}}
				>
					{copy.speakerQuestion}
				</Typography>
				<Button
					ref={yes}
					size="small"
					variant="contained"
					onClick={() => {
						focusNext.current = 'heard';
						onChange('heard');
					}}
				>
					{copy.speakerYes}
				</Button>
				<Button
					size="small"
					variant="outlined"
					onClick={() => {
						focusNext.current = 'play';
						onChange('notHeard');
					}}
				>
					{copy.speakerNo}
				</Button>
			</Box>
		);
	} else if (state === 'heard' && heardShownElsewhere) {
		body = (
			<Typography
				ref={heard}
				tabIndex={-1}
				sx={{
					position: 'absolute',
					width: 1,
					height: 1,
					margin: -1,
					overflow: 'hidden',
					clip: 'rect(0 0 0 0)',
					whiteSpace: 'nowrap'
				}}
			>
				{copy.speakerHeard}
			</Typography>
		);
	} else if (state === 'heard') {
		body = (
			<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
				{/* In the voice check the step's own badge already says it. */}
				{compact && (
					<CheckCircleRoundedIcon
						sx={{
							fontSize: 20,
							color: registrationMd3.primaryText
						}}
					/>
				)}
				{/* Focusable by script only: the keyboard rests on the answer
				    instead of falling back to the top of the page. */}
				<Typography
					ref={heard}
					tabIndex={-1}
					sx={{
						...textSx,
						color: registrationMd3.onSurface,
						outline: 'none'
					}}
				>
					{copy.speakerHeard}
				</Typography>
			</Box>
		);
	} else {
		body = (
			<Box
				sx={{
					display: 'flex',
					alignItems: 'flex-start',
					gap: 1.5,
					flexWrap: 'wrap'
				}}
			>
				<Button
					size="small"
					variant="outlined"
					startIcon={<PlayArrowRoundedIcon />}
					ref={playButton}
					disabled={state === 'playing'}
					onClick={play}
					data-testid="speaker-test"
				>
					{state === 'playing'
						? copy.speakerPlaying
						: copy.speakerTest}
				</Button>
				{state === 'notHeard' && (
					<Box
						sx={{
							display: 'flex',
							gap: 1,
							flex: '1 1 220px',
							minWidth: 0
						}}
					>
						<VolumeOffRoundedIcon
							sx={{ fontSize: 20, color: registrationMd3.error }}
						/>
						<Typography sx={textSx}>
							{copy.speakerNotHeard}
						</Typography>
					</Box>
				)}
			</Box>
		);
	}

	return (
		<Box
			data-testid="speaker-test-row"
			data-state={state}
			aria-live="polite"
			sx={{
				mt:
					state === 'heard' && heardShownElsewhere
						? 0
						: compact
							? 1.5
							: 0
			}}
		>
			{body}
		</Box>
	);
};
