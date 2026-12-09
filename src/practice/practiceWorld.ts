import type { UserDataInterface } from '../globalState/interfaces';
import { STATUS_ACTIVE } from '../globalState/interfaces/SessionsDataInterface';
import {
	createFakeRestBackend,
	type FakeRestBackend
} from './fakeRest/FakeRestBackend';
import {
	createFakeMatrixService,
	type FakeMatrixService
} from './fakeMatrix/FakeMatrixService';
import {
	createPracticeScenario,
	startsAccepted,
	type PracticeStart
} from './fixtures/practiceScenario';
import {
	createPracticeTimeline,
	type PracticeTimeline
} from './practiceTimeline';
import type { ScriptEngine, ScriptReaction } from './script/ScriptEngine';
import {
	emitPracticeEvent as emitToTour,
	PRACTICE_TOUR_EVENTS,
	type PracticeTourEventName
} from './practiceTourEvents';
import { subscribeToTourEvent } from '../components/productTour/tourEvents';
import {
	SESSIONS_SEARCH_CLOSED,
	SESSIONS_SEARCH_OPENED
} from '../components/productTour/tours/caseHandoverTour';
import { getPracticeSnapshot } from './practiceMode';
import { SYSTEM_NOTIFICATION_PREFIX } from '../components/message/messageConstants';
import {
	SYSTEM_NOTIFICATION_SUPERVISOR_REPLACED,
	type SupervisorReplacedNotice
} from '../components/message/supervisorReplacedNotice';
import {
	PRACTICE_MAIN_ROOM_ID,
	PRACTICE_SUPERVISION_ROOM_ID,
	PRACTICE_TEAM_ROOM_ID
} from './practiceIds';

/**
 * The side-room notice the server posts after a supervisor swap (#2494 *6,
 * `SessionSupervisorFacade.buildReplacedNoticeBody`): names and the reason,
 * with the server's German fallback. The app words it in the reader's
 * language (`supervisorReplacedNotice.ts`). Built locally; nothing is sent.
 */
/** What the server posts (`parseSupervisorReplacedNotice` reads it). */
interface SupervisorReplacedPayload extends SupervisorReplacedNotice {
	type: typeof SYSTEM_NOTIFICATION_SUPERVISOR_REPLACED;
	title: string;
	description: string;
}

const supervisorReplacedNoticeBody = (
	previousName: string,
	newName: string,
	reason?: string | null
) => {
	const notice: SupervisorReplacedPayload = {
		type: SYSTEM_NOTIFICATION_SUPERVISOR_REPLACED,
		previousName,
		newName,
		title: 'Supervision gewechselt',
		description: `${newName} supervidiert diesen Chat jetzt anstelle von ${previousName}.`
	};
	const trimmedReason = reason?.trim();
	if (trimmedReason) notice.reason = trimmedReason;
	return `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify(notice)}`;
};

/** One practice run: the fake REST state and the fake Matrix rooms it points at. */
export interface PracticeWorld {
	readonly start: PracticeStart;
	readonly script: ScriptEngine;
	readonly rest: FakeRestBackend;
	readonly matrix: FakeMatrixService;
	/** The practice Zeitstrahl entries; only the Zeitstrahl tour has them. */
	readonly timeline: PracticeTimeline | null;
	/** Listen to page-level UI events while this practice world is mounted. */
	connect(): () => void;
}

/**
 * Wires one practice run. Reactions follow counsellor actions, never time, and
 * come from the ScriptEngine, which was built once in the run's language. The
 * tour events (`practice:*`) are emitted here, once per counsellor action and
 * never for the scripted messages.
 */
export const createPracticeWorld = ({
	counsellor,
	script,
	start = 'enquiry',
	now = Date.now
}: {
	counsellor: UserDataInterface;
	script: ScriptEngine;
	start?: PracticeStart;
	now?: () => number;
}): PracticeWorld => {
	const scenario = createPracticeScenario({
		counsellor,
		script,
		start,
		now: now()
	});
	// The run this world belongs to (none outside practice mode). A save
	// still underway when the run restarts must not move the new run's tour,
	// the same run check as the simulated call start and the live chat.
	const currentRunId = () => {
		const snapshot = getPracticeSnapshot();
		return snapshot.status === 'inactive' ? null : snapshot.session.runId;
	};
	const runId = currentRunId();
	const emitPracticeEvent = (name: PracticeTourEventName) => {
		if (runId === null || currentRunId() === runId) {
			emitToTour(name);
		}
	};
	// The accepted case (F2) already contains the asker's answer.
	let askerAnswered = startsAccepted(start);
	let supervisorAnswered = false;
	/** The Supervision tour: Robin answers the counsellor's first message. */
	let supervisionAnswered = false;
	/** The Teamberatung tour: Alex answers the counsellor's first message. */
	let teamAnswered = start !== 'teamDiscussion';
	let colleagueCaseFound = false;
	let searchMenuOpen = false;
	let colleagueCaseListed = false;
	const tellIfColleagueCaseIsListed = () => {
		if (colleagueCaseFound && !searchMenuOpen && !colleagueCaseListed) {
			colleagueCaseListed = true;
			emitPracticeEvent(PRACTICE_TOUR_EVENTS.colleagueCaseListed);
		}
	};

	const play = (reaction: ScriptReaction | null) => {
		if (reaction) {
			matrix.appendMessage(
				reaction.roomId,
				reaction.sender,
				reaction.body
			);
		}
	};

	const matrix: FakeMatrixService = createFakeMatrixService({
		rooms: scenario.rooms,
		now,
		onCounsellorMessage: (roomId, body, { isEdit }) => {
			if (
				isEdit ||
				// e.g. the "supervision added" note the header posts
				body.startsWith(SYSTEM_NOTIFICATION_PREFIX)
			) {
				return;
			}
			if (roomId === PRACTICE_TEAM_ROOM_ID) {
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.teamMessageSent);
				if (teamAnswered) return;
				teamAnswered = true;
				const reaction = script.reactionFor({
					type: 'counsellor-team-message'
				});
				// After the counsellor's own event has been announced.
				queueMicrotask(() => play(reaction));
				return;
			}
			if (roomId === PRACTICE_SUPERVISION_ROOM_ID) {
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.supervisionMessageSent);
				if (supervisionAnswered || supervisorAnswered) return;
				supervisionAnswered = true;
				const reaction = script.reactionFor({
					type: 'counsellor-supervision-message'
				});
				// The reply comes from whoever supervises the case now.
				const supervisor = rest
					.getCase()
					.supervisors.find((s) => s.supervisorMatrixUserId);
				queueMicrotask(() =>
					play(
						reaction && supervisor?.supervisorMatrixUserId
							? {
									...reaction,
									sender: supervisor.supervisorMatrixUserId
								}
							: reaction
					)
				);
				return;
			}
			if (
				roomId !== PRACTICE_MAIN_ROOM_ID ||
				rest.getCase().session.status !== STATUS_ACTIVE
			) {
				return;
			}
			emitPracticeEvent(PRACTICE_TOUR_EVENTS.messageSent);
			if (askerAnswered) return;
			askerAnswered = true;
			const reaction = script.reactionFor({
				type: 'counsellor-first-reply',
				roomId
			});
			// After the counsellor's own event has been announced.
			queueMicrotask(() => play(reaction));
		}
	});

	const rest = createFakeRestBackend({
		counsellor,
		script,
		start,
		now,
		hooks: {
			onEnquiryAccepted: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.enquiryAccepted),
			onSupervisorAdded: (added) => {
				const person = [
					script.cast.supervisor,
					script.cast.secondSupervisor
				].find(({ id }) => id === added.supervisorConsultantId);
				// Robin is seeded for the standing-supervisor flow; anyone
				// added by hand (Kim) joins the side room too.
				if (person) {
					matrix.addMember(PRACTICE_SUPERVISION_ROOM_ID, {
						userId: person.matrixUserId,
						displayName: person.displayName
					});
				}
				if (!supervisorAnswered) {
					supervisorAnswered = true;
					const reaction = script.reactionFor({
						type: 'supervisor-added'
					});
					play(
						reaction && person
							? { ...reaction, sender: person.matrixUserId }
							: reaction
					);
				}
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.supervisorAdded);
			},
			onTeamChatSwitchedOn: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.teamChatSwitchedOn),
			onTeamChatSwitchedOff: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.teamChatSwitchedOff),
			onCircleCreated: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.circleCreated),
			onCircleStarted: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.circleStarted),
			onCircleUpdated: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.circleUpdated),
			onCircleStopped: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.circleStopped),
			onLiveChatEnded: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.liveChatEnded),
			onAppointmentCreated: () =>
				emitPracticeEvent(
					PRACTICE_TOUR_EVENTS.calendarAppointmentCreated
				),
			onInvitationCreated: () =>
				emitPracticeEvent(
					PRACTICE_TOUR_EVENTS.calendarInvitationCreated
				),
			onAppointmentCancelled: () =>
				emitPracticeEvent(
					PRACTICE_TOUR_EVENTS.calendarAppointmentCancelled
				),
			onBlockerCreated: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.calendarBlockerCreated),
			onAutoAcceptOn: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.calendarAutoAcceptOn),
			onWorkingHoursPauseSaved: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.calendarPauseSaved),
			onAbsenceSaved: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.calendarAbsenceSaved),
			onSupervisorReplaced: (from, to) => {
				const supervisors = [
					script.cast.supervisor,
					script.cast.secondSupervisor
				];
				const previous = supervisors.find(
					({ id }) => id === from.supervisorConsultantId
				);
				const person = supervisors.find(
					({ id }) => id === to.supervisorConsultantId
				);
				if (from.supervisorMatrixUserId && person) {
					matrix.replaceMember(
						PRACTICE_SUPERVISION_ROOM_ID,
						from.supervisorMatrixUserId,
						{
							userId: person.matrixUserId,
							displayName: person.displayName
						}
					);
				}
				if (previous && person) {
					matrix.postServerNotice(
						PRACTICE_SUPERVISION_ROOM_ID,
						supervisorReplacedNoticeBody(
							previous.displayName,
							person.displayName,
							to.notes
						)
					);
				}
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.supervisorReplaced);
			},
			onSupervisorAppointmentBooked: () =>
				emitPracticeEvent(
					PRACTICE_TOUR_EVENTS.supervisorAppointmentBooked
				),
			onCaseHandoverOffered: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.caseHandoverOffered),
			onColleagueCaseFound: () => {
				colleagueCaseFound = true;
				tellIfColleagueCaseIsListed();
			},
			onColleagueCaseMissed: () => {
				colleagueCaseFound = false;
				colleagueCaseListed = false;
			},
			onCaseHandoverRequested: () =>
				emitPracticeEvent(PRACTICE_TOUR_EVENTS.caseHandoverRequested)
		}
	});

	const timeline =
		start === 'timeline' ? createPracticeTimeline({ script, now }) : null;
	const connect = () => {
		const unsubscribe = [
			subscribeToTourEvent(SESSIONS_SEARCH_OPENED, () => {
				searchMenuOpen = true;
				colleagueCaseListed = false;
			}),
			subscribeToTourEvent(SESSIONS_SEARCH_CLOSED, () => {
				searchMenuOpen = false;
				tellIfColleagueCaseIsListed();
			})
		];
		return () => unsubscribe.forEach((off) => off());
	};

	return { start, script, rest, matrix, timeline, connect };
};
