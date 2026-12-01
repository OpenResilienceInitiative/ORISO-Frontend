import * as React from 'react';
import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import MicIcon from '@mui/icons-material/Mic';
import { M3Dialog } from '../components/m3Dialog/M3Dialog';
import {
	AudioCallHeaderIcon,
	VideoCallHeaderIcon
} from '../components/call/CallHeaderIcons';
import { getPracticeSnapshot, subscribePractice } from './practiceMode';
import { PerspectivePreviewDialog } from './preview/PerspectivePreviewDialog';
import type { PerspectiveSceneId } from './preview/perspectiveScenes';
import { emitPracticeEvent, PRACTICE_TOUR_EVENTS } from './practiceTourEvents';

/*
 * FE#2545 D3: while practising, a call button starts no call. The real click
 * handler asks `isPracticeMode()` first and calls `simulatePracticeCallStart`
 * instead: no getUserMedia, no call manager, no request. A dialog says what
 * the real button does, and the tour hears that the counsellor used it. The
 * open dialog belongs to one practice run: a restart or an exit closes it.
 */
/**
 * What the counsellor pressed. `circle` is the Gesprächskreis tour's call
 * button and the only kind the tour listens for; the others are the
 * Supervision header's video and phone buttons and the composer's microphone,
 * shown in practice whatever the tenant allows (P0 Übungen).
 */
export type PracticeCallStartKind = 'circle' | 'video' | 'audio' | 'voice';

let openRunId: number | null = null;
let openKind: PracticeCallStartKind = 'circle';
/** Whether the card offers the supervisor's phone (see `simulatePracticeCallStart`). */
let openWithPreview = true;
const listeners = new Set<() => void>();

const currentRunId = (): number | null => {
	const snapshot = getPracticeSnapshot();
	return snapshot.status === 'active' ? snapshot.session.runId : null;
};

const notify = () => listeners.forEach((listener) => listener());

/** The simulated call start; does nothing outside practice. */
export const simulatePracticeCallStart = (
	kind: PracticeCallStartKind = 'circle',
	/**
	 * The supervisor's phone fits only what goes to the supervisor: a voice
	 * message recorded in the advice seeker's conversation goes to them.
	 */
	{ toSupervisor = true }: { toSupervisor?: boolean } = {}
): void => {
	const runId = currentRunId();
	if (runId === null) return;
	openRunId = runId;
	openKind = kind;
	openWithPreview = toSupervisor;
	notify();
	if (kind !== 'circle') return;
	// A macrotask later, like the click advance: the dialog is on screen
	// before the tour moves on.
	window.setTimeout(() => {
		if (currentRunId() === runId) {
			emitPracticeEvent(PRACTICE_TOUR_EVENTS.circleCallStarted);
		}
	}, 0);
};

export const closePracticeCallStart = (): void => {
	openRunId = null;
	notify();
};

const subscribe = (listener: () => void): (() => void) => {
	listeners.add(listener);
	const offPractice = subscribePractice(listener);
	return () => {
		listeners.delete(listener);
		offPractice();
	};
};

/**
 * The card shows the glyph of the button that opened it: the same video and
 * phone tiles as the room header, the composer's microphone for a voice note.
 */
const KIND_ICON: Record<PracticeCallStartKind, () => React.ReactElement> = {
	circle: () => <VideoCallHeaderIcon />,
	video: () => <VideoCallHeaderIcon />,
	audio: () => <AudioCallHeaderIcon />,
	voice: () => <MicIcon fontSize="inherit" />
};

/** The other side's phone for each kind; the circle has none yet. */
const KIND_SCENE: Record<PracticeCallStartKind, PerspectiveSceneId | null> = {
	circle: null,
	video: 'supervisor-video-call',
	audio: 'supervisor-audio-call',
	voice: 'supervisor-voice-message'
};

/** All supervisor scenes, switchable in one dialog; the kind's comes first. */
const SUPERVISOR_SCENES: readonly PerspectiveSceneId[] = [
	'supervisor-video-call',
	'supervisor-audio-call',
	'supervisor-voice-message'
];

/** Already-translated card content, shared by the app and Storybook. */
export const PracticeCallStartCard = ({
	kind,
	open,
	onClose,
	reachableOutside,
	withPreview = true,
	autoplay = true
}: {
	kind: PracticeCallStartKind;
	open: boolean;
	onClose: () => void;
	reachableOutside?: HTMLElement | null;
	/** Off where the action does not reach the supervisor. */
	withPreview?: boolean;
	autoplay?: boolean;
}) => {
	const { t: translate } = useTranslation();
	const [showPreview, setShowPreview] = useState(false);
	// The card also closes without `close()` (a restart ends the run): a
	// preview left open must not come back with the next card.
	const [wasOpen, setWasOpen] = useState(open);
	if (wasOpen !== open) {
		setWasOpen(open);
		if (!open) setShowPreview(false);
	}
	const scene = withPreview ? KIND_SCENE[kind] : null;
	const close = () => {
		setShowPreview(false);
		onClose();
	};
	const copyKey =
		kind === 'circle'
			? 'practice.callStart'
			: `practice.callStart.kind.${kind}`;
	const Icon = KIND_ICON[kind];
	return (
		<M3Dialog
			open={open}
			icon={<Icon />}
			title={translate(`${copyKey}.title`)}
			description={translate(`${copyKey}.description`)}
			closeLabel={translate('app.close')}
			reachableOutside={reachableOutside}
			onClose={close}
			actions={[
				{
					label: translate('practice.callStart.close'),
					onClick: close,
					primary: true,
					testId: 'practice-call-start-close'
				}
			]}
			data-testid="practice-call-start-dialog"
		>
			{scene && (
				<div className="practiceCallStart__preview">
					<button
						type="button"
						className="practiceCallStart__previewToggle"
						onClick={() => setShowPreview(true)}
						data-testid="practice-preview-toggle"
					>
						<InfoOutlinedIcon fontSize="small" aria-hidden="true" />
						{translate('practice.preview.heading.supervisor')}
					</button>
					<PerspectivePreviewDialog
						open={showPreview}
						scene={SUPERVISOR_SCENES}
						initialScene={scene}
						onClose={() => setShowPreview(false)}
						reachableOutside={reachableOutside}
						autoplay={autoplay}
					/>
				</div>
			)}
		</M3Dialog>
	);
};

const isOpen = (): boolean =>
	openRunId !== null && openRunId === currentRunId();

/** Mounted once by the practice sandbox. */
export const PracticeCallStartDialog = () => {
	const open = useSyncExternalStore(subscribe, isOpen, () => false);
	// Practice keeps the tour step (its X ends practice) reachable while a dialog is open.
	const practiceControls = open
		? document.querySelector<HTMLElement>('[data-practice-controls]')
		: null;
	return (
		<PracticeCallStartCard
			kind={openKind}
			open={open}
			withPreview={openWithPreview}
			onClose={closePracticeCallStart}
			reachableOutside={practiceControls}
		/>
	);
};
