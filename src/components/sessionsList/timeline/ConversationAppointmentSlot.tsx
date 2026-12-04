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
import { useCallback, useContext, useEffect, useState } from 'react';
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

/** Waits before the retries of a failed appointment load (then it gives up). */
export const APPOINTMENT_LOAD_RETRY_DELAYS_MS = [1000, 3000, 8000];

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
	/* Failed first loads retried so far in this visit (see the load below). */
	const [failedLoads, setFailedLoads] = useState(0);

	useEffect(() => onAppointmentsChanged(() => setReload((n) => n + 1)), []);
	useEffect(() => {
		setDialog(null);
	}, [sessionId]);
	/* The own load belongs to this visit: leaving drops it, so coming back
	   starts from what is known now, not from an older answer. */
	useEffect(
		() => () => {
			setLoaded(undefined);
			setFailedLoads(0);
		},
		[sessionId]
	);
	useEffect(() => {
		if (sessionId === undefined) return undefined;
		let active = true;
		const epoch = appointmentsEpoch();
		apiGetSessionAppointments(sessionId).then(
			(items) => {
				if (!active) return;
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
			() => {
				if (!active) return;
				setLoaded((prev) =>
					prev?.sessionId === sessionId
						? prev
						: { sessionId, items: null }
				);
				// "Termin anlegen" waits for this list. One slow or failed
				// answer used to hide it until the counsellor left the
				// conversation and came back (Frank, 4 Dec 2026): try again
				// a few times on its own.
				if (failedLoads < APPOINTMENT_LOAD_RETRY_DELAYS_MS.length) {
					retryTimer = window.setTimeout(
						() => setFailedLoads((n) => n + 1),
						APPOINTMENT_LOAD_RETRY_DELAYS_MS[failedLoads]
					);
				}
			}
		);
		let retryTimer: number | undefined;
		return () => {
			active = false;
			window.clearTimeout(retryTimer);
		};
	}, [sessionId, reload, failedLoads]);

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
	const canCreate =
		canChange && sessionId !== undefined && Array.isArray(appointments);
	const openCreate = useCallback(() => setDialog({}), []);
	useEffect(() => {
		if (!onCreateChange) return undefined;
		onCreateChange(canCreate ? openCreate : undefined);
		return () => onCreateChange(undefined);
	}, [canCreate, onCreateChange, openCreate]);
	/* A request expires at its start (FE#2287): the slot renders again then. */
	useRequestExpiryTick(appointments);
	const supervisorPennant = useSupervisorPennant(supervisorId);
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
		return supervisorPennant ? (
			<RoomNextAppointment
				role="counsellor"
				extra={[supervisorPennant]}
			/>
		) : null;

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
