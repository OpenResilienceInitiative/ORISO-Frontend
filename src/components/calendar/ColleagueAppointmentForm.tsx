/**
 * "Termin" with a colleague instead of an advice seeker (FE#2305, Frank
 * 2026-11-17: "Was ist, wenn ich einfach mit einem Kollegen sprechen
 * will?"). "Neuer Eintrag" switches to this form with "Ratsuchende Person |
 * Kolleg:in"; the advice-seeker side stays the shared invitation form.
 *
 * UserService opens (or reuses) the private internal chat of the two. Where
 * the Träger allows no internal chat with that colleague, only "Vor Ort" is
 * offered ("dann zeigst du halt einfach nur einen Vor-Ort-Termin an").
 */
import * as React from 'react';
import { useMemo, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { useTranslation } from 'react-i18next';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import { OrisoCalendar } from '../form/OrisoCalendar';
import { OrisoTimePicker } from '../form/OrisoTimePicker';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { OrisoPersonSelect } from '../form/OrisoPersonSelect';
import { colleagueAvatarIdentityOf } from './calendarAvatar';
import { AppointmentKindTiles } from './AppointmentKindTiles';
import { FacetIcon } from './CalendarEntryGlyph';
import type { AppointmentFormProps, DialogForm } from './dialogForm';
import {
	daySpan,
	draftError,
	findConflicts,
	isWholeDays,
	APPOINTMENT_KINDS,
	type AppointmentDraft,
	type AppointmentKind,
	type Colleague
} from './calendarModel';
import { useDayLabels, useEntryLabel, useRangeFormat } from './useEntryLabel';
import { clockRange, MAX_APPOINTMENT_MINUTES } from './clockRange';
import { useNextDayConfirmation } from './useNextDayConfirmation';
// The form carries the calendarDialog classes: it is also opened outside
// the calendar page (Supervision side chat, FE#2494), where nothing else
// loads them ("MitDeveloper Supervisor" on Staging, 2026-12-04).
import './calendar.styles.scss';

const join = (day: Dayjs | null, time: Dayjs | null, original?: Date) => {
	if (!day || !time) return undefined;
	const minute = day
		.hour(time.hour())
		.minute(time.minute())
		.second(0)
		.millisecond(0);
	// The picker displays minutes. A roster edit preserves the stored instant.
	return original && minute.isSame(original, 'minute')
		? original
		: minute.toDate();
};

/** The picker's clock time is the stored one's, to the minute. */
const sameClock = (time: Dayjs | null, at?: Date) =>
	!!time &&
	!!at &&
	time.hour() === at.getHours() &&
	time.minute() === at.getMinutes();

const ONSITE_ONLY: AppointmentKind[] = ['onsite'];

/**
 * One `OrisoPersonSelect` per chosen person and one empty row to add the
 * next, until everybody of `optionIds` is chosen. Removing (`select(key,
 * '')`) drops the row. Shared with the group appointment's picker.
 */
export const usePersonRows = (initial: string[], optionIds: string[]) => {
	const [rows, setRows] = useState(() =>
		[...initial, ''].map((id, key) => ({ id, key }))
	);
	const ids = rows.map((row) => row.id).filter(Boolean);
	const select = (key: number, id: string) =>
		setRows((current) => {
			if (!id) return current.filter((row) => row.key !== key || !row.id);
			const updated = current.map((row) =>
				row.key === key ? { ...row, id } : row
			);
			if (updated.every((row) => row.id))
				updated.push({
					id: '',
					key: current[current.length - 1].key + 1
				});
			return updated;
		});
	return {
		rows:
			optionIds.some((id) => !ids.includes(id)) || !ids.length
				? rows
				: rows.filter((row) => row.id),
		ids,
		select
	};
};

export interface ColleagueAppointmentFormProps
	extends Omit<AppointmentFormProps, 'conversations' | 'initialSessionId'> {
	/** The calendar's colleague list (calendar reach). */
	colleagues: Colleague[];
	initialIds?: string[];
	/**
	 * FE#2494: the colleague is given, e.g. the supervisor of a Supervision
	 * room. The form shows the name instead of the choice.
	 */
	fixedColleague?: { id: string; displayName: string };
	/** Says who the fixed colleague is, e.g. "Supervisor:in". */
	fixedColleagueLabel?: string;
	/**
	 * The kinds offered; all four unless narrowed, e.g. by the call gates of
	 * the Supervision chat (product owner, 2026-11-25). The default kind is
	 * the first of them.
	 */
	kinds?: readonly AppointmentKind[];
}

export const useColleagueAppointmentForm = ({
	slot,
	colleagues,
	initialIds,
	fixedColleague,
	fixedColleagueLabel,
	kinds: offeredKinds = APPOINTMENT_KINDS,
	entries,
	ownerId,
	now,
	onSave,
	onClose
}: ColleagueAppointmentFormProps): DialogForm => {
	const dayLabels = useDayLabels();
	const { t } = useTranslation();
	const format = useRangeFormat();
	const label = useEntryLabel();
	// A month selection covers whole days: the times are still asked. A
	// timed slot keeps its end date (23:00 to midnight, or over night).
	const timedSlot =
		slot && (initialIds || !isWholeDays(slot)) ? slot : undefined;
	const timed = !!timedSlot && !initialIds;
	const initial = timedSlot
		? dayjs(timedSlot.start)
		: (slot ? dayjs(slot.start) : dayjs(now).add(1, 'day'))
				.hour(10)
				.minute(0);
	const span = timedSlot ? daySpan(timedSlot.start, timedSlot.end) : 0;
	const [day, setDay] = useState<Dayjs | null>(initial);
	const [start, setStart] = useState<Dayjs | null>(initial);
	const [end, setEnd] = useState<Dayjs | null>(
		timedSlot ? dayjs(timedSlot.end) : initial.add(1, 'hour')
	);
	const [kind, setKind] = useState<AppointmentKind>(slot?.kind ?? 'video');
	const {
		rows: selectableRows,
		ids,
		select: selectColleague
	} = usePersonRows(
		initialIds ?? (fixedColleague ? [fixedColleague.id] : []),
		colleagues.map((c) => c.id)
	);
	const colleagueId = ids[0];
	const [showError, setShowError] = useState(false);

	const onsiteOnly = colleagues.some(
		(c) => ids.includes(c.id) && c.internalChat === false
	);
	const kinds = onsiteOnly ? ONSITE_ONLY : offeredKinds;
	// A kind that is not offered is never saved: fall back to the first one.
	const chosenKind: AppointmentKind = kinds.includes(kind) ? kind : kinds[0];

	// A timed slot, or an edit whose clock times are unchanged, keeps its
	// day span (an edit may move it to another day). Otherwise the Ende is
	// on the Beginn's day, or on the next one when it is not later
	// (clockRange, Frank 2026-12-04).
	const keepsSpan =
		timed ||
		(!!initialIds &&
			sameClock(start, slot?.start) &&
			sameClock(end, slot?.end));
	const picked =
		!keepsSpan && day && start && end
			? clockRange(day, start, end)
			: undefined;
	const draft: Partial<AppointmentDraft> = {
		type: 'appointment',
		start: join(day, start, initialIds ? slot?.start : undefined),
		end: picked
			? picked.end
			: join(
					day ? day.add(span, 'day') : null,
					end,
					initialIds ? slot?.end : undefined
				),
		kind: chosenKind,
		colleagueId: colleagueId || undefined,
		...(ids.length > 1 && { colleagueIds: ids })
	};
	// UserService checks both the saved meeting and the proposed start.
	const locked =
		initialIds &&
		slot &&
		(slot.start <= now || (draft.start && draft.start <= now));
	const checked = locked
		? 'past'
		: draftError(draft, now, picked ? MAX_APPOINTMENT_MINUTES : undefined);
	const nextDay = useNextDayConfirmation(draft.start, draft.end, {
		ask: !!picked
	});
	const error = checked === 'conversation' ? 'colleague' : checked;
	const conflicts = useMemo(
		() =>
			draft.start && draft.end
				? findConflicts(
						{ start: draft.start, end: draft.end },
						entries,
						ownerId
					)
				: [],
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[draft.start?.getTime(), draft.end?.getTime(), entries, ownerId]
	);

	const save = () => {
		if (error) {
			setShowError(true);
			return;
		}
		if (!nextDay.confirm()) return;
		onSave(draft as AppointmentDraft);
	};

	return {
		testId: 'calendar-colleague-appointment-dialog',
		description: timedSlot
			? format(timedSlot.start, timedSlot.end)
			: t('calendar.dialog.colleagueDescription'),
		icon: slot?.kind ? (
			<FacetIcon facet={slot.kind} />
		) : (
			<EventOutlinedIcon />
		),
		width: slot ? 400 : 680,
		actions: [
			{ label: t('app.cancel'), onClick: onClose },
			{
				label: nextDay.asking
					? nextDay.confirmLabel
					: t(
							conflicts.length
								? 'calendar.dialog.saveAnyway'
								: initialIds
									? 'app.save'
									: 'calendar.dialog.save'
						),
				onClick: save,
				primary: true,
				testId: 'calendar-appointment-save'
			}
		],
		content: (
			<div
				className={`calendarDialog${slot && !initialIds ? '' : ' calendarDialog--withMonth'}`}
			>
				{(!slot || initialIds) && (
					<div className="calendarDialog__month">
						<OrisoCalendar
							value={day}
							onChange={setDay}
							minDate={dayjs(now).startOf('day')}
							weekStart={1}
							dayLabels={dayLabels}
							disableContainer
						/>
					</div>
				)}
				<div className="calendarDialog__fields">
					{fixedColleague ? (
						<p
							className="calendarDialog__fixedColleague"
							data-cy="calendar-dialog-fixed-colleague"
						>
							<span className="calendarDialog__fixedColleagueLabel">
								{fixedColleagueLabel ??
									t('calendar.dialog.colleague')}
							</span>
							<span className="calendarDialog__fixedColleagueName">
								{fixedColleague.displayName}
							</span>
						</p>
					) : (
						selectableRows.map(({ id, key }, i) => (
							<div key={key}>
								<OrisoPersonSelect
									label={
										i === 0
											? t('calendar.dialog.colleague')
											: id
												? t(
														'calendar.dialog.colleague'
													) +
													' ' +
													(i + 1)
												: t(
														'calendar.dialog.addColleague'
													)
									}
									value={id}
									options={colleagues
										.filter(
											(c) =>
												c.id === id ||
												!ids.includes(c.id)
										)
										.map((c) => ({
											id: c.id,
											name: c.displayName,
											// The username tells two of the same name
											// apart; the centre says where they work.
											secondary:
												[
													c.secondaryLabel,
													c.agencyShort ??
														c.agencyName
												]
													.filter(Boolean)
													.join(' · ') || undefined,
											keywords: [c.agencyName],
											// US#1849: as every counsellor, the
											// motif they picked, else initials;
											// never the seekers' derived animal.
											avatar: colleagueAvatarIdentityOf(c)
										}))}
									onChange={(next) =>
										selectColleague(key, next)
									}
									error={showError && error === 'colleague'}
									data-testid={
										i === 0
											? 'calendar-dialog-colleague'
											: undefined
									}
								/>
								{id && ids.length > 1 && (
									<button
										type="button"
										onClick={() => selectColleague(key, '')}
									>
										{t('calendar.dialog.removePerson', {
											name:
												colleagues.find(
													(c) => c.id === id
												)?.displayName ?? i + 1
										})}
									</button>
								)}
							</div>
						))
					)}
					<p className="calendarDialog__note">
						{t(
							onsiteOnly
								? 'calendar.dialog.onsiteOnly'
								: ids.length > 1
									? 'calendar.dialog.teamHint'
									: 'calendar.dialog.colleagueHint'
						)}
					</p>
					{!timed && (
						<div className="calendarDialog__times">
							<OrisoTimePicker
								label={t('calendar.dialog.start')}
								ampm={false}
								value={start}
								onChange={setStart}
								cancelLabel={t('app.cancel')}
							/>
							<OrisoTimePicker
								label={t('calendar.dialog.end')}
								ampm={false}
								value={end}
								onChange={setEnd}
								helperText={nextDay.hint}
								cancelLabel={t('app.cancel')}
							/>
						</div>
					)}
					{(!slot?.kind || onsiteOnly || initialIds) && (
						<AppointmentKindTiles
							value={chosenKind}
							onChange={setKind}
							kinds={kinds}
						/>
					)}
					{conflicts.length > 0 && (
						<p className="calendarDialog__note" role="status">
							{t('calendar.dialog.conflict', {
								list: conflicts
									.map(
										(c) =>
											`${label(c)} (${format(c.start, c.end)})`
									)
									.join(', ')
							})}
						</p>
					)}
					{nextDay.question && (
						<p
							className="calendarDialog__question"
							role="alert"
							data-testid="appointment-next-day-question"
						>
							{nextDay.question}
						</p>
					)}
					{showError && error && (
						<p className="calendarDialog__error" role="alert">
							{t(`calendar.dialog.error.${error}`)}
						</p>
					)}
				</div>
			</div>
		)
	};
};

export function EditMeetingDialog(props: ColleagueAppointmentFormProps) {
	const form = useColleagueAppointmentForm(props);
	const { t } = useTranslation();
	return (
		<M3Dialog
			open
			title={t('calendar.dialog.editMeeting')}
			icon={form.icon}
			width={680}
			onClose={props.onClose}
			closeLabel={t('app.close')}
			actions={form.actions}
		>
			{form.content}
		</M3Dialog>
	);
}
