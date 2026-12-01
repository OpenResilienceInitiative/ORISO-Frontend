import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFocusHandOff } from './useFocusHandOff';
import { IncomingCallCard } from '../../components/call/states/IncomingCallCard';
import type { CallParty } from '../../components/call/callParty';
import { UserAvatar } from '../../components/message/UserAvatar';
import { VoicePlayer } from '../../components/voicePlayer/VoicePlayer';
import { ReactComponent as PhoneIcon } from '../../resources/img/icons/call.svg';
import type { PreviewPlayer, PreviewStep } from './usePreviewPlayer';

/**
 * The scenes a perspective preview can play (P0 Übungen). A scene is a list
 * of slow steps and a screen that draws the step with the app's real,
 * props-only views and invented data. Add a scene here, give it an id, and
 * every tour step, practice card or story can open it.
 */
export type PerspectiveSceneId =
	| 'supervisor-video-call'
	| 'supervisor-audio-call'
	| 'supervisor-voice-message'
	| 'asker-video-call';

/** Whose phone the scene shows. */
export type Perspective = 'supervisor' | 'asker';

/** The people a scene names; resolved by the dialog. */
export type SceneNames = {
	/** The practising counsellor. */
	counsellor: string;
	/** The supervisor in practice, e.g. "Robin (Übung)". */
	supervisor: string;
	/** The practice asker, e.g. "Sam Muster (Übung)". */
	asker: string;
};

export interface SceneStep<Id extends string = string> extends PreviewStep<Id> {
	/** What happens on the phone in this step. */
	labelKey: string;
	/**
	 * The demo button of this step: what to tap on the phone to try it. The
	 * phone marks the control (`data-hint`) so it is easy to find.
	 */
	tryKey?: string;
	hint?: string;
}

export interface PerspectiveScene<Id extends string = string> {
	perspective: Perspective;
	steps: readonly SceneStep<Id>[];
	Screen: React.ComponentType<{
		player: PreviewPlayer<Id>;
		names: SceneNames;
	}>;
}

const partyOf = (name: string): CallParty => ({
	name,
	avatar: {
		userId: `practice-preview-${name}`,
		username: `practice-preview-${name}`,
		displayName: name,
		choice: { kind: 'initials' }
	}
});

const AppBar = ({ title }: { title: string }) => (
	<div className="practicePreview__appBar">{title}</div>
);

const ChatRow = ({ name, line }: { name: string; line: string }) => (
	<div className="practicePreview__chatRow">
		<UserAvatar {...partyOf(name).avatar} size={36} />
		<span className="practicePreview__chatText">
			<strong>{name}</strong>
			<span>{line}</span>
		</span>
	</div>
);

const useElapsed = (running: boolean) => {
	const [seconds, setSeconds] = useState(0);
	// Each new call counts from zero.
	const [wasRunning, setWasRunning] = useState(running);
	if (wasRunning !== running) {
		setWasRunning(running);
		if (running) setSeconds(0);
	}
	useEffect(() => {
		if (!running) return undefined;
		const timer = window.setInterval(
			() => setSeconds((value) => value + 1),
			1000
		);
		return () => window.clearInterval(timer);
	}, [running]);
	return `00:${String(seconds).padStart(2, '0')}`;
};

type CallStepId = 'idle' | 'ringing' | 'connected' | 'ended';

const CALL_STEPS: readonly SceneStep<CallStepId>[] = [
	{ id: 'idle', durationMs: 2500, labelKey: 'practice.preview.step.idle' },
	{
		id: 'ringing',
		durationMs: 6000,
		labelKey: 'practice.preview.step.ringing',
		tryKey: 'practice.preview.try.answer',
		hint: 'answer'
	},
	{
		id: 'connected',
		durationMs: 6000,
		labelKey: 'practice.preview.step.connected',
		tryKey: 'practice.preview.try.hangUp',
		hint: 'hangup'
	},
	{ id: 'ended', durationMs: 0, labelKey: 'practice.preview.step.ended' }
];

/** One call screen, drawn for whoever holds the phone. */
const callScreen = ({
	isVideo,
	caller,
	appTitleKey,
	lineKey
}: {
	isVideo: boolean;
	caller: (names: SceneNames) => string;
	appTitleKey: string;
	lineKey: string;
}): PerspectiveScene<CallStepId>['Screen'] => {
	const CallScreen: PerspectiveScene<CallStepId>['Screen'] = ({
		player,
		names
	}) => {
		const { t } = useTranslation();
		const step = player.step.id;
		const elapsed = useElapsed(step === 'connected');
		const callerName = caller(names);
		const party = partyOf(callerName);
		const { handOff, landing } = useFocusHandOff();
		return (
			// The call surfaces' tokens and button styles live on this class.
			<div className="call-surface-layer practicePreview__layer">
				<AppBar title={t(appTitleKey)} />
				<ChatRow name={callerName} line={t(lineKey, names)} />
				{step === 'ringing' && (
					<IncomingCallCard
						inline
						caller={party}
						isVideo={isVideo}
						onAnswer={() => {
							handOff();
							player.goTo('connected');
						}}
						onDecline={() => player.goTo('ended')}
					/>
				)}
				{step === 'connected' && (
					<div
						className="practicePreview__stage"
						data-video={isVideo ? 'true' : undefined}
					>
						<UserAvatar {...party.avatar} size={96} />
						<strong>{callerName}</strong>
						<span>{elapsed}</span>
						<button
							ref={landing}
							type="button"
							className="call-fab call-fab--hangup"
							aria-label={t('practice.preview.hangUp')}
							onClick={() => player.goTo('ended')}
						>
							<PhoneIcon aria-hidden="true" />
						</button>
					</div>
				)}
				{step === 'ended' && (
					<output className="practicePreview__toast">
						{t('practice.preview.callEnded')}
					</output>
				)}
			</div>
		);
	};
	return CallScreen;
};

type VoiceStepId = 'idle' | 'notified' | 'opened';

const VOICE_STEPS: readonly SceneStep<VoiceStepId>[] = [
	{ id: 'idle', durationMs: 2500, labelKey: 'practice.preview.step.idle' },
	{
		id: 'notified',
		durationMs: 5000,
		labelKey: 'practice.preview.step.notified',
		tryKey: 'practice.preview.try.notice',
		hint: 'notice'
	},
	{
		id: 'opened',
		durationMs: 0,
		labelKey: 'practice.preview.step.opened',
		tryKey: 'practice.preview.try.play',
		hint: 'play'
	}
];

const VoiceScreen: PerspectiveScene<VoiceStepId>['Screen'] = ({
	player,
	names
}) => {
	const { t } = useTranslation();
	const step = player.step.id;
	const { handOff, landing } = useFocusHandOff();
	return (
		<>
			<AppBar
				title={
					step === 'opened'
						? names.counsellor
						: t('practice.preview.appTitle.supervision')
				}
			/>
			{step !== 'opened' && (
				<ChatRow
					name={names.counsellor}
					line={t('practice.preview.line.supervision', names)}
				/>
			)}
			{step === 'notified' && (
				<button
					type="button"
					className="practicePreview__notice"
					onClick={() => {
						handOff();
						player.goTo('opened');
					}}
				>
					<strong>{names.counsellor}</strong>
					<span>{t('practice.preview.voiceNotice')}</span>
				</button>
			)}
			{step === 'opened' && (
				<div className="practicePreview__thread" ref={landing}>
					<VoicePlayer
						bubble="incoming"
						src={demoVoiceSource()}
						durationSec={DEMO_VOICE_SECONDS}
						sender={names.counsellor}
						sentAt={t('practice.preview.justNow')}
						showMeta
					/>
				</div>
			)}
		</>
	);
};

const DEMO_VOICE_SECONDS = 12;

/**
 * A local, silent recording of the demo's length, so Play in the preview
 * really plays and its bar moves. Made in memory as a data URL: no request,
 * no file, nothing to release. Built once, on first use.
 */
const silentWavUrl = (seconds: number): string => {
	const rate = 8000;
	const samples = rate * seconds;
	const bytes = new Uint8Array(44 + samples);
	const view = new DataView(bytes.buffer);
	const text = (offset: number, value: string) =>
		[...value].forEach((char, i) =>
			view.setUint8(offset + i, char.charCodeAt(0))
		);
	text(0, 'RIFF');
	view.setUint32(4, 36 + samples, true);
	text(8, 'WAVE');
	text(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true); // PCM
	view.setUint16(22, 1, true); // mono
	view.setUint32(24, rate, true);
	view.setUint32(28, rate, true); // byte rate, 8-bit mono
	view.setUint16(32, 1, true);
	view.setUint16(34, 8, true);
	text(36, 'data');
	view.setUint32(40, samples, true);
	bytes.fill(128, 44); // 8-bit silence
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return `data:audio/wav;base64,${btoa(binary)}`;
};

/** One scene or several, as a list. */
export const sceneList = (
	scene: PerspectiveSceneId | readonly PerspectiveSceneId[]
): readonly PerspectiveSceneId[] => [scene].flat();

let demoVoiceUrl: string | undefined;
const demoVoiceSource = (): string =>
	(demoVoiceUrl ??= silentWavUrl(DEMO_VOICE_SECONDS));

const supervisorCall = (isVideo: boolean): PerspectiveScene<CallStepId> => ({
	perspective: 'supervisor',
	steps: CALL_STEPS,
	Screen: callScreen({
		isVideo,
		caller: (names) => names.counsellor,
		appTitleKey: 'practice.preview.appTitle.supervision',
		lineKey: 'practice.preview.line.supervision'
	})
});

export const PERSPECTIVE_SCENES: Record<
	PerspectiveSceneId,
	PerspectiveScene<CallStepId> | PerspectiveScene<VoiceStepId>
> = {
	'supervisor-video-call': supervisorCall(true),
	'supervisor-audio-call': supervisorCall(false),
	'supervisor-voice-message': {
		perspective: 'supervisor',
		steps: VOICE_STEPS,
		Screen: VoiceScreen
	},
	'asker-video-call': {
		perspective: 'asker',
		steps: CALL_STEPS,
		Screen: callScreen({
			isVideo: true,
			caller: (names) => names.counsellor,
			appTitleKey: 'practice.preview.appTitle.asker',
			lineKey: 'practice.preview.line.asker'
		})
	}
};
