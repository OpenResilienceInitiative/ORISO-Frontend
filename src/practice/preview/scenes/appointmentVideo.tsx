import * as React from 'react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import CallOutlinedIcon from '@mui/icons-material/CallOutlined';
import { IncomingCallCard } from '../../../components/call/states/IncomingCallCard';
import { AskerCallInfoDialog } from '../../../components/call/askerCallInfo/AskerCallInfoDialog';
import { AppointmentNoticeMessage } from '../../../components/message/AppointmentNoticeMessage';
import { CallTimelineSystemMessage } from '../../../components/message/CallTimelineSystemMessage';
import { KnockWaitDialog } from '../../../components/knockWaitDialog/KnockWaitDialog';
import { AppointmentPennant } from '../../../components/sessionsList/timeline/AppointmentPennant';
import { normalizeTimelineLocale } from '../../../components/sessionsList/futureTimelineTime';
import type { FutureEntry } from '../../../components/sessionsList/timeline/timelineModel';
import { UpcomingAppointmentClock } from '../../../components/sessionsListItem/UpcomingAppointmentClock';
import { UserAvatar } from '../../../components/message/UserAvatar';
import { ReactComponent as PhoneIcon } from '../../../resources/img/icons/call.svg';
import { AppBar, partyOf, useElapsed } from '../sceneParts';
import type {
	PerspectiveScene,
	SceneNames,
	SceneStep
} from '../perspectiveScenes';

/**
 * "Termin mit Videocall" from the advice seeker's phone (P0 Übungen). Three
 * scenes, switchable in one dialog: the appointment and the call, joining
 * from the chat's call card, and a moved or cancelled appointment. Every
 * view is the app's own props-only component with invented data; dialogs
 * open on the phone (`M3DialogContainerContext`).
 */

const K = 'practice.preview.appointment';

// The pennant's own `role` prop (whose view), not an ARIA role.
const ASKER_PENNANT = { role: 'asker' } as const;

/** Tomorrow 10:00–11:00: always in the future, whenever the demo plays. */
const demoSlot = () => {
	const start = new Date();
	start.setDate(start.getDate() + 1);
	start.setHours(10, 0, 0, 0);
	const end = new Date(start.getTime() + 60 * 60 * 1000);
	return { start, end };
};

const useSlot = () => useMemo(() => demoSlot(), []);

// `de@informal` is the app's language, not a BCP-47 locale: Intl would throw.
const formatLocale = (i18n: { resolvedLanguage?: string; language: string }) =>
	normalizeTimelineLocale(i18n.resolvedLanguage, i18n.language);

const timeOf = (date: Date, locale: string) =>
	new Intl.DateTimeFormat(locale, {
		hour: '2-digit',
		minute: '2-digit'
	}).format(date);

const dateOf = (date: Date, locale: string) =>
	new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	}).format(date);

/** The asker's conversation with the counsellor: header, pennant, thread. */
const Conversation = ({
	names,
	slot,
	onCall,
	showPennant = true,
	children
}: {
	names: SceneNames;
	slot: { start: Date; end: Date };
	onCall?: () => void;
	showPennant?: boolean;
	children?: React.ReactNode;
}) => {
	const { t } = useTranslation();
	const party = partyOf(names.counsellor);
	const entry: FutureEntry = {
		key: 'practice-preview-appointment',
		kind: 'one-to-one',
		title: names.counsellor,
		start: slot.start,
		end: slot.end,
		modality: 'video',
		canDuplicate: false
	};
	return (
		<>
			<div className="practicePreview__chatHeader">
				<UserAvatar {...party.avatar} size={32} />
				<strong>{names.counsellor}</strong>
				<button
					type="button"
					className="practicePreview__headerCall"
					aria-label={t(`${K}.callButton`)}
					onClick={onCall}
				>
					<CallOutlinedIcon fontSize="small" aria-hidden="true" />
				</button>
			</div>
			{showPennant && (
				<div className="practicePreview__pennant">
					<AppointmentPennant entry={entry} {...ASKER_PENNANT} />
				</div>
			)}
			<div className="practicePreview__thread">{children}</div>
		</>
	);
};

const CallStage = ({
	onHangUp,
	names
}: {
	onHangUp: () => void;
	names: SceneNames;
}) => {
	const { t } = useTranslation();
	const elapsed = useElapsed(true);
	const party = partyOf(names.counsellor);
	return (
		<div className="call-surface-layer practicePreview__layer">
			<div className="practicePreview__stage" data-video="true">
				<UserAvatar {...party.avatar} size={96} />
				<strong>{names.counsellor}</strong>
				<span>{elapsed}</span>
				<button
					type="button"
					className="call-fab call-fab--hangup"
					aria-label={t('practice.preview.hangUp')}
					onClick={onHangUp}
				>
					<PhoneIcon aria-hidden="true" />
				</button>
			</div>
		</div>
	);
};

const CallCard = ({
	state,
	names,
	slot,
	onJoin
}: {
	state: 'running' | 'ended' | 'missed';
	names: SceneNames;
	slot: { start: Date };
	onJoin?: () => void;
}) => {
	const { t, i18n } = useTranslation();
	const locale = formatLocale(i18n);
	const callLabel = t('message.callLifecycle.type.video');
	const base = t(`message.callLifecycle.description.${state}`, {
		start: timeOf(slot.start, locale)
	});
	return (
		<CallTimelineSystemMessage
			state={state}
			callType="video"
			callLabel={callLabel}
			headline={callLabel}
			statusLabel={t(`message.callLifecycle.state.${state}`)}
			description={`${base} ${t('message.callLifecycle.startedBy', {
				name: names.counsellor
			})}`}
			durationLabel={
				state === 'ended'
					? t('videoCall.timeline.duration', { duration: '32:10' })
					: undefined
			}
			timeLabel={
				state === 'missed' ? timeOf(slot.start, locale) : undefined
			}
			actionLabel={
				state === 'running' ? t('videoCall.timeline.join') : undefined
			}
			onAction={state === 'running' ? onJoin : undefined}
		/>
	);
};

/* ---------- 1. The appointment and the call ---------- */

type BookedStepId =
	| 'list'
	| 'notice'
	| 'callInfo'
	| 'day'
	| 'ringing'
	| 'connected'
	| 'ended';

const BOOKED_STEPS: readonly SceneStep<BookedStepId>[] = [
	{
		id: 'list',
		durationMs: 4000,
		labelKey: `${K}.step.list`,
		tryKey: `${K}.try.list`,
		hint: 'conversation'
	},
	{
		id: 'notice',
		durationMs: 6000,
		labelKey: `${K}.step.notice`,
		tryKey: `${K}.try.notice`,
		hint: 'callInfo'
	},
	{
		id: 'callInfo',
		durationMs: 6000,
		labelKey: `${K}.step.callInfo`,
		tryKey: `${K}.try.callInfo`
	},
	{ id: 'day', durationMs: 3500, labelKey: `${K}.step.day` },
	{
		id: 'ringing',
		durationMs: 6000,
		labelKey: `${K}.step.ringing`,
		tryKey: 'practice.preview.try.answer',
		hint: 'answer'
	},
	{
		id: 'connected',
		durationMs: 6000,
		labelKey: `${K}.step.connected`,
		tryKey: 'practice.preview.try.hangUp',
		hint: 'hangup'
	},
	{ id: 'ended', durationMs: 0, labelKey: `${K}.step.ended` }
];

const BookedScreen: PerspectiveScene<BookedStepId>['Screen'] = ({
	player,
	names
}) => {
	const { t, i18n } = useTranslation();
	const slot = useSlot();
	const step = player.step.id;
	const when = dateOf(slot.start, formatLocale(i18n));

	if (step === 'list') {
		return (
			<>
				<AppBar title={t('practice.preview.appTitle.asker')} />
				<button
					type="button"
					className="practicePreview__chatRow practicePreview__chatRow--button"
					onClick={() => player.goTo('notice')}
				>
					<span className="practicePreview__avatarWithClock">
						<UserAvatar
							{...partyOf(names.counsellor).avatar}
							size={36}
						/>
						<UpcomingAppointmentClock
							label={t(`${K}.nextAt`, { date: when })}
							modality="video"
							overlay
						/>
					</span>
					<span className="practicePreview__chatText">
						<strong>{names.counsellor}</strong>
						<span>
							{t(
								'sessionList.timeline.appointment.notice.created',
								{
									date: when
								}
							)}
						</span>
					</span>
				</button>
			</>
		);
	}
	if (step === 'connected') {
		return (
			<CallStage onHangUp={() => player.goTo('ended')} names={names} />
		);
	}
	return (
		<Conversation
			names={names}
			slot={slot}
			onCall={() => player.goTo('callInfo')}
		>
			<AppointmentNoticeMessage
				notice={{ kind: 'created', slot }}
				byName={names.counsellor}
				timestamp={t('practice.preview.justNow')}
				actions={['openCalendar']}
				onOpenCalendar={() => undefined}
			/>
			{step === 'ended' && (
				<CallCard state="ended" names={names} slot={slot} />
			)}
			{step === 'ringing' && (
				<div className="call-surface-layer practicePreview__layer">
					<IncomingCallCard
						inline
						caller={partyOf(names.counsellor)}
						isVideo
						onAnswer={() => player.goTo('connected')}
						onDecline={() => player.goTo('ended')}
					/>
				</div>
			)}
			<AskerCallInfoDialog
				open={step === 'callInfo'}
				onClose={() => player.goTo('day')}
				// On a phone the app shows it full screen.
				fullScreen
				state={{
					status: 'appointment',
					start: slot.start,
					end: slot.end,
					medium: 'video'
				}}
			/>
		</Conversation>
	);
};

/* ---------- 2. Joining from the chat's call card ---------- */

type JoinStepId = 'running' | 'check' | 'connected' | 'ended';

const JOIN_STEPS: readonly SceneStep<JoinStepId>[] = [
	{
		id: 'running',
		durationMs: 5000,
		labelKey: `${K}.step.running`,
		tryKey: `${K}.try.running`,
		hint: 'join'
	},
	{
		id: 'check',
		durationMs: 7000,
		labelKey: `${K}.step.check`,
		tryKey: `${K}.try.check`,
		hint: 'prejoin'
	},
	{
		id: 'connected',
		durationMs: 6000,
		labelKey: `${K}.step.connected`,
		tryKey: 'practice.preview.try.hangUp',
		hint: 'hangup'
	},
	{ id: 'ended', durationMs: 0, labelKey: `${K}.step.ended` }
];

const JoinScreen: PerspectiveScene<JoinStepId>['Screen'] = ({
	player,
	names
}) => {
	const slot = useSlot();
	const step = player.step.id;
	if (step === 'connected') {
		return (
			<CallStage onHangUp={() => player.goTo('ended')} names={names} />
		);
	}
	return (
		<Conversation names={names} slot={slot}>
			<CallCard
				state={step === 'ended' ? 'ended' : 'running'}
				names={names}
				slot={slot}
				onJoin={() => player.goTo('check')}
			/>
			<KnockWaitDialog
				open={step === 'check'}
				variant="call"
				phase="ready"
				// On a phone the app shows the check as a bottom sheet.
				sheet
				media={{
					modality: 'video',
					name: names.asker,
					avatar: {
						file: 'owl.svg',
						bg: '#FCE2C4',
						iconColor: '#1b1b1c'
					},
					devices: {
						camera: [{ id: 'cam', label: 'Kamera' }],
						microphone: [{ id: 'mic', label: 'Mikrofon' }],
						speaker: []
					},
					selection: { camera: 'cam', microphone: 'mic' },
					stream: null,
					micLevel: 0.3,
					micOn: true,
					cameraOn: false,
					onToggleMic: () => undefined,
					onToggleCamera: () => undefined,
					onSelectDevice: () => undefined
				}}
				onJoin={() => player.goTo('connected')}
				onCancel={() => player.goTo('running')}
				onClose={() => player.goTo('running')}
			/>
		</Conversation>
	);
};

/* ---------- 3. Moved, cancelled, missed ---------- */

type ChangeStepId = 'moved' | 'menu' | 'cancelled' | 'missed';

const CHANGE_STEPS: readonly SceneStep<ChangeStepId>[] = [
	{ id: 'moved', durationMs: 6000, labelKey: `${K}.step.moved` },
	{
		id: 'menu',
		durationMs: 6000,
		labelKey: `${K}.step.menu`,
		tryKey: `${K}.try.menu`,
		hint: 'menu'
	},
	{ id: 'cancelled', durationMs: 6000, labelKey: `${K}.step.cancelled` },
	{ id: 'missed', durationMs: 0, labelKey: `${K}.step.missed` }
];

const ChangeScreen: PerspectiveScene<ChangeStepId>['Screen'] = ({
	player,
	names
}) => {
	const { t } = useTranslation();
	const slot = useSlot();
	const step = player.step.id;
	const previous = {
		start: new Date(slot.start.getTime() - 24 * 60 * 60 * 1000),
		end: new Date(slot.end.getTime() - 24 * 60 * 60 * 1000)
	};
	return (
		<Conversation
			names={names}
			slot={slot}
			showPennant={step === 'moved' || step === 'menu'}
		>
			{step === 'missed' ? (
				<CallCard state="missed" names={names} slot={slot} />
			) : (
				<AppointmentNoticeMessage
					notice={
						step === 'cancelled'
							? { kind: 'cancelled', slot }
							: { kind: 'moved', slot, previous }
					}
					byName={names.counsellor}
					timestamp={t('practice.preview.justNow')}
				/>
			)}
		</Conversation>
	);
};

export const APPOINTMENT_VIDEO_SCENES = {
	'asker-appointment-video': {
		perspective: 'asker',
		steps: BOOKED_STEPS,
		Screen: BookedScreen
	} satisfies PerspectiveScene<BookedStepId>,
	'asker-appointment-join': {
		perspective: 'asker',
		steps: JOIN_STEPS,
		Screen: JoinScreen
	} satisfies PerspectiveScene<JoinStepId>,
	'asker-appointment-changes': {
		perspective: 'asker',
		steps: CHANGE_STEPS,
		Screen: ChangeScreen
	} satisfies PerspectiveScene<ChangeStepId>
};
