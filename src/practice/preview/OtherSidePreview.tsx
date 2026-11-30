import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ReplayIcon from '@mui/icons-material/Replay';
import { IncomingCallCard } from '../../components/call/states/IncomingCallCard';
import type { CallParty } from '../../components/call/callParty';
import { UserAvatar } from '../../components/message/UserAvatar';
import { VoicePlayer } from '../../components/voicePlayer/VoicePlayer';
import { ReactComponent as PhoneIcon } from '../../resources/img/icons/call.svg';
import { PhoneFrame } from './PhoneFrame';
import {
	type PreviewPlayer,
	type PreviewStep,
	usePreviewPlayer
} from './usePreviewPlayer';
import './practicePreview.styles.scss';

/** What the counsellor pressed; `circle` has no preview yet. */
export type OtherSideKind = 'video' | 'audio' | 'voice';

export interface OtherSidePreviewProps {
	kind: OtherSideKind;
	/** The practising counsellor, as the other side sees them. */
	callerName: string;
	/** Whose phone is shown, e.g. "Robin (Übung)". */
	otherSideName: string;
	/** Off in tests and stories that want to step by hand. */
	autoplay?: boolean;
}

type CallStepId = 'idle' | 'ringing' | 'connected' | 'ended';
type VoiceStepId = 'idle' | 'notified' | 'opened';

const CALL_STEPS: readonly PreviewStep<CallStepId>[] = [
	{ id: 'idle', durationMs: 2000 },
	{ id: 'ringing', durationMs: 5000 },
	{ id: 'connected', durationMs: 5000 },
	{ id: 'ended', durationMs: 0 }
];

const VOICE_STEPS: readonly PreviewStep<VoiceStepId>[] = [
	{ id: 'idle', durationMs: 2000 },
	{ id: 'notified', durationMs: 3500 },
	{ id: 'opened', durationMs: 0 }
];

/** The only controls on the phone that react: answer, decline, hang up. */
const CALL_ALLOW = [
	'.call-fab--answer',
	'.call-fab--hangup',
	'[data-preview-action]'
] as const;
const VOICE_ALLOW = ['[data-preview-action]'] as const;

const counsellorParty = (name: string): CallParty => ({
	name,
	avatar: {
		userId: 'practice-preview-counsellor',
		username: 'practice-preview-counsellor',
		displayName: name,
		choice: { kind: 'initials' }
	}
});

const AppBar = ({ title }: { title: string }) => (
	<div className="practicePreview__appBar" aria-hidden="true">
		{title}
	</div>
);

const ChatRow = ({ name, line }: { name: string; line: string }) => (
	<div className="practicePreview__chatRow">
		<UserAvatar {...counsellorParty(name).avatar} size={36} />
		<span className="practicePreview__chatText">
			<strong>{name}</strong>
			<span>{line}</span>
		</span>
	</div>
);

const useElapsed = (running: boolean) => {
	const [seconds, setSeconds] = useState(0);
	useEffect(() => {
		if (!running) return undefined;
		setSeconds(0);
		const timer = window.setInterval(
			() => setSeconds((value) => value + 1),
			1000
		);
		return () => window.clearInterval(timer);
	}, [running]);
	return `00:${String(seconds).padStart(2, '0')}`;
};

const CallScreen = ({
	player,
	isVideo,
	callerName
}: {
	player: PreviewPlayer<CallStepId>;
	isVideo: boolean;
	callerName: string;
}) => {
	const { t } = useTranslation();
	const step = player.step.id;
	const elapsed = useElapsed(step === 'connected');
	const caller = counsellorParty(callerName);
	return (
		// The call surfaces' own tokens and button styles live on this class.
		<div className="call-surface-layer practicePreview__layer">
			<AppBar title={t('practice.preview.appTitle')} />
			<ChatRow
				name={callerName}
				line={t('practice.preview.supervisionLine')}
			/>
			{step === 'ringing' && (
				<IncomingCallCard
					inline
					caller={caller}
					isVideo={isVideo}
					onAnswer={() => player.goTo('connected')}
					onDecline={() => player.goTo('ended')}
				/>
			)}
			{step === 'connected' && (
				<div
					className="practicePreview__stage"
					data-video={isVideo ? 'true' : undefined}
				>
					<UserAvatar {...caller.avatar} size={96} />
					<strong>{callerName}</strong>
					<span>{elapsed}</span>
					<button
						type="button"
						className="call-fab call-fab--hangup"
						aria-label={t('practice.preview.hangUp')}
						data-preview-action=""
						onClick={() => player.goTo('ended')}
					>
						<PhoneIcon aria-hidden="true" />
					</button>
				</div>
			)}
			{step === 'ended' && (
				<p className="practicePreview__toast" role="status">
					{t('practice.preview.callEnded')}
				</p>
			)}
		</div>
	);
};

const VoiceScreen = ({
	player,
	callerName
}: {
	player: PreviewPlayer<VoiceStepId>;
	callerName: string;
}) => {
	const { t } = useTranslation();
	const step = player.step.id;
	return (
		<>
			<AppBar
				title={
					step === 'opened'
						? callerName
						: t('practice.preview.appTitle')
				}
			/>
			{step !== 'opened' && (
				<ChatRow
					name={callerName}
					line={t('practice.preview.supervisionLine')}
				/>
			)}
			{step === 'notified' && (
				<button
					type="button"
					className="practicePreview__notice"
					data-preview-action=""
					onClick={() => player.goTo('opened')}
				>
					<strong>{callerName}</strong>
					<span>{t('practice.preview.voiceNotice')}</span>
				</button>
			)}
			{step === 'opened' && (
				<div className="practicePreview__thread">
					<VoicePlayer
						bubble="incoming"
						durationSec={12}
						sender={callerName}
						sentAt={t('practice.preview.justNow')}
						showMeta
					/>
				</div>
			)}
		</>
	);
};

const Controls = <Id extends string>({
	player
}: {
	player: PreviewPlayer<Id>;
}) => {
	const { t } = useTranslation();
	return (
		<div className="practicePreview__controls">
			<button
				type="button"
				className="practicePreview__control"
				onClick={player.playing ? player.pause : player.play}
				aria-label={t(
					player.playing
						? 'practice.preview.pause'
						: player.isLast
							? 'practice.preview.replay'
							: 'practice.preview.play'
				)}
				data-testid="practice-preview-play"
			>
				{player.playing ? (
					<PauseIcon />
				) : player.isLast ? (
					<ReplayIcon />
				) : (
					<PlayArrowIcon />
				)}
			</button>
			<ol className="practicePreview__dots" aria-hidden="true">
				{player.steps.map((step, index) => (
					<li
						key={step.id}
						data-current={
							index === player.index ? 'true' : undefined
						}
					/>
				))}
			</ol>
			<button
				type="button"
				className="practicePreview__control practicePreview__speed"
				aria-pressed={player.speed === 2}
				aria-label={t('practice.preview.speed')}
				onClick={() => player.setSpeed(player.speed === 1 ? 2 : 1)}
				data-testid="practice-preview-speed"
			>
				{player.speed}×
			</button>
		</div>
	);
};

const CallPreview = ({
	isVideo,
	callerName,
	otherSideName,
	autoplay
}: Omit<OtherSidePreviewProps, 'kind'> & { isVideo: boolean }) => {
	const { t } = useTranslation();
	const player = usePreviewPlayer(CALL_STEPS, { autoplay });
	return (
		<>
			<PhoneFrame
				label={t('practice.preview.phoneOf', { name: otherSideName })}
				allow={CALL_ALLOW}
			>
				<CallScreen
					player={player}
					isVideo={isVideo}
					callerName={callerName}
				/>
			</PhoneFrame>
			<Controls player={player} />
		</>
	);
};

const VoicePreview = ({
	callerName,
	otherSideName,
	autoplay
}: Omit<OtherSidePreviewProps, 'kind'>) => {
	const { t } = useTranslation();
	const player = usePreviewPlayer(VOICE_STEPS, { autoplay });
	return (
		<>
			<PhoneFrame
				label={t('practice.preview.phoneOf', { name: otherSideName })}
				allow={VOICE_ALLOW}
			>
				<VoiceScreen player={player} callerName={callerName} />
			</PhoneFrame>
			<Controls player={player} />
		</>
	);
};

/**
 * "So sieht es die andere Seite" (P0 Übungen): the other person's phone,
 * drawn with the app's real, props-only views and invented data, played step
 * by step. It holds no service, no call manager, no Matrix client and makes
 * no request; inside the phone only the demo buttons react (`PhoneFrame`).
 */
export const OtherSidePreview = ({ kind, ...props }: OtherSidePreviewProps) => {
	// Opened inside a scrolling dialog: bring the whole phone into view.
	const scrollIntoView = useCallback((node: HTMLDivElement | null) => {
		node?.scrollIntoView?.({ block: 'nearest' });
	}, []);
	return (
		<div
			ref={scrollIntoView}
			className="practicePreview"
			data-testid="practice-other-side-preview"
		>
			{kind === 'voice' ? (
				<VoicePreview {...props} />
			) : (
				<CallPreview {...props} isVideo={kind === 'video'} />
			)}
		</div>
	);
};
