/**
 * "Neuer Eintrag" (prototype v17): one dialog for "Neu" and every other way
 * to enter something, with the tabs Termin | Sperrzeit. "Termin" is the
 * shared invitation form (one flow with "Chat erstellen" and the 1:1's
 * "Termin anlegen"), "Sperrzeit" the blocker form; switching keeps what was
 * entered in the other. A counsellor also gets "Abwesenheit", a planned
 * absence over whole days (ORISO-Frontend#2303), and "Sprechzeit", the
 * weekly office hours of the Sprechstunden dialog (ORISO-Frontend#2494 *2b).
 * "Gruppentermin" picks two or more advice seekers for one appointment and
 * hands them to the group dialog (UserService#1845).
 *
 * The switch is a WAI-ARIA tab list, since it changes the form below: one
 * Tab stop on the selected tab, the arrow keys (wrapping), Home and End
 * move and select, and the form sits in the tab panel the tabs control
 * (review 4595635797).
 */
import * as React from 'react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { usePracticeActive } from '../../practice/usePracticeActive';
import { usePracticeControlsElement } from '../../practice/usePracticeControlsElement';
import { useCalendarInvitationForm } from './useCalendarInvitationForm';
import { useBlockerForm } from './BlockerDialog';
import { useAbsenceForm, type AbsenceDraft } from './AbsenceForm';
import { useColleagueAppointmentForm } from './ColleagueAppointmentForm';
import { useGroupPickForm } from './GroupAppointmentDialog';
import type { GroupParticipant } from './groupAppointment';
import { useConsultationHoursForm } from './ConsultationHoursDialog';
import {
	consultationHoursFromApi,
	type ConsultationHours,
	type OneOffConsultation
} from './calendarConsultationHours';
import type {
	InvitationPreset,
	OpenLinkPreset
} from '../directInvitation/invitationModel';
import type { DirectLinkMedium } from '../conversationCreate/directLink/directLink';
import type {
	AppointmentDraft,
	AppointmentKind,
	CalendarConversation,
	CalendarEntry,
	Colleague
} from './calendarModel';

export type NewEntryTab =
	| 'appointment'
	| 'blocker'
	| 'absence'
	| 'consultation';

export interface NewEntryDialogProps {
	open: boolean;
	renderCircle?: (
		slot: NewEntryDialogProps['slot'],
		back: () => void,
		done: () => void,
		onSubmittingChange: (pending: boolean) => void
	) => React.ReactNode;
	/** The tab it opens on. */
	initialTab: NewEntryTab;
	/** Preset range; without a kind the appointment tab offers the kind tiles. */
	slot?: { start: Date; end: Date; kind?: AppointmentKind };
	initialSessionId?: number;
	/** Blocker tab: weekdays ticked already. */
	initialWeekdays?: number[];
	initialAllDay?: boolean;
	initialNote?: string;
	conversations: CalendarConversation[];
	/**
	 * Colleagues one may meet instead of an advice seeker (FE#2305); with
	 * any, "Ratsuchende Person | Kolleg:in" sits next to the tabs.
	 */
	colleagues?: Colleague[];
	entries: CalendarEntry[];
	ownerId: string;
	now: Date;
	fullScreen?: boolean;
	onSaveAppointment: (draft: AppointmentDraft) => void;
	onSaveBlocker: (drafts: AppointmentDraft[]) => void;
	/** "Arbeitszeit festlegen" under the blocker form. */
	onWorkingHours?: () => void;
	/**
	 * Saves a planned absence; without it there is no "Abwesenheit" tab
	 * (ORISO-Frontend#2303).
	 */
	onSaveAbsence?: (draft: AbsenceDraft) => void;
	/** The absence the profile holds already, to edit it here. */
	initialAbsence?: Partial<AbsenceDraft>;
	/**
	 * The stored Sprechstunden; with them and `onSaveConsultationHours`
	 * the tab "Sprechzeit" edits them (FE#2494 *2b).
	 */
	consultationHours?: ConsultationHours;
	onSaveConsultationHours?: (hours: ConsultationHours) => void;
	/** A Sprechzeit save is on its way. */
	savingConsultationHours?: boolean;
	/** "Einmalig": releases the chosen stretch once (FE#2494 *2b). */
	onSaveOneOffConsultation?: (oneOff: OneOffConsultation) => void;
	/** The last one-off save met a Sperrzeit the form could not see. */
	oneOffBlockerConflict?: { start: Date; end: Date };
	/** One's released one-offs, to list, check against and withdraw. */
	oneOffConsultations?: OneOffConsultation[];
	onWithdrawOneOffConsultation?: (oneOff: OneOffConsultation) => void;
	/** Termin: "Weitere Personen per Link einladen", as in the 1:1. */
	allowGuestInvite?: boolean;
	/** Termin: the media "Direkteinladung erlauben" allows (the Art's medium). */
	inviteMedia?: readonly DirectLinkMedium[];
	/** Termin: "Neue Person per Direkteinladung …" opens "Chat erstellen". */
	onInviteNewPerson?: (preset: InvitationPreset) => void;
	/** FE#2510 *2: "Mit Termin" off creates the open invitation link. */
	onCreateOpenLink?: (preset: OpenLinkPreset) => void;
	/**
	 * Counsellors (UserService#1845): with it, "Gruppentermin" sits next to
	 * "Ratsuchende Person"; "Weiter" hands the picked people over.
	 */
	onGroupAppointment?: (participants: GroupParticipant[]) => void;
	onClose: () => void;
}

const TABS: NewEntryTab[] = [
	'appointment',
	'consultation',
	'blocker',
	'absence'
];

/** The form's start while the office hours are not passed. */
const NO_CONSULTATION_HOURS = consultationHoursFromApi(undefined);

type WithWhom = 'conversation' | 'colleague' | 'group' | 'circle';

/** Which tab a key moves to, from the index of the selected one among `count`. */
const TAB_KEYS: Partial<Record<string, (at: number, count: number) => number>> =
	{
		ArrowRight: (at, count) => (at + 1) % count,
		ArrowLeft: (at, count) => (at - 1 + count) % count,
		Home: () => 0,
		End: (_at, count) => count - 1
	};

export const NewEntryDialog = ({
	open,
	renderCircle,
	initialTab,
	slot,
	initialSessionId,
	initialWeekdays,
	initialAllDay,
	initialNote,
	conversations,
	colleagues = [],
	entries,
	ownerId,
	now,
	fullScreen,
	onSaveAppointment,
	onSaveBlocker,
	onWorkingHours,
	onSaveAbsence,
	initialAbsence,
	consultationHours,
	onSaveConsultationHours,
	savingConsultationHours,
	onSaveOneOffConsultation,
	oneOffBlockerConflict,
	oneOffConsultations,
	onWithdrawOneOffConsultation,
	allowGuestInvite,
	inviteMedia,
	onInviteNewPerson,
	onCreateOpenLink,
	onGroupAppointment,
	onClose
}: NewEntryDialogProps) => {
	const { t } = useTranslation();
	const isPracticing = usePracticeActive();
	const practiceControls = usePracticeControlsElement(open && isPracticing);
	const [tab, setTab] = useState<NewEntryTab>(initialTab);
	const [step, setStep] = useState<'entry' | 'settings' | 'returned'>(
		'entry'
	);
	const circleChoice = useRef<HTMLButtonElement>(null);
	const [circleSubmitting, setCircleSubmitting] = useState(false);
	React.useEffect(() => {
		if (step === 'returned') circleChoice.current?.focus();
	}, [step]);
	const [withWhom, setWithWhom] = useState<WithWhom>('conversation');
	const ids = useId();
	const tabId = (value: NewEntryTab) => `${ids}-tab-${value}`;
	const panelId = `${ids}-panel`;
	const tabRefs = useRef<Partial<Record<NewEntryTab, HTMLButtonElement>>>({});
	// "Abwesenheit" only where an absence can be stored (#2303),
	// "Sprechzeit" only where the office hours were read (#2494 *2b).
	const tabs = TABS.filter(
		(value) =>
			(value !== 'absence' || onSaveAbsence) &&
			(value !== 'consultation' ||
				(consultationHours && onSaveConsultationHours))
	);
	const shown = tabs.includes(tab) ? tab : 'appointment';
	const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		const step = TAB_KEYS[event.key];
		if (!step) return;
		event.preventDefault();
		const next = tabs[step(tabs.indexOf(shown), tabs.length)];
		setTab(next);
		tabRefs.current[next]?.focus();
	};
	/* The shared invitation form of "Chat erstellen" and the 1:1. */
	const appointment = useCalendarInvitationForm({
		slot,
		initialSessionId,
		conversations,
		entries,
		ownerId,
		now,
		onSave: onSaveAppointment,
		allowGuestInvite,
		inviteMedia,
		onInviteNewPerson,
		onCreateOpenLink,
		onClose
	});
	const blocker = useBlockerForm({
		slot: slot && { start: slot.start, end: slot.end },
		entries,
		ownerId,
		now,
		initialWeekdays,
		initialAllDay,
		initialNote,
		onWorkingHours,
		onSave: onSaveBlocker,
		onClose
	});
	const absence = useAbsenceForm({
		slot: slot && { start: slot.start, end: slot.end },
		initialAbsence,
		entries,
		ownerId,
		now,
		onSave: (draft) => onSaveAbsence?.(draft),
		onClose
	});
	const consultation = useConsultationHoursForm({
		hours: consultationHours ?? NO_CONSULTATION_HOURS,
		saving: savingConsultationHours,
		onSave: (hours) => onSaveConsultationHours?.(hours),
		onSaveOneOff: onSaveOneOffConsultation,
		slot: initialTab === 'consultation' ? slot : undefined,
		entries,
		blockerConflict: oneOffBlockerConflict,
		oneOffs: oneOffConsultations,
		onWithdrawOneOff: onWithdrawOneOffConsultation,
		now,
		onClose
	});
	const colleague = useColleagueAppointmentForm({
		slot,
		colleagues,
		entries,
		ownerId,
		now,
		onSave: onSaveAppointment,
		onClose
	});
	const group = useGroupPickForm({
		conversations,
		entries,
		ownerId,
		now,
		onNext: (participants) => onGroupAppointment?.(participants),
		onClose
	});
	const form =
		shown === 'appointment'
			? withWhom === 'colleague'
				? colleague
				: withWhom === 'group'
					? group
					: appointment
			: shown === 'consultation'
				? consultation
				: shown === 'blocker'
					? blocker
					: absence;
	// "Ratsuchende Person | Kolleg:in" on the line of the tabs (Frank,
	// 2026-11-17: "alles in eine Linie").
	const WITH_WHOM: WithWhom[] = ['conversation'];
	if (colleagues.length) WITH_WHOM.push('colleague');
	if (onGroupAppointment) WITH_WHOM.push('group');
	if (renderCircle) WITH_WHOM.push('circle');
	const showWithWhom = shown === 'appointment' && WITH_WHOM.length > 1;
	const circle =
		shown === 'appointment' && withWhom === 'circle' && renderCircle;
	// A radio group: one Tab stop, the arrow keys move and select.
	const onWithWhomKeyDown = (
		event: React.KeyboardEvent<HTMLButtonElement>
	) => {
		const step = TAB_KEYS[event.key];
		if (!step) return;
		event.preventDefault();
		const next =
			WITH_WHOM[step(WITH_WHOM.indexOf(withWhom), WITH_WHOM.length)];
		setWithWhom(next);
		event.currentTarget.parentElement
			?.querySelector<HTMLButtonElement>(
				`[data-cy="calendar-dialog-with-${next}"]`
			)
			?.focus();
	};

	return (
		<M3Dialog
			open={open}
			data-testid={form.testId}
			reachableOutside={practiceControls}
			title={t(
				step === 'settings'
					? 'groupChat.circle.title'
					: 'calendar.dialog.createTitle'
			)}
			description={
				step === 'settings' || circle ? undefined : form.description
			}
			icon={form.icon}
			width={step === 'settings' ? 840 : 680}
			bottomSheet={fullScreen}
			motion={fullScreen ? 'bottom-sheet' : undefined}
			onClose={() => {
				if (!circleSubmitting) onClose();
			}}
			closeLabel={t('app.close')}
			actions={
				step === 'settings'
					? undefined
					: circle
						? [
								{
									label: t('app.next'),
									primary: true,
									onClick: () => setStep('settings')
								}
							]
						: form.actions
			}
		>
			{step !== 'entry' && renderCircle && (
				<React.Activity
					mode={step === 'settings' ? 'visible' : 'hidden'}
				>
					{renderCircle(
						slot,
						() => setStep('returned'),
						onClose,
						setCircleSubmitting
					)}
				</React.Activity>
			)}
			{step !== 'settings' && (
				<div className="calendarNewEntry">
					<div className="calendarNewEntry__head">
						<span
							aria-hidden="true"
							className="calendarDialog__label"
						>
							{t('calendar.dialog.entryKind')}
						</span>
						<div
							className="calendarNewEntry__tabs"
							role="tablist"
							aria-label={t('calendar.dialog.entryKind')}
						>
							{tabs.map((value) => (
								<button
									key={value}
									ref={(el) => {
										if (el) tabRefs.current[value] = el;
										else delete tabRefs.current[value];
									}}
									type="button"
									role="tab"
									id={tabId(value)}
									className="calendarNewEntry__tab"
									aria-selected={shown === value}
									aria-controls={panelId}
									tabIndex={shown === value ? 0 : -1}
									onClick={() => setTab(value)}
									onKeyDown={onTabKeyDown}
									data-cy={`calendar-new-tab-${value}`}
								>
									{t(`calendar.dialog.tabs.${value}`)}
								</button>
							))}
						</div>
						{showWithWhom && (
							<>
								<span
									aria-hidden="true"
									className="calendarDialog__label"
								>
									{t('calendar.dialog.withWhom')}
								</span>
								<div
									className="calendarNewEntry__tabs calendarDialog__with"
									role="radiogroup"
									aria-label={t('calendar.dialog.withWhom')}
								>
									{WITH_WHOM.map((value) => (
										<button
											key={value}
											type="button"
											role="radio"
											ref={
												value === 'circle'
													? circleChoice
													: undefined
											}
											className="calendarNewEntry__tab"
											aria-checked={withWhom === value}
											tabIndex={
												withWhom === value ? 0 : -1
											}
											onClick={() => setWithWhom(value)}
											onKeyDown={onWithWhomKeyDown}
											data-cy={`calendar-dialog-with-${value}`}
										>
											{t(
												{
													conversation:
														'calendar.dialog.withConversation',
													colleague:
														'calendar.dialog.withColleague',
													group: 'calendar.groupAppointment.label',
													circle: 'groupChat.circle.title'
												}[value]
											)}
										</button>
									))}
								</div>
							</>
						)}
					</div>
					<div
						role="tabpanel"
						id={panelId}
						aria-labelledby={tabId(shown)}
					>
						{circle ? (
							<div className="calendarNewEntry__circle">
								{t('groupChat.circle.subtitle')}
							</div>
						) : (
							form.content
						)}
					</div>
				</div>
			)}
		</M3Dialog>
	);
};
