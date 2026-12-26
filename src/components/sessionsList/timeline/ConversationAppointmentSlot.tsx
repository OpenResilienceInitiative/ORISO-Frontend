/**
 * A 1:1 conversation's next appointment below its header (FE#1960), with the
 * same menu as its twin in the list (ADR-021 §5). Without an appointment the
 * header stays as it was: creating one is a ⋮ menu entry, which this slot
 * offers through `onCreateChange` and answers with its date dialog.
 * A backend without the endpoint offers nothing: there would be nowhere to
 * store the appointment. An advice seeker's request (FE#2287) shows in the
 * same button, marked "angefragt"; its menu answers or withdraws it.
 */
import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { FETCH_ERRORS } from '../../../api/fetchData';
import {
	ActiveSessionContext,
	AUTHORITIES,
	hasUserAuthority,
	UserDataContext
} from '../../../globalState';
import {
	apiClaimSessionAppointmentExpiryNotice,
	apiGetSessionAppointments,
	type SessionAppointment
} from '../../../api/apiSessionAppointments';
import { useAppointmentNotice } from './useAppointmentNotice';
import {
	AppointmentDateDialog,
	type AppointmentDateDialogProps
} from './AppointmentDateDialog';
import { useDirectLinkMedia } from '../../directLinks/useDirectLinksAllowed';
import { useResponsive } from '../../../hooks/useResponsive';
import { isGuestAccessExpired } from '../../sessionDeletion/pendingDeletion';
import { RoomNextAppointment } from './AppointmentSplitButton';
import {
	appointmentToBooking,
	appointmentsEpoch,
	knownSessionAppointments,
	nextConversationAppointment,
	onAppointmentsChanged,
	rememberSessionAppointments,
	upcomingAppointments
} from './conversationAppointments';
import { lendAppointmentCreate } from './appointmentCreateBridge';
import { buildFutureEntries, type FutureEntry } from './timelineModel';
import { useAppointmentActions } from './useAppointmentActions';
import { useRequestExpiryTick } from './useRequestExpiryTick';
import { useSupervisorPennant } from './useSupervisorPennant';
import {
	ConversationAppointmentHistory,
	useSessionAppointmentSummary
} from './ConversationAppointmentHistory';

/** Waits before the retries of a failed appointment load (then it gives up). */
export const APPOINTMENT_LOAD_RETRY_DELAYS_MS = [1000, 3000, 8000];
/** A first load still pending after this counts as failed and is retried. */
export const APPOINTMENT_LOAD_TIMEOUT_MS = 10_000;

/* #2252: "Weitere Personen per Link einladen" only where "Direkteinladung
   erlauben" allows a medium. Mounted with the dialog, so the agencies'
   settings are read only when a counsellor opens it. */
const CreateOrMoveDialog = (
	props: Omit<
		AppointmentDateDialogProps,
		'allowGuestInvite' | 'inviteMedia' | 'fullScreen'
	>
) => {
	const inviteMedia = useDirectLinkMedia(!props.entry);
	const { fromL } = useResponsive();
	return (
		<AppointmentDateDialog
			{...props}
			allowGuestInvite={inviteMedia.length > 0}
			inviteMedia={inviteMedia}
			fullScreen={!fromL}
		/>
	);
};

export const ConversationAppointmentSlot = ({
	canChange,
	onCreateChange,
	supervisorId
}: {
	/** Counsellor of this open conversation: may create and move. */
	canChange: boolean;
	/**
	 * FE#2494: the conversation's supervisor. The counsellor's next
	 * appointment with them hangs as a second pennant.
	 */
	supervisorId?: string;
	/**
	 * Receives the opener of the create dialog while creating is possible,
	 * and `undefined` otherwise. The header hands it to its ⋮ menu.
	 */
	onCreateChange?: (open?: () => void) => void;
}) => {
	const { activeSession } = useContext(ActiveSessionContext);
	const { userData } = useContext(UserDataContext);
	const sessionId = activeSession?.item.id;
	const matrixRoomId =
		activeSession?.item.matrixRoomId || activeSession?.rid || undefined;
	/* This conversation's own load; `null` = it failed (no endpoint). Until
	   it arrives the row shows what is already known, in the header's first
	   frame, so nothing below it moves when the load lands. */
	const [loaded, setLoaded] = useState<{
		sessionId: number;
		items: SessionAppointment[] | null;
	}>();
	const appointments =
		loaded && loaded.sessionId === sessionId
			? (loaded.items ?? undefined)
			: knownSessionAppointments(sessionId);
	const [dialog, setDialog] = useState<{ entry?: FutureEntry } | null>(null);
	const [reload, setReload] = useState(0);
	/* Retries of this conversation's first load (see the load below). */
	const [retryTick, setRetryTick] = useState(0);
	const firstLoadRef = useRef<{
		sessionId?: number;
		attempts: number;
		hasList: boolean;
	}>({ attempts: 0, hasList: false });

	useEffect(() => onAppointmentsChanged(() => setReload((n) => n + 1)), []);
	useEffect(() => {
		setDialog(null);
	}, [sessionId]);
	/* The own load belongs to this visit: leaving drops it, so coming back
	   starts from what is known now, not from an older answer. */
	useEffect(() => () => setLoaded(undefined), [sessionId]);
	useEffect(() => {
		if (sessionId === undefined) return undefined;
		let active = true;
		let retryTimer: number | undefined;
		if (firstLoadRef.current.sessionId !== sessionId)
			firstLoadRef.current = { sessionId, attempts: 0, hasList: false };
		const firstLoad = firstLoadRef.current;
		const epoch = appointmentsEpoch();
		apiGetSessionAppointments(sessionId, {
			timeout: APPOINTMENT_LOAD_TIMEOUT_MS
		}).then(
			(items) => {
				if (!active) return;
				firstLoad.hasList = Array.isArray(items);
				firstLoad.attempts = 0;
				if (Array.isArray(items))
					rememberSessionAppointments(sessionId, items, epoch);
				setLoaded({
					sessionId,
					items: Array.isArray(items) ? items : null
				});
			},
			// A failed first load leaves the slot hidden. A failed refresh
			// keeps this visit's list, so an open dialog stays mounted: after
			// a refused link it holds the saved appointment for the retry
			// (FE#2279 review). Leaving the conversation resets above.
			(error: Error | Response) => {
				if (!active) return;
				// "Termin anlegen" waits for this list. One slow or failed
				// first answer used to hide it until the counsellor left the
				// conversation and came back (Frank, 4 Dec 2026): try the
				// first load again a few times, and meanwhile keep what the
				// list already knows, so the header does not jump. A backend
				// without the endpoint (404) is not asked again.
				const noEndpoint =
					error instanceof Error &&
					error.message === FETCH_ERRORS.NO_MATCH;
				if (
					!firstLoad.hasList &&
					!noEndpoint &&
					firstLoad.attempts < APPOINTMENT_LOAD_RETRY_DELAYS_MS.length
				) {
					const delay =
						APPOINTMENT_LOAD_RETRY_DELAYS_MS[firstLoad.attempts];
					firstLoad.attempts += 1;
					retryTimer = window.setTimeout(
						() => setRetryTick((n) => n + 1),
						delay
					);
					return;
				}
				setLoaded((prev) =>
					prev?.sessionId === sessionId
						? prev
						: { sessionId, items: null }
				);
			}
		);
		return () => {
			active = false;
			window.clearTimeout(retryTimer);
		};
	}, [sessionId, reload, retryTick]);

	/*
	 * FE#2287: a request nobody answered by its start was declined by
	 * UserService, which cannot write into the encrypted room. Whoever opens
	 * the conversation first claims the notice and posts it, the way a
	 * counsellor's decline is posted; a lost claim posts nothing.
	 */
	const sendNotice = useAppointmentNotice();
	useEffect(() => {
		if (sessionId === undefined || !Array.isArray(appointments)) return;
		appointments
			.filter((a) => a.expired && a.noticePending)
			.forEach((a) => {
				apiClaimSessionAppointmentExpiryNotice(sessionId, a.id).then(
					() =>
						sendNotice({
							kind: 'expired',
							start: new Date(a.startTime),
							end: new Date(a.endTime),
							sessionId,
							matrixRoomId
						}),
					() => undefined
				);
			});
		// Once per load of the list.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [appointments]);

	const onAction = useAppointmentActions({
		onMove: (entry) => setDialog({ entry })
	});
	// An expired direct-link guest gets no new appointment, as in the calendar
	// (C1): its notice is a message nobody would read.
	const canCreate =
		canChange &&
		!isGuestAccessExpired(activeSession) &&
		sessionId !== undefined &&
		Array.isArray(appointments);
	const openCreate = useCallback(() => setDialog({}), []);
	useEffect(() => {
		if (!onCreateChange) return undefined;
		onCreateChange(canCreate ? openCreate : undefined);
		return () => onCreateChange(undefined);
	}, [canCreate, onCreateChange, openCreate]);
	/* A request expires at its start (FE#2287): the slot renders again then. */
	useRequestExpiryTick(appointments);
	const supervisorPennant = useSupervisorPennant(supervisorId);
	/* ADR-042 §5: what is left of the history once old appointments are
	   deleted. Independent of the list: it shows even when that fails. */
	const summary = useSessionAppointmentSummary(sessionId);
	const history = <ConversationAppointmentHistory summary={summary} />;
	/* The split button shows the nearest appointment or request (FE#2287). */
	const next = Array.isArray(appointments)
		? nextConversationAppointment(appointments, new Date())
		: undefined;
	/* The chat's cancelled-appointment card offers "Neuen Termin anlegen"
	   with this same opener, so it follows the same rule. */
	const hasUpcoming = Array.isArray(appointments)
		? upcomingAppointments(appointments, new Date()).length > 0
		: false;
	useEffect(() => {
		if (!canCreate || sessionId === undefined) return undefined;
		return lendAppointmentCreate(sessionId, {
			open: openCreate,
			hasUpcoming
		});
	}, [canCreate, sessionId, openCreate, hasUpcoming]);
	if (sessionId === undefined) return null;
	if (!Array.isArray(appointments))
		return (
			<>
				{supervisorPennant && (
					<RoomNextAppointment
						role="counsellor"
						extra={[supervisorPennant]}
					/>
				)}
				{history}
			</>
		);

	const entry = next
		? buildFutureEntries({
				now: new Date(),
				occurrences: [],
				bookings: [appointmentToBooking(next)],
				seriesToSession: {},
				sessions: [
					{
						sessionId,
						title: '',
						kind: 'one-to-one',
						topic: '',
						lastActivity: 0,
						lastMessage: '',
						matrixRoomId,
						canModerate: canChange
					}
				]
			})[0]
		: undefined;

	return (
		<>
			<RoomNextAppointment
				entry={entry}
				role={
					hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)
						? 'asker'
						: 'counsellor'
				}
				onAction={onAction}
				extra={supervisorPennant ? [supervisorPennant] : undefined}
			/>
			{history}
			{dialog && (
				<CreateOrMoveDialog
					sessionId={sessionId}
					matrixRoomId={matrixRoomId}
					entry={dialog.entry}
					onClose={() => setDialog(null)}
				/>
			)}
		</>
	);
};
