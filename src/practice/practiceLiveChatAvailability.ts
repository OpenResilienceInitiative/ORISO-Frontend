import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useAtomValue } from 'jotai';
import { activeTourIdAtom } from '../components/productTour/tourLaunchState';
import type { useLiveChatAvailable } from '../utils/liveChatToggle';
import { getPracticeSnapshot, subscribePractice } from './practiceMode';
import { emitPracticeEvent, PRACTICE_TOUR_EVENTS } from './practiceTourEvents';
import { PRACTICE_LIVE_CHAT_TOUR_ID } from './practiceTourIds';
import { usePracticeActive } from './usePracticeActive';

type LiveChatAvailability = ReturnType<typeof useLiveChatAvailable>;

/*
 * FE#2545: "Bin verfügbar" in the practice live-chat tour. While practising,
 * the switch shows and flips this in-memory value only: no API call, no
 * localStorage preference, no heartbeat, so other tabs and the app after
 * practice never see it. It belongs to one practice run (runId): a restart,
 * an exit or a new run starts "off" again, and outside practice the real,
 * backend-owned state shows unchanged. The real hook keeps running beside
 * it, so a counsellor who is really available keeps her real state (and the
 * navigation bar keeps feeding the heartbeat from the real value).
 */
let state: {
	runId: number;
	available: boolean;
	viaSidebar?: boolean;
} | null = null;
const listeners = new Set<() => void>();

const currentRunId = (): number | null => {
	const snapshot = getPracticeSnapshot();
	return snapshot.status === 'inactive' ? null : snapshot.session.runId;
};

const stateForRun = (runId: number | null) =>
	state?.runId === runId ? state : null;

export const getPracticeLiveChatAvailable = (): boolean =>
	stateForRun(currentRunId())?.available ?? false;

/**
 * Flips the practice availability; does nothing outside practice. Switching
 * on tells the tour a macrotask later, so the control's own navigation to the
 * queue lands before the tour moves on (like the click advance).
 */
export const setPracticeLiveChatAvailable = (available: boolean): void => {
	const runId = currentRunId();
	if (runId === null) return;
	const wasAvailable = getPracticeLiveChatAvailable();
	state = { ...stateForRun(runId), runId, available };
	listeners.forEach((listener) => listener());
	if (available && !wasAvailable) {
		window.setTimeout(() => {
			// Not for a run that ended, or a switch already turned off again.
			if (currentRunId() === runId && getPracticeLiveChatAvailable())
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.liveChatAvailable);
		}, 0);
	}
};

const readPracticeSidebarPreference = (): boolean | null => {
	const { session } = getPracticeSnapshot();
	if (!session) return null;
	const saved = stateForRun(session.runId)?.viaSidebar;
	// This exercise always starts with the switch on the profile. The user's
	// real placement returns on exit, even if they try the rail in practice.
	return (
		saved ?? (session.tourId === PRACTICE_LIVE_CHAT_TOUR_ID ? false : null)
	);
};

export const usePracticeLiveChatViaSidebar = (): boolean | null =>
	useSyncExternalStore(subscribe, readPracticeSidebarPreference, () => null);

export const setPracticeLiveChatViaSidebar = (viaSidebar: boolean): void => {
	const runId = currentRunId();
	if (runId === null) return;
	const previous = readPracticeSidebarPreference();
	state = { runId, available: getPracticeLiveChatAvailable(), viaSidebar };
	listeners.forEach((listener) => listener());
	if (viaSidebar && !previous) {
		emitPracticeEvent(PRACTICE_TOUR_EVENTS.liveChatSidebarEnabled);
	}
};

/** The narrow explanation tour may point at controls, but cannot operate them. */
export const useWatchOnlyLiveChatTour = (): boolean => {
	const tourId = useAtomValue(activeTourIdAtom);
	const practising = usePracticeActive();
	return tourId === PRACTICE_LIVE_CHAT_TOUR_ID && !practising;
};

const subscribe = (listener: () => void): (() => void) => {
	listeners.add(listener);
	const offPractice = subscribePractice(listener);
	return () => {
		listeners.delete(listener);
		offPractice();
	};
};

/** 'real' outside practice; otherwise the practice value. */
const readShown = (): 'real' | 'on' | 'off' => {
	if (currentRunId() === null) return 'real';
	return getPracticeLiveChatAvailable() ? 'on' : 'off';
};

const PRACTICE_STATE: LiveChatAvailability[2] = {
	loading: false,
	pending: false,
	error: false,
	lostReason: null
};

/**
 * What a live-chat availability control shows and switches: the real hook's
 * answer outside practice (passed through as is), the practice value while
 * practising (including while practice drains). Wrap `useLiveChatAvailable`
 * with it in every control and list that shows the state; never feed its
 * value to the heartbeat.
 */
export const usePracticeLiveChatAvailability = (
	real: LiveChatAvailability
): LiveChatAvailability => {
	const shown = useSyncExternalStore(subscribe, readShown, () => 'real');
	const setPractice = useCallback(async (available: boolean) => {
		setPracticeLiveChatAvailable(available);
	}, []);
	const practice = useMemo<LiveChatAvailability>(
		() => [shown === 'on', setPractice, PRACTICE_STATE],
		[setPractice, shown]
	);
	return shown === 'real' ? real : practice;
};
