import React, {
	useContext,
	useLayoutEffect,
	type PropsWithChildren
} from 'react';
import { UserDataContext } from '../globalState/context/UserDataContext';
import type { PracticeStart } from './fixtures/practiceScenario';
import { PracticeSandbox, usePracticeSandbox } from './PracticeSandbox';
import { usePractice } from './PracticeProvider';
import { registerPracticeRestartHandler } from './practiceRestart';
import {
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_CASE_HANDOVER_TOUR_ID,
	PRACTICE_GROUP_CIRCLE_TOUR_ID,
	PRACTICE_LIVE_CHAT_TOUR_ID,
	PRACTICE_SUPERVISION_TOUR_ID,
	PRACTICE_TEAM_DISCUSSION_TOUR_ID,
	PRACTICE_TIMELINE_TOUR_ID
} from './practiceTourIds';

/**
 * The Kalender tour starts on an already accepted case (its appointments need
 * a conversation of the counsellor's own), as does case handover; the
 * Supervision tour starts with the open enquiry whose acceptance attaches
 * the standing supervisor; the Live-Chat tour on a waiting live chat, the
 * Gesprächskreis tour before its circle exists,
 * the Teamberatung tour on the open enquiry with an empty team room, the
 * Zeitstrahl tour on the accepted case with its timeline entries and one
 * unsent draft, the Einführung (it absorbed F1) on the open enquiry.
 */
const startOf = (tourId: string | null): PracticeStart => {
	if (
		tourId === PRACTICE_CALENDAR_TOUR_ID ||
		tourId === PRACTICE_CASE_HANDOVER_TOUR_ID
	)
		return 'acceptedCase';
	if (tourId === PRACTICE_SUPERVISION_TOUR_ID) return 'supervision';
	if (tourId === PRACTICE_TIMELINE_TOUR_ID) return 'timeline';
	if (tourId === PRACTICE_LIVE_CHAT_TOUR_ID) return 'liveChat';
	if (tourId === PRACTICE_GROUP_CIRCLE_TOUR_ID) return 'groupCircle';
	if (tourId === PRACTICE_TEAM_DISCUSSION_TOUR_ID) return 'teamDiscussion';
	return 'enquiry';
};

/** A new run on the running guard (restart) gets fresh fixtures. */
const RestartOnNewRun = () => {
	const { restart } = usePracticeSandbox();
	// Layout effect: registered before the tour host's passive effects re-enter.
	useLayoutEffect(() => registerPracticeRestartHandler(restart), [restart]);
	return null;
};

/**
 * Puts the routed content onto the practice world: fake REST backend, fake
 * Matrix service, fixtures for the running tour, the real counsellor's
 * identity. `PracticeSurface` mounts it only while practice is active, so it
 * always sits on top of the guard.
 */
export const PracticeSandboxSlot = ({ children }: PropsWithChildren) => {
	const { userData } = useContext(UserDataContext);
	const { tourId } = usePractice();
	return (
		// Another tour needs another start state, not a reset of this one.
		<PracticeSandbox
			key={tourId ?? ''}
			counsellor={userData}
			start={startOf(tourId)}
		>
			<RestartOnNewRun />
			{children}
		</PracticeSandbox>
	);
};
