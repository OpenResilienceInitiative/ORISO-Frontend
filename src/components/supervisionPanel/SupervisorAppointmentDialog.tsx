/**
 * "Termin mit Supervisor:in vereinbaren" (FE#2494): the calendar's
 * appointment with a colleague (FE#2305), opened from the ⋮ menu of a
 * Supervision room with the supervisor already chosen. One appointment
 * module: the same form, rules and save path as "Neuer Eintrag → Kolleg:in"
 * in the calendar; this file only frames it and loads what it needs.
 *
 * UserService books it into both calendars and opens (or reuses) the
 * private internal chat of the two. The notice goes there and into the
 * Supervision room it was opened from. A supervisor
 * outside the own calendar reach cannot be booked (UserService answers 404):
 * the dialog says so instead of offering a save that must fail.
 *
 * Video and phone appointments only where video and audio calls are allowed
 * in the supervision chat (product owner, 2026-11-25): the Supervision
 * room's call gates narrow the kinds; with neither, no video or phone
 * appointment can be made.
 */
import * as React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	apiCreateColleagueAppointment,
	apiGetCalendarColleagues,
	apiGetCalendarEntries
} from '../../api/apiCalendar';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { useColleagueAppointmentForm } from '../calendar/ColleagueAppointmentForm';
import {
	colleagueFromApi,
	entryFromApi,
	kindToApi
} from '../calendar/calendarApiMapping';
import {
	APPOINTMENT_KINDS,
	type AppointmentDraft,
	type AppointmentKind,
	type CalendarEntry,
	type Colleague
} from '../calendar/calendarModel';
import '../calendar/calendarDialog.styles.scss';
import './supervisorAppointmentDialog.styles.scss';
import type { CallFeatureGates } from '../call/callFeatureGates';
import { notifyAppointmentsChanged } from '../sessionsList/timeline/conversationAppointments';
import { useAppointmentNotice } from '../sessionsList/timeline/useAppointmentNotice';

export interface SupervisorAppointmentDialogProps {
	/** The supervisor of the room (`supervisorConsultantId`). */
	supervisor: { id: string; displayName: string };
	/** The own consultant id, for the conflict check. */
	ownerId: string;
	/**
	 * The own calendar reach. `undefined` while it loads; a supervisor not
	 * in it cannot be booked.
	 */
	colleagues?: Colleague[];
	/**
	 * Which calls the supervision chat allows
	 * (`resolveSupervisionCallFeatureGates`). Video and phone are offered
	 * only where allowed; without gates all kinds are offered.
	 */
	callGates?: CallFeatureGates;
	/** Own entries around now, for the conflict note. */
	entries: CalendarEntry[];
	now?: Date;
	saving?: boolean;
	/** Already translated. */
	error?: string;
	fullScreen?: boolean;
	onSave: (draft: AppointmentDraft) => void;
	onClose: () => void;
}

/** The kinds the Supervision chat's call gates leave. */
export const supervisionKinds = (
	gates?: CallFeatureGates
): readonly AppointmentKind[] =>
	gates
		? APPOINTMENT_KINDS.filter(
				(kind) =>
					(kind !== 'video' || gates.video) &&
					(kind !== 'phone' || gates.audio)
			)
		: APPOINTMENT_KINDS;

/** The dialog without data access (Storybook, tests). */
export const SupervisorAppointmentDialog = ({
	supervisor,
	ownerId,
	colleagues,
	callGates,
	entries,
	now = new Date(),
	saving = false,
	error,
	fullScreen = false,
	onSave,
	onClose
}: SupervisorAppointmentDialogProps) => {
	const { t } = useTranslation();
	const known = colleagues?.find((c) => c.id === supervisor.id);
	const unreachable = colleagues !== undefined && !known;
	const video = callGates?.video;
	const audio = callGates?.audio;
	// The gates come as a fresh object each render: depend on the values.
	const kinds = useMemo(
		() =>
			video === undefined || audio === undefined
				? supervisionKinds()
				: supervisionKinds({ video, audio }),
		[video, audio]
	);
	const form = useColleagueAppointmentForm({
		colleagues: known ? [known] : [],
		kinds,
		fixedColleague: supervisor,
		fixedColleagueLabel: t('supervision.appointment.with'),
		entries,
		ownerId,
		now,
		onSave,
		onClose
	});
	// The practice tour step (its X ends practice) stays usable over the dialog, as over
	// "Supervisor verwalten"; outside practice there is no such element.
	const practiceControls = document.querySelector<HTMLElement>(
		'[data-practice-controls]'
	);
	const actions = unreachable
		? [{ label: t('app.close'), onClick: onClose, primary: true }]
		: form.actions.map((action) =>
				action.primary
					? {
							...action,
							busy: saving,
							disabled: saving || colleagues === undefined
						}
					: action
			);

	return (
		<M3Dialog
			open
			data-testid="supervision-appointment-dialog"
			data-tour-target="supervision-appointment-dialog"
			reachableOutside={practiceControls}
			// Phone (Frank, 3 Dec 2026): a short, smaller title and no
			// description, so the month and the fields start higher up.
			title={t(
				fullScreen
					? 'supervision.appointment.titleShort'
					: 'supervision.appointment.title'
			)}
			description={
				fullScreen
					? undefined
					: t('supervision.appointment.description')
			}
			className={
				fullScreen ? 'supervisorAppointmentDialog--compact' : undefined
			}
			icon={form.icon}
			width={680}
			fullScreen={fullScreen}
			onClose={onClose}
			closeLabel={t('app.close')}
			actions={actions}
		>
			{unreachable ? (
				<p
					className="calendarDialog__note"
					role="status"
					data-testid="supervision-appointment-unreachable"
				>
					{t('supervision.appointment.unreachable', {
						name: supervisor.displayName
					})}
				</p>
			) : (
				form.content
			)}
			{error && (
				<p className="calendarDialog__error" role="alert">
					{error}
				</p>
			)}
		</M3Dialog>
	);
};

const DAY = 24 * 60 * 60 * 1000;

export type SupervisorAppointmentDialogWiredProps = Omit<
	SupervisorAppointmentDialogProps,
	'colleagues' | 'entries' | 'saving' | 'error' | 'onSave'
> & {
	/**
	 * The Supervision room it was opened from: the appointment card shows
	 * there too (Frank, 2026-11-24), besides the private chat of the two.
	 */
	supervisionRoom?: { sessionId: number; matrixRoomId: string };
};

/** Loads the calendar reach and the own entries, saves through UserService. */
export const SupervisorAppointmentDialogWired = (
	props: SupervisorAppointmentDialogWiredProps
) => {
	const { t } = useTranslation();
	const sendNotice = useAppointmentNotice();
	const [colleagues, setColleagues] = useState<Colleague[]>();
	const [entries, setEntries] = useState<CalendarEntry[]>([]);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();

	useEffect(() => {
		let cancelled = false;
		apiGetCalendarColleagues().then(
			(dto) =>
				!cancelled &&
				setColleagues(dto.colleagues.map(colleagueFromApi)),
			// Without the list the save still tries; UserService decides.
			() =>
				!cancelled &&
				setColleagues([
					{
						...props.supervisor,
						agencyName: '',
						relation: 'sameTenant'
					}
				])
		);
		const from = new Date();
		apiGetCalendarEntries(from, new Date(from.getTime() + 60 * DAY)).then(
			(dto) => !cancelled && setEntries((dto ?? []).map(entryFromApi)),
			() => undefined
		);
		return () => {
			cancelled = true;
		};
	}, [props.supervisor]);

	const save = async (draft: AppointmentDraft) => {
		setSaving(true);
		setError(undefined);
		try {
			const created = await apiCreateColleagueAppointment({
				colleagueId: props.supervisor.id,
				start: draft.start.toISOString(),
				end: draft.end.toISOString(),
				kind: kindToApi(draft.kind ?? 'video')
			});
			notifyAppointmentsChanged();
			const notices: Promise<unknown>[] = [];
			if (created?.matrixRoomId && typeof created.chatId === 'number')
				notices.push(
					sendNotice({
						kind: 'created',
						start: draft.start,
						end: draft.end,
						sessionId: created.chatId,
						matrixRoomId: created.matrixRoomId
					})
				);
			if (props.supervisionRoom)
				notices.push(
					sendNotice({
						kind: 'created',
						start: draft.start,
						end: draft.end,
						...props.supervisionRoom,
						// Same protected path as the supervision composer.
						feedbackMailIntent: true
					})
				);
			// The appointment stands; a failed notice only tells the person.
			await Promise.allSettled(notices);
			props.onClose();
		} catch {
			setError(t('supervision.appointment.failed'));
		} finally {
			setSaving(false);
		}
	};

	return (
		<SupervisorAppointmentDialog
			{...props}
			colleagues={colleagues}
			entries={entries}
			saving={saving}
			error={error}
			onSave={save}
		/>
	);
};
