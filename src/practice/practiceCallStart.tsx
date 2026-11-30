import * as React from 'react';
import { useContext, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import MicIcon from '@mui/icons-material/Mic';
import { M3Dialog } from '../components/m3Dialog/M3Dialog';
import {
	AudioCallHeaderIcon,
	VideoCallHeaderIcon
} from '../components/call/CallHeaderIcons';
import { UserDataContext } from '../globalState/context/UserDataContext';
import { counsellorDisplayName } from './fixtures/practiceScenario';
import { getPracticeSnapshot, subscribePractice } from './practiceMode';
import { OtherSidePreview } from './preview/OtherSidePreview';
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
const listeners = new Set<() => void>();

const currentRunId = (): number | null => {
	const snapshot = getPracticeSnapshot();
	return snapshot.status === 'active' ? snapshot.session.runId : null;
};

const notify = () => listeners.forEach((listener) => listener());

/** The simulated call start; does nothing outside practice. */
export const simulatePracticeCallStart = (
	kind: PracticeCallStartKind = 'circle'
): void => {
	const runId = currentRunId();
	if (runId === null) return;
	openRunId = runId;
	openKind = kind;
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

/** Already-translated card content, shared by the app and Storybook. */
export const PracticeCallStartCard = ({
	kind,
	open,
	onClose,
	reachableOutside,
	callerName,
	otherSideName,
	autoplay = true
}: {
	kind: PracticeCallStartKind;
	open: boolean;
	onClose: () => void;
	reachableOutside?: HTMLElement | null;
	/** The practising counsellor, as the other side sees them. */
	callerName: string;
	/** Whose phone the preview shows. */
	otherSideName: string;
	autoplay?: boolean;
}) => {
	const { t: translate } = useTranslation();
	const [showPreview, setShowPreview] = useState(false);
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
			{kind !== 'circle' && (
				<div className="practiceCallStart__preview">
					<button
						type="button"
						className="practiceCallStart__previewToggle"
						aria-expanded={showPreview}
						onClick={() => setShowPreview((value) => !value)}
						data-testid="practice-preview-toggle"
					>
						<InfoOutlinedIcon fontSize="small" aria-hidden="true" />
						{translate('practice.preview.toggle', {
							name: otherSideName
						})}
					</button>
					{showPreview && (
						<OtherSidePreview
							kind={kind}
							callerName={callerName}
							otherSideName={otherSideName}
							autoplay={autoplay}
						/>
					)}
				</div>
			)}
		</M3Dialog>
	);
};

const isOpen = (): boolean =>
	openRunId !== null && openRunId === currentRunId();

/** Mounted once by the practice sandbox. */
export const PracticeCallStartDialog = () => {
	const { t: translate } = useTranslation();
	const userData = useContext(UserDataContext)?.userData;
	const open = useSyncExternalStore(subscribe, isOpen, () => false);
	// Practice keeps the tour step (its X ends practice) reachable while a dialog is open.
	const practiceControls = open
		? document.querySelector<HTMLElement>('[data-practice-controls]')
		: null;
	return (
		<PracticeCallStartCard
			kind={openKind}
			open={open}
			onClose={closePracticeCallStart}
			reachableOutside={practiceControls}
			callerName={
				(userData && counsellorDisplayName(userData)) ||
				translate('practice.preview.you')
			}
			otherSideName={translate('practiceScript.cast.supervisor')}
		/>
	);
};
