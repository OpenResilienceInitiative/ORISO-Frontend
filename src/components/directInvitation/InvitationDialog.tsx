/**
 * The one form for a Direkteinladung, for "Termin anlegen" in a 1:1
 * conversation and for a calendar appointment (#2252, decision 5: one
 * appointment type, one shared dialog). Presentational: it validates and
 * hands the value to `onSubmit`; saving, API errors and notices belong to
 * the caller.
 *
 * Every door shows the same sections in the same order and asks only what
 * it does not know yet:
 *
 *   Beratung (calendar only) → Termin → Art → Weitere Personen per Link
 *   einladen → link settings → conflict note
 *
 * - `variant="invitation"`: date optional. Without one, every person who
 *   opens the link gets their own conversation; with one, they share one
 *   appointment conversation, valid until end + validity.
 * - `variant="appointment"`: date required. `allowGuestInvite` adds the
 *   section "Weitere Personen per Link einladen" (e.g. an interpreter).
 *   With `onOpenLink` (the calendar's "Neuer Eintrag", FE#2510 *2) the
 *   date is optional too: "Mit Termin" off hands the Art over to the open,
 *   non-expiring invitation link of "Chat erstellen".
 *
 * `useInvitationForm` is the form without its frame, so the calendar's
 * "Neuer Eintrag" can show it as its "Termin" tab; `InvitationDialog` is the
 * frame "Chat erstellen" and the 1:1 use.
 */
import * as React from 'react';
import { useId, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { useTranslation } from 'react-i18next';
import { ToggleButton, ToggleButtonGroup } from '@mui/material';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import { OrisoCalendar } from '../form/OrisoCalendar';
import { OrisoDatePicker } from '../form/OrisoDatePicker';
import { OrisoSelect } from '../form/OrisoSelect';
import { OrisoPersonSelect } from '../form/OrisoPersonSelect';
import type { AvatarChoice } from '../../utils/avatarChoice';
import { OrisoTimePicker } from '../form/OrisoTimePicker';
import { OrisoTextField } from '../form/OrisoTextField';
import { M3Dialog, type M3DialogAction } from '../m3Dialog/M3Dialog';
import { Switch } from '../Switch';
import { appointmentSlotError } from '../sessionsList/timeline/conversationAppointments';
import { clockRange, MAX_APPOINTMENT_MINUTES } from '../calendar/clockRange';
import { useNextDayConfirmation } from '../calendar/useNextDayConfirmation';
import { AppointmentKindTiles } from '../calendar/AppointmentKindTiles';
import {
	DEFAULT_APPOINTMENT_KIND,
	type AppointmentKind
} from '../calendar/calendarModel';
import { useDayLabels } from '../calendar/useEntryLabel';
import {
	ACCESS_FOR_GUEST_ACCOUNT_MODE,
	DEFAULT_LINK_SETTINGS,
	GUEST_ACCOUNT_MODE_FOR_ACCESS,
	INVITATION_ACCESS,
	type InvitationAccess,
	type InvitationDialogValue,
	MEDIUM_FOR_KIND,
	type InvitationPreset,
	type InvitationSlot
} from './invitationModel';
import {
	DIRECT_LINK_NAME_MAX,
	type DirectLinkMedium
} from '../conversationCreate/directLink/directLink';
import { ValidityStepper } from './ValidityStepper';
import { ScheduleRows } from '../conversationCreate/circle/ScheduleRows';
import type { GroupChatModality } from '../groupChat/createChatHelpers';
import { GuestAccountModeSelect } from '../guestAccountMode/GuestAccountModeSelect';
import {
	type GuestAccountMode,
	guestAccountModeWithin
} from '../guestAccountMode/guestAccountMode';
import '../conversationCreate/directLink/directLink.styles.scss';
import './directInvitation.styles.scss';

const SLOT = 'sessionList.timeline.appointment.dialog';
const KEYS = 'directInvitation.dialog';
const DEFAULT_MINUTES = 60;
const LATE_FALLBACK_HOUR = 10;
/** #2358: wheel and arrow keys on a time field move it by half an hour. */
const TIME_STEP_MINUTES = 30;

/**
 * #2358: a new appointment starts today, at the next half hour that is
 * still ahead ("Mit Termin" preselects today instead of tomorrow 10:00).
 * A new appointment never wraps midnight, so when that hour would not end
 * today (from 22:30), it falls back to tomorrow 10:00 as before.
 */
const nextHalfHour = (now?: Date) => {
	const base = dayjs(now);
	const start = base
		.startOf('hour')
		.add(base.minute() < 30 ? 30 : 60, 'minute');
	return start.add(DEFAULT_MINUTES, 'minute').isSame(base, 'day')
		? start
		: base.add(1, 'day').startOf('day').hour(LATE_FALLBACK_HOUR);
};
/** The "Beratung" choice that hands over to a Direkteinladung. */
const NEW_PERSON = 'new-person';

const at = (day: Dayjs | null, time: Dayjs | null) =>
	day && time
		? day
				.hour(time.hour())
				.minute(time.minute())
				.second(0)
				.millisecond(0)
				.toDate()
		: null;

/** The field's clock time is the stored one's, to the minute. */
const sameClock = (time: Dayjs | null, stored?: Date) =>
	!!time &&
	!!stored &&
	time.hour() === stored.getHours() &&
	time.minute() === stored.getMinutes();

/**
 * The Beginn and Ende fields on one date. With the stored clock times
 * unchanged (`keepSpan`), the stored range keeps its days, also when it is
 * moved to another date (review on the cross-midnight fix). Otherwise an
 * Ende not after the Beginn is on the next day (clockRange).
 */
const pickedSlot = (
	day: Dayjs | null,
	startTime: Dayjs | null,
	endTime: Dayjs | null,
	keepSpan: boolean,
	endDays: number
): Partial<InvitationSlot> => {
	if (!day || !startTime || !endTime)
		return { start: at(day, startTime) ?? undefined };
	if (keepSpan)
		return {
			start: at(day, startTime) ?? undefined,
			end: at(day.add(endDays, 'day'), endTime) ?? undefined
		};
	const range = clockRange(day, startTime, endTime);
	return { start: range.start, end: range.end };
};

export type InvitationDialogVariant = 'invitation' | 'appointment';

export interface InvitationDialogInitial {
	start?: Date;
	end?: Date;
	/** Invitation variant: open with the date section switched on. */
	withAppointment?: boolean;
	/** Appointment variant: open with "invite more people" switched on. */
	inviteOthers?: boolean;
	validityMinutes?: number;
	access?: InvitationAccess;
	knock?: boolean;
	/** With `withKind`: the preselected Art (default video). */
	kind?: AppointmentKind;
	/** FE#2597 *1, with `media`: the medium chosen on the card. */
	medium?: DirectLinkMedium;
	/** FE#2926, with `linkDetails` when editing: the link's topic id. */
	topic?: string;
	/** FE#2926, with `linkDetails` when editing: the link's name. */
	name?: string;
}

/** Door C (calendar): the conversation is not known yet. */
export interface InvitationConversationChoice {
	options: {
		sessionId: number;
		label: string;
		/** Second line in the picker, e.g. topic and postcode. */
		detail?: string;
		avatar?: {
			userId?: string;
			username?: string;
			choice?: AvatarChoice | null;
		};
	}[];
	initial?: number;
	/**
	 * Offers "Neue Person per Direkteinladung …": hands the time and Art to
	 * the Direkteinladung of "Chat erstellen" (door A) instead of saving.
	 */
	onInviteNewPerson?: (preset: InvitationPreset) => void;
}

/** What a conflict with other entries means for this slot. */
export interface InvitationConflict {
	/** Already translated, e.g. "Überschneidet sich mit: …". */
	note: string;
	/** The primary action while it conflicts, e.g. "Trotzdem anlegen". */
	actionLabel: string;
}

export interface InvitationFormProps {
	variant: InvitationDialogVariant;
	/** `edit`: change an existing invitation / move an appointment. */
	mode?: 'create' | 'edit';
	initial?: InvitationDialogInitial;
	/** Appointment variant only: offer "Weitere Personen per Link einladen". */
	allowGuestInvite?: boolean;
	/**
	 * The media "Direkteinladung erlauben" allows. With the Art, the link's
	 * medium is the Art's (`MEDIUM_FOR_KIND`): chat links may be allowed
	 * while video links are not. Absent: no restriction per medium.
	 */
	inviteMedia?: readonly DirectLinkMedium[];
	/**
	 * ORISO-Admin#1560: the guest account modes the Träger allows for a
	 * medium (`useGuestAccountModes`). With one mode the access choice
	 * becomes a line that says it; with none given all three are offered.
	 */
	guestAccountModesFor?: (
		medium: DirectLinkMedium
	) => readonly GuestAccountMode[];
	/** The link's medium when it is not the Art's (a new or edited direct link). */
	linkMedium?: DirectLinkMedium;
	/** Called with a validated value. The dialog stays open; the caller closes it. */
	onSubmit: (value: InvitationDialogValue) => void;
	onClose: () => void;
	/** The caller is saving: the primary action waits. */
	saving?: boolean;
	/** Already-translated error from the caller (e.g. the API refused). */
	error?: string;
	/** Appointment variant: ask the Art (Vor Ort, Video, Telefon, Chat). */
	withKind?: boolean;
	/** Ask for the conversation first (the calendar does not know it). */
	conversations?: InvitationConversationChoice;
	/**
	 * What the door already knows and does not ask again: a calendar slot
	 * gives the time (`initial.start`/`end`), a slot with a kind the Art.
	 */
	known?: { slot?: boolean; kind?: boolean };
	/** `month`: the month next to the fields (the calendar's "+"); default a date field. */
	dateLayout?: 'field' | 'month';
	/** Overlaps with the counsellor's other entries for a slot, if any. */
	conflicts?: (slot: InvitationSlot) => InvitationConflict | undefined;
	/** "Now" for the past check; stories and tests pin it. */
	now?: Date;
	/** Replaces the frame's description, e.g. the calendar slot's range. */
	description?: React.ReactNode;
	/** Replaces the icon above the title, e.g. the slot's kind. */
	icon?: React.ReactNode;
	/** Test ids the door's own tests rely on. */
	testIds?: { root?: string; submit?: string };
	/** Product-tour anchors for the calendar exercise. */
	tourTargets?: Partial<
		Record<'form' | 'conversation' | 'time' | 'kind', string>
	>;
	/** A guided step is still explaining the inputs before submission. */
	submitDisabled?: boolean;
	/**
	 * #2494 *1: what the "Chat erstellen" card asks before a new link (topic,
	 * optional name), so a door outside "Gespräche" (the calendar) creates
	 * the Direkteinladung in this one popup. The topic choice shows only
	 * with more than one topic; the value carries `linkDetails`.
	 */
	linkDetails?: {
		topics: { value: string; label: string }[];
		/** The topics could not load: say so and offer a retry in place. */
		loadFailed?: boolean;
		onRetry?: () => void;
	};
	/**
	 * Appointment variant, new entry without a known slot: offers "Mit
	 * Termin". Switched off, the action hands the Art to the open
	 * invitation link (no date, no conversation, valid until deleted).
	 */
	onOpenLink?: (preset: { kind?: AppointmentKind }) => void;
	/**
	 * #2783: the Beratungsstellen that offer the link's topic. A counsellor in
	 * several agencies with the same topic must choose one — picking the first
	 * silently put a Live-Chat invitation into another agency. Called with the
	 * topic chosen in this dialog (`linkDetails`), else with `undefined`. The
	 * choice shows only with more than one option; the value carries
	 * `agencyId` whenever there is at least one.
	 */
	agencyChoice?: {
		optionsFor: (topic?: string) => { value: string; label: string }[];
	};
	/**
	 * With `onOpenLink`: told the "Mit Termin" setting on each submit, so
	 * the next form can open with it (`initial.withAppointment`).
	 */
	onWithAppointmentUsed?: (withAppointment: boolean) => void;
	/**
	 * FE#2597 *1 (Frank, 30 Nov: "Tag, Beginn, Dauer, Medium"): a new
	 * Direkteinladung offers its medium as a row beside the date rows; the
	 * value carries `medium`. Without it there is no medium row.
	 */
	media?: readonly DirectLinkMedium[];
}

/* The Gesprächskreis rows speak GroupChatModality; a link has its own. */
const MODALITY_OF: Record<DirectLinkMedium, GroupChatModality> = {
	CHAT: 'TEXT',
	AUDIO: 'AUDIO',
	VIDEO: 'VIDEO'
};
const MEDIUM_OF: Record<GroupChatModality, DirectLinkMedium> = {
	TEXT: 'CHAT',
	AUDIO: 'AUDIO',
	VIDEO: 'VIDEO'
};

/**
 * Elapsed minutes from start to end, also beyond one day (an edited link
 * keeps its stored range); an end not after the start is the next day.
 */
export const durationMinutes = (
	start: Dayjs | null,
	end: Dayjs | null
): number => {
	if (!start || !end) return DEFAULT_MINUTES;
	// Elapsed minutes between the instants, not clock fields: across a
	// change to or from summer time an hour stays an hour (review on #2612).
	const direct = end.diff(start, 'minute');
	if (direct > 0) return direct;
	// Otherwise the end is a clock time on the start's day, or the next day
	// when it is not later.
	const sameDay = start.hour(end.hour()).minute(end.minute());
	const endAt = sameDay.isAfter(start) ? sameDay : sameDay.add(1, 'day');
	return endAt.diff(start, 'minute');
};

export interface InvitationDialogProps extends InvitationFormProps {
	/** M3 full-screen presentation on phones; the caller picks the breakpoint. */
	fullScreen?: boolean;
}

/** The form without its frame: what the frame shows around it and the content. */
export interface InvitationForm {
	title: string;
	description: React.ReactNode;
	icon: React.ReactNode;
	width: number;
	actions: M3DialogAction[];
	content: React.ReactNode;
	testId: string;
	/** What the form holds now (time and Art). */
	current: { start?: Date; end?: Date; kind: AppointmentKind };
}

/** The calendar's "+": the month to pick the day ("da müsste dann der Kalender sein"). */
const InvitationMonth = ({
	value,
	onChange,
	now
}: {
	value: Dayjs | null;
	onChange: (day: Dayjs | null) => void;
	now?: Date;
}) => {
	const dayLabels = useDayLabels();
	return (
		<div className="invitationDialog__month">
			<OrisoCalendar
				value={value}
				onChange={onChange}
				minDate={dayjs(now).startOf('day')}
				weekStart={1}
				dayLabels={dayLabels}
				disableContainer
			/>
		</div>
	);
};

export const useInvitationForm = ({
	variant,
	mode = 'create',
	initial = {},
	allowGuestInvite = false,
	inviteMedia,
	guestAccountModesFor,
	linkMedium,
	onSubmit,
	onClose,
	saving = false,
	error,
	withKind = false,
	conversations,
	known = {},
	dateLayout = 'field',
	conflicts,
	now,
	description,
	icon,
	testIds = {},
	tourTargets,
	submitDisabled,
	onOpenLink,
	onWithAppointmentUsed,
	linkDetails,
	agencyChoice,
	media
}: InvitationFormProps): InvitationForm => {
	const { t } = useTranslation();
	const id = useId();
	const isInvitation = variant === 'invitation';
	const slotKnown = Boolean(known.slot && initial.start && initial.end);
	const initialStart = initial.start
		? dayjs(initial.start)
		: nextHalfHour(now);
	/* FE#2510 *2: the calendar's date is optional; without it, the open link. */
	const offersOpenLink =
		!isInvitation && Boolean(onOpenLink) && mode === 'create' && !slotKnown;
	const [withAppointment, setWithAppointment] = useState(
		isInvitation
			? Boolean(initial.withAppointment ?? initial.start)
			: !offersOpenLink || initial.withAppointment !== false
	);
	const [inviteOthers, setInviteOthers] = useState(
		Boolean(initial.inviteOthers)
	);
	/* Days from the given start to the given end: 1 for 23:00 to 00:00. */
	const initialEndDays =
		initial.start && initial.end
			? dayjs(initial.end)
					.startOf('day')
					.diff(dayjs(initial.start).startOf('day'), 'day')
			: 0;
	const [day, setDay] = useState<Dayjs | null>(initialStart);
	const [startTime, setStartTime] = useState<Dayjs | null>(initialStart);
	const [endTime, setEndTime] = useState<Dayjs | null>(
		initial.end
			? dayjs(initial.end)
			: initialStart.add(DEFAULT_MINUTES, 'minute')
	);
	/* Given start and end whose clock times are unchanged keep their day
	   span: an edit of a range over midnight or several days, also moved
	   to another date, is not shortened. */
	const keepSpan =
		!!initial.start &&
		!!initial.end &&
		sameClock(startTime, initial.start) &&
		sameClock(endTime, initial.end);
	/* #2358: setting Beginn moves Ende to Beginn + 1 h. An Ende not after
	   the Beginn is on the next day (clockRange, Frank 2026-12-04). The
	   time field also commits its unchanged value on blur; that must keep
	   a custom Ende. */
	const changeStartTime = (next: Dayjs | null) => {
		const moved = next?.format('HH:mm') !== startTime?.format('HH:mm');
		setStartTime(next);
		if (next && moved) {
			setEndTime(next.add(DEFAULT_MINUTES, 'minute'));
		}
	};
	/* FE#2597 *1: a medium row only when the door offers more than one. */
	const mediumRow =
		isInvitation && mode === 'create' && (media?.length ?? 0) > 1;
	const [medium, setMedium] = useState<DirectLinkMedium | undefined>(
		initial.medium ?? media?.[0]
	);
	const [kind, setKind] = useState<AppointmentKind>(
		initial.kind ?? DEFAULT_APPOINTMENT_KIND
	);
	const [conversation, setConversation] = useState<string>(
		conversations?.initial === undefined
			? ''
			: String(conversations.initial)
	);
	const [validity, setValidity] = useState(
		initial.validityMinutes ?? DEFAULT_LINK_SETTINGS.validityMinutes
	);
	const [access, setAccess] = useState<InvitationAccess>(
		initial.access ?? DEFAULT_LINK_SETTINGS.access
	);
	const [knock, setKnock] = useState(
		initial.knock ?? DEFAULT_LINK_SETTINGS.knock
	);
	const [changedLink, setChangedLink] = useState({
		validityMinutes: false,
		access: false,
		knock: false
	});
	const [formError, setFormError] = useState<{
		text: string;
		field?: 'conversation' | 'topic' | 'agency';
	}>();
	const [pickedTopic, setPickedTopic] = useState(initial.topic ?? '');
	const [linkName, setLinkName] = useState(initial.name ?? '');
	const detailTopics = linkDetails?.topics ?? [];
	const topic =
		detailTopics.length === 1 ? detailTopics[0].value : pickedTopic;
	const topicLabel = detailTopics.find((o) => o.value === topic)?.label;
	const [pickedAgency, setPickedAgency] = useState('');
	const agencyOptions =
		agencyChoice?.optionsFor(
			linkDetails ? topic || undefined : undefined
		) ?? [];
	const agency =
		agencyOptions.length === 1
			? agencyOptions[0].value
			: agencyOptions.some((o) => o.value === pickedAgency)
				? pickedAgency
				: '';

	const openLink = offersOpenLink && !withAppointment;
	const newPerson = !openLink && conversation === NEW_PERSON;
	/* The backend refuses a link whose medium is not allowed, after the
	   appointment was stored: such an Art offers no link and says why. */
	const kindMediumOff =
		withKind &&
		inviteMedia !== undefined &&
		!inviteMedia.includes(MEDIUM_FOR_KIND[kind]);
	const invitingOthers = inviteOthers && !kindMediumOff;
	/* #1560: the access the Träger allows for this link's medium. A stored
	   or default value it no longer allows is shown and sent as the one the
	   server would use, never as a choice the server refuses. */
	/* FE#2597 *1: with a Medium row the link gets the medium chosen there,
	   so its allowed types follow that choice, not the card's medium. */
	const accessMedium = withKind
		? MEDIUM_FOR_KIND[kind]
		: media && medium
			? medium
			: linkMedium;
	const allowedAccess =
		accessMedium && guestAccountModesFor
			? INVITATION_ACCESS.filter((value) =>
					guestAccountModesFor(accessMedium).includes(
						GUEST_ACCOUNT_MODE_FOR_ACCESS[value]
					)
				)
			: INVITATION_ACCESS;
	const shownAccess = allowedAccess.includes(access)
		? access
		: ACCESS_FOR_GUEST_ACCOUNT_MODE[
				guestAccountModeWithin(
					GUEST_ACCOUNT_MODE_FOR_ACCESS[access],
					allowedAccess.map(
						(value) => GUEST_ACCOUNT_MODE_FOR_ACCESS[value]
					)
				)
			];
	const showLinkSettings =
		isInvitation ||
		(allowGuestInvite && invitingOthers && !newPerson && !openLink);
	/* A known slot keeps its own end date (23:00 to midnight, over night). */
	/* FE#2597 *1: the rows give Dauer, so the end is start + Dauer, also
	   past midnight. */
	const rowStart = at(day, startTime);
	const slot: Partial<InvitationSlot> = slotKnown
		? { start: initial.start, end: initial.end }
		: isInvitation && dateLayout !== 'month'
			? {
					start: rowStart ?? undefined,
					end: rowStart
						? dayjs(rowStart)
								.add(
									durationMinutes(startTime, endTime),
									'minute'
								)
								.toDate()
						: undefined
				}
			: pickedSlot(day, startTime, endTime, keepSpan, initialEndDays);
	/* Only a range the person typed into Beginn and Ende is checked for
	   its length and asked about when it ends the next day: not a known
	   slot (no fields to change it), not the Dauer rows, and not a given
	   range whose clock times are unchanged. */
	const picked =
		!slotKnown && !(isInvitation && dateLayout !== 'month') && !keepSpan;
	const nextDay = useNextDayConfirmation(slot.start, slot.end, {
		ask: picked
	});
	const conflict =
		withAppointment && conflicts && slot.start && slot.end
			? conflicts({ start: slot.start, end: slot.end })
			: undefined;

	const submit = () => {
		if (openLink) {
			setFormError(undefined);
			onWithAppointmentUsed?.(false);
			onOpenLink?.(withKind ? { kind } : {});
			return;
		}
		let appointment: InvitationDialogValue['appointment'] = null;
		if (withAppointment) {
			const { start, end } = slot;
			/* An appointment which has already started may still be edited (for
			   example to extend its validity). Keep accepting its original start,
			   while a newly selected start must still be in the future. */
			const unchangedStart =
				mode === 'edit' &&
				Boolean(
					initial.start &&
						start?.getTime() === initial.start.getTime()
				);
			const problem = appointmentSlotError(
				{ start, end },
				unchangedStart && start
					? new Date(start.getTime() - 1)
					: (now ?? new Date()),
				picked ? MAX_APPOINTMENT_MINUTES : undefined
			);
			if (problem || !start || !end) {
				setFormError({ text: t(`${SLOT}.error.${problem}`) });
				return;
			}
			if (!nextDay.confirm()) {
				setFormError(undefined);
				return;
			}
			appointment = { start, end };
		}
		if (conversations && conversation === '') {
			setFormError({
				text: t('calendar.dialog.error.conversation'),
				field: 'conversation'
			});
			return;
		}
		if (linkDetails && !topic) {
			setFormError({
				text: t('directLink.card.topicLabel'),
				field: 'topic'
			});
			return;
		}
		if (agencyOptions.length > 1 && !agency) {
			setFormError({
				text: t('groupChat.create.agencySelect.label'),
				field: 'agency'
			});
			return;
		}
		/* #2494 *1 review: the Direkteinladung takes the Art's medium. An Art
		   whose medium is not allowed is refused here, never swapped for
		   another medium the counsellor did not choose. */
		if (newPerson && kindMediumOff) {
			setFormError({
				text: t(`${KEYS}.inviteOthersMediumOff`),
				field: 'conversation'
			});
			return;
		}
		setFormError(undefined);
		if (offersOpenLink) onWithAppointmentUsed?.(true);
		if (newPerson && appointment) {
			conversations?.onInviteNewPerson?.({
				...appointment,
				...(withKind ? { kind } : {})
			});
			return;
		}
		const initialAppointment = initial.start && initial.end;
		onSubmit({
			appointment,
			link: showLinkSettings
				? {
						validityMinutes: appointment ? validity : null,
						access: shownAccess,
						knock
					}
				: null,
			...(withKind ? { kind } : {}),
			medium: media ? medium : undefined,
			...(conversations ? { sessionId: Number(conversation) } : {}),
			agencyId: agency ? Number(agency) : undefined,
			...(linkDetails
				? {
						linkDetails: {
							topic,
							...(linkName.trim()
								? { name: linkName.trim() }
								: {})
						}
					}
				: {}),
			...(mode === 'edit'
				? {
						changed: {
							appointment: Boolean(
								appointment &&
									(!initialAppointment ||
										appointment.start.getTime() !==
											initial.start!.getTime() ||
										appointment.end.getTime() !==
											initial.end!.getTime())
							),
							/* A first appointment brings the validity the
							   dialog shows, chosen or not (FE#2926). */
							validityMinutes:
								appointment !== null &&
								(!initialAppointment ||
									changedLink.validityMinutes),
							/* #1560: a stored type the Träger no longer
							   allows is saved as the one shown. */
							access:
								changedLink.access || shownAccess !== access,
							knock: changedLink.knock
						}
					}
				: {})
		});
	};

	const title = isInvitation
		? t(`${KEYS}.${mode === 'edit' ? 'editTitle' : 'createTitle'}`)
		: t(`${SLOT}.${mode === 'edit' ? 'moveTitle' : 'createTitle'}`);
	const action = openLink
		? t(`${KEYS}.openLink.action`)
		: newPerson
			? t(`${KEYS}.newPerson.action`)
			: (conflict?.actionLabel ??
				(isInvitation
					? t(
							`${KEYS}.${mode === 'edit' ? 'saveAction' : 'createAction'}`
						)
					: t(
							`${SLOT}.${mode === 'edit' ? 'moveAction' : 'createAction'}`
						)));
	const shownError = formError?.text ?? error;
	const month = dateLayout === 'month' && withAppointment && !slotKnown;

	const switchRow = (
		key: string,
		checked: boolean,
		onChange: (next: boolean) => void,
		hint?: string,
		disabled = false
	) => (
		<div className="invitationDialog__switchRow">
			<span className="invitationDialog__switchText">
				<span id={`${id}-${key}`}>{t(`${KEYS}.${key}`)}</span>
				{hint && (
					<span
						id={`${id}-${key}-hint`}
						className="invitationDialog__hint"
					>
						{hint}
					</span>
				)}
			</span>
			<Switch
				checked={checked}
				onChange={onChange}
				disabled={disabled}
				aria-labelledby={`${id}-${key}`}
				aria-describedby={hint ? `${id}-${key}-hint` : undefined}
			/>
		</div>
	);

	const fields = (
		<div
			className="invitationDialog__fields"
			data-tour-target={tourTargets?.form}
		>
			{agencyOptions.length > 1 && !linkDetails && (
				<OrisoSelect
					label={t('groupChat.create.agencySelect.label')}
					value={agency}
					options={agencyOptions}
					onChange={(event) =>
						setPickedAgency(String(event.target.value))
					}
					error={formError?.field === 'agency'}
					fullWidth
				/>
			)}
			{linkDetails && (
				<section
					className="invitationDialog__details"
					data-section="details"
				>
					{linkDetails.loadFailed && (
						<p className="invitationDialog__error" role="alert">
							{t('groupChat.loadError.topics')}{' '}
							{linkDetails.onRetry && (
								<button
									type="button"
									onClick={linkDetails.onRetry}
								>
									{t('groupChat.loadError.retry')}
								</button>
							)}
						</p>
					)}
					{detailTopics.length > 1 && (
						<OrisoSelect
							label={t('directLink.card.topicLabel')}
							value={topic}
							options={detailTopics}
							onChange={(event) =>
								setPickedTopic(String(event.target.value))
							}
							error={formError?.field === 'topic'}
							fullWidth
						/>
					)}
					{agencyOptions.length > 1 && (
						<OrisoSelect
							label={t('groupChat.create.agencySelect.label')}
							value={agency}
							options={agencyOptions}
							onChange={(event) =>
								setPickedAgency(String(event.target.value))
							}
							error={formError?.field === 'agency'}
							fullWidth
						/>
					)}
					<OrisoTextField
						id={`${id}-name`}
						label={t('directLink.card.name')}
						placeholder={topicLabel}
						value={linkName}
						onChange={(event) => setLinkName(event.target.value)}
						helperText={t('directLink.card.nameHint')}
						inputProps={{ maxLength: DIRECT_LINK_NAME_MAX }}
						InputLabelProps={{ shrink: true }}
						size="small"
						fullWidth
					/>
				</section>
			)}
			{conversations && !openLink && (
				<section
					data-section="conversation"
					data-tour-target={tourTargets?.conversation}
				>
					<OrisoPersonSelect
						label={t('calendar.dialog.conversation')}
						value={conversation}
						options={[
							...conversations.options.map((option) => ({
								id: String(option.sessionId),
								name: option.label,
								secondary: option.detail,
								avatar: option.avatar
							})),
							...(conversations.onInviteNewPerson
								? [
										{
											id: NEW_PERSON,
											name: t(`${KEYS}.newPerson.option`),
											leading: (
												<PersonAddAlt1OutlinedIcon fontSize="small" />
											)
										}
									]
								: [])
						]}
						onChange={setConversation}
						error={formError?.field === 'conversation'}
						data-testid="invitation-conversation"
					/>
					{newPerson && (
						<p className="invitationDialog__hint" role="status">
							{t(`${KEYS}.newPerson.hint`)}
						</p>
					)}
				</section>
			)}
			{/* Editing keeps an appointment: the backend cannot drop one
			    from an invitation, only move it. An invitation without
			    one can get its first here (FE#2926). */}
			{isInvitation &&
				(mode !== 'edit' || !initial.start) &&
				switchRow(
					'withAppointment',
					withAppointment,
					setWithAppointment,
					t(
						`${KEYS}.${withAppointment ? 'withAppointmentHint' : 'withoutAppointmentHint'}`
					)
				)}
			{isInvitation &&
				!month &&
				((withAppointment && !slotKnown) || mediumRow) && (
					<section
						className="invitationDialog__slot invitationDialog__slot--rows"
						data-section="slot"
						data-testid="invitation-schedule-rows"
					>
						<ScheduleRows
							rows={[
								...(withAppointment && !slotKnown
									? (['date', 'time', 'duration'] as const)
									: []),
								...(mediumRow ? (['medium'] as const) : [])
							]}
							modalities={(media ?? []).map(
								(m) => MODALITY_OF[m]
							)}
							valuesAreChosen
							value={{
								startDate: day?.format('YYYY-MM-DD') ?? '',
								startTime: startTime?.format('HH:mm') ?? '',
								duration: durationMinutes(startTime, endTime),
								repeatCount: 1,
								interval: 'WEEKLY',
								modality: MODALITY_OF[medium ?? 'VIDEO']
							}}
							onChange={(next) => {
								const nextStart = next.startDate
									? dayjs(
											`${next.startDate}T${next.startTime || '12:00'}`
										)
									: null;
								setDay(nextStart);
								setStartTime(nextStart);
								setEndTime(
									nextStart
										? nextStart.add(next.duration, 'minute')
										: null
								);
								setMedium(MEDIUM_OF[next.modality]);
							}}
						/>
					</section>
				)}
			{!(isInvitation && !month) && withAppointment && !slotKnown && (
				<section
					className="invitationDialog__slot"
					data-section="slot"
					data-tour-target={tourTargets?.time}
				>
					{!month && (
						<OrisoDatePicker
							label={t(`${SLOT}.date`)}
							value={day}
							onChange={setDay}
							minDate={dayjs(now).startOf('day')}
							weekStart={1}
						/>
					)}
					<div className="invitationDialog__times">
						<OrisoTimePicker
							label={t(`${SLOT}.start`)}
							ampm={false}
							value={startTime}
							onChange={changeStartTime}
							stepMinutes={TIME_STEP_MINUTES}
							cancelLabel={t('app.cancel')}
						/>
						<OrisoTimePicker
							label={t(`${SLOT}.end`)}
							ampm={false}
							value={endTime}
							onChange={setEndTime}
							helperText={nextDay.hint}
							stepMinutes={TIME_STEP_MINUTES}
							cancelLabel={t('app.cancel')}
						/>
					</div>
				</section>
			)}
			{withKind && !known.kind && (
				<AppointmentKindTiles
					value={kind}
					onChange={setKind}
					tourTarget={tourTargets?.kind}
				/>
			)}
			{!isInvitation && allowGuestInvite && !newPerson && !openLink && (
				<section
					className="invitationDialog__invite"
					aria-labelledby={`${id}-inviteOthers`}
					data-section="invite"
				>
					{switchRow(
						'inviteOthers',
						invitingOthers,
						setInviteOthers,
						t(
							`${KEYS}.${
								kindMediumOff
									? 'inviteOthersMediumOff'
									: 'inviteOthersHint'
							}`
						),
						kindMediumOff
					)}
				</section>
			)}
			{showLinkSettings && (
				<div className="invitationDialog__link" data-section="link">
					{withAppointment && (
						<ValidityStepper
							value={validity}
							onChange={(value) => {
								setValidity(value);
								setChangedLink((before) => ({
									...before,
									validityMinutes: true
								}));
							}}
						/>
					)}
					{allowedAccess.length === 1 ? (
						<GuestAccountModeSelect
							className="invitationDialog__access"
							value={GUEST_ACCOUNT_MODE_FOR_ACCESS[shownAccess]}
							allowed={[
								GUEST_ACCOUNT_MODE_FOR_ACCESS[shownAccess]
							]}
							onChange={() => undefined}
						/>
					) : (
						<div className="invitationDialog__access">
							<span
								id={`${id}-access`}
								className="invitationDialog__label"
							>
								{t(`${KEYS}.access.label`)}
							</span>
							<ToggleButtonGroup
								exclusive
								fullWidth
								size="small"
								color="primary"
								aria-labelledby={`${id}-access`}
								value={shownAccess}
								onChange={(
									_event,
									value: InvitationAccess | null
								) => {
									/* Exclusive and required: a second click keeps it. */
									if (value) {
										setAccess(value);
										setChangedLink((before) => ({
											...before,
											access: true
										}));
									}
								}}
							>
								{allowedAccess.map((value) => (
									<ToggleButton
										key={value}
										value={value}
										sx={{ textTransform: 'none' }}
									>
										{t(`${KEYS}.access.${value}`)}
									</ToggleButton>
								))}
							</ToggleButtonGroup>
						</div>
					)}
					{switchRow(
						'knock',
						knock,
						(value) => {
							setKnock(value);
							setChangedLink((before) => ({
								...before,
								knock: true
							}));
						},
						t(`${KEYS}.knockHint`)
					)}
				</div>
			)}
			{conflict && (
				<p
					className="invitationDialog__hint"
					role="status"
					data-section="conflict"
				>
					{conflict.note}
				</p>
			)}
			{nextDay.question && (
				<p
					className="invitationDialog__question"
					role="alert"
					data-testid="appointment-next-day-question"
				>
					{nextDay.question}
				</p>
			)}
			{shownError && (
				<p className="invitationDialog__error" role="alert">
					{shownError}
				</p>
			)}
		</div>
	);

	return {
		title,
		/* What the form holds now, for a caller whose primary action
		   names the change (Termin bearbeiten, #2733). */
		current: { start: slot.start, end: slot.end, kind },
		/* FE#2510 *2: without a date the form describes the open link. */
		description: openLink
			? t(`${KEYS}.description`)
			: (description ??
				(isInvitation
					? t(`${KEYS}.description`)
					: t(`${SLOT}.description`))),
		/* Every creation dialog has an icon above its title (Frank *1). */
		icon: openLink ? (
			<LinkOutlinedIcon />
		) : (
			(icon ??
			(isInvitation ? <LinkOutlinedIcon /> : <EventOutlinedIcon />))
		),
		width: month ? 680 : 480,
		testId: testIds.root ?? 'invitation-dialog',
		actions: [
			{ label: t('app.cancel'), onClick: onClose },
			{
				label: nextDay.asking ? nextDay.confirmLabel : action,
				onClick: submit,
				primary: true,
				disabled:
					submitDisabled || saving || (openLink && kindMediumOff),
				busy: saving,
				...(testIds.submit ? { testId: testIds.submit } : {})
			}
		],
		content: (
			<div
				className={`invitationDialog${month ? ' invitationDialog--withMonth' : ''}${
					month && offersOpenLink
						? ' invitationDialog--withDateSwitch'
						: ''
				}`}
			>
				{/* FE#2510 *2: first, above the month on phones, so the
				    switch stays where it was when it is flipped. */}
				{offersOpenLink && (
					<div className="invitationDialog__dateSwitch">
						{switchRow(
							'withAppointment',
							withAppointment,
							setWithAppointment,
							withAppointment
								? undefined
								: t(`${KEYS}.openLink.hint`)
						)}
						{openLink && kindMediumOff && (
							<p
								className="invitationDialog__hint"
								aria-live="polite"
							>
								{t(`${KEYS}.openLink.mediumOff`)}
							</p>
						)}
					</div>
				)}
				{month && (
					<InvitationMonth value={day} onChange={setDay} now={now} />
				)}
				{fields}
			</div>
		)
	};
};

export const InvitationDialog = ({
	fullScreen = false,
	...props
}: InvitationDialogProps) => {
	const { t } = useTranslation();
	const form = useInvitationForm(props);
	return (
		<M3Dialog
			open
			data-testid={form.testId}
			title={form.title}
			description={form.description}
			icon={form.icon}
			width={form.width}
			fullScreen={fullScreen}
			onClose={props.onClose}
			closeLabel={t('app.close')}
			actions={form.actions}
		>
			{form.content}
		</M3Dialog>
	);
};
