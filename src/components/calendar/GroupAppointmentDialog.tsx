/**
 * "Gruppentermin" (UserService#1845): one appointment with several advice
 * seekers, from the people picked in the search. The same pieces as the
 * colleague form (month, times, Art tiles), plus an optional title.
 *
 * Who is invited never changes: moving keeps the people, and the dialog
 * says that changing them means cancelling and creating a new one. Each
 * advice seeker sees only their own invitation. Someone with several
 * conversations gets a choice of which one is invited; saving waits for it.
 *
 * On a wide screen "Neuer Eintrag" → "Gruppentermin" picks the people
 * first (`useGroupPickForm`), then this dialog takes over with the time
 * chosen there.
 */
import * as React from 'react';
import { useMemo, useState } from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import { useTranslation } from 'react-i18next';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { OrisoCalendar } from '../form/OrisoCalendar';
import { OrisoTimePicker } from '../form/OrisoTimePicker';
import { OrisoTextField } from '../form/OrisoTextField';
import { OrisoPersonSelect } from '../form/OrisoPersonSelect';
import { OrisoSelect } from '../form/OrisoSelect';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { AppointmentKindTiles } from './AppointmentKindTiles';
import { usePersonRows } from './ColleagueAppointmentForm';
import { peopleOf } from './calendarSearchModel';
import type { DialogForm } from './dialogForm';
import {
	APPOINTMENT_KINDS,
	draftError,
	findConflicts,
	isWholeDays,
	type AppointmentKind,
	type CalendarConversation,
	type CalendarEntry,
	type GroupAppointmentDraft
} from './calendarModel';
import {
	chosenSessionIds,
	groupParticipantsOf,
	type GroupParticipant
} from './groupAppointment';
import { useDayLabels, useEntryLabel, useRangeFormat } from './useEntryLabel';

const ONSITE_ONLY: AppointmentKind[] = ['onsite'];
/** UserService stores at most this many characters. */
const TITLE_MAX = 255;

const at = (day: Dayjs | null, time: Dayjs | null, original?: Date) => {
	if (!day || !time) return undefined;
	if (
		original &&
		day.isSame(original, 'day') &&
		time.isSame(original, 'minute')
	)
		return original;
	return day
		.hour(time.hour())
		.minute(time.minute())
		.second(0)
		.millisecond(0)
		.toDate();
};

export interface GroupAppointmentDialogProps {
	participants: GroupParticipant[];
	/** Moving one: its time, Art and title; the people stay as they are. */
	initial?: {
		start: Date;
		end: Date;
		kind?: AppointmentKind;
		title?: string;
	};
	/** Creating from "Neuer Eintrag": the time (and Art) chosen there. */
	slot?: { start: Date; end: Date; kind?: AppointmentKind };
	/**
	 * The Träger allows digital group appointments (`/availability`);
	 * without it only "Vor Ort" is offered.
	 */
	digital: boolean;
	/** For the overlap note; a moved one without itself. */
	entries: CalendarEntry[];
	ownerId: string;
	now: Date;
	fullScreen?: boolean;
	/** The save is on its way. */
	saving?: boolean;
	onSave: (draft: GroupAppointmentDraft) => void;
	onClose: () => void;
}

export const GroupAppointmentDialog = ({
	participants,
	initial,
	slot,
	digital,
	entries,
	ownerId,
	now,
	fullScreen,
	saving,
	onSave,
	onClose
}: GroupAppointmentDialogProps) => {
	const { t } = useTranslation();
	const dayLabels = useDayLabels();
	const label = useEntryLabel();
	const format = useRangeFormat();
	// A month selection covers whole days: the times are still asked.
	const timed = initial ?? (slot && !isWholeDays(slot) ? slot : undefined);
	const first = timed
		? dayjs(timed.start)
		: (slot ? dayjs(slot.start) : dayjs(now).add(1, 'day'))
				.hour(10)
				.minute(0);
	const [day, setDay] = useState<Dayjs | null>(first);
	const [start, setStart] = useState<Dayjs | null>(first);
	const [end, setEnd] = useState<Dayjs | null>(
		timed ? dayjs(timed.end) : first.add(1, 'hour')
	);
	const kinds = digital ? APPOINTMENT_KINDS : ONSITE_ONLY;
	const [kind, setKind] = useState<AppointmentKind>(
		initial?.kind ??
			(slot?.kind && kinds.includes(slot.kind) ? slot.kind : kinds[0])
	);
	// A changed policy requires an explicit selection before a different kind is saved.
	const kindAllowed = kinds.includes(kind);
	const [title, setTitle] = useState(initial?.title ?? '');
	const [showError, setShowError] = useState(false);
	// Per name: the conversation chosen for someone with several.
	const [chosen, setChosen] = useState<Record<string, number>>({});
	const sessionIds = chosenSessionIds(participants, chosen);
	const chat = t('calendar.phoneSearch.chat');
	const caseLabel = (cases: GroupParticipant['cases'], i: number) => {
		const text = cases[i].detail ?? chat;
		// Two alike ("Chat", or one topic twice) get their number.
		return cases.filter((c) => (c.detail ?? chat) === text).length > 1
			? `${text} (${i + 1})`
			: text;
	};

	const startAt = at(day, start, initial?.start);
	// The date picker sets the start day. Preserve the existing end-day offset during an edit.
	const endDay =
		day && initial
			? day.add(
					dayjs(initial.end)
						.startOf('day')
						.diff(dayjs(initial.start).startOf('day'), 'day'),
					'day'
				)
			: day;
	const endAt = at(endDay, end, initial?.end);
	// The draft's time rules without a conversation: the people are given.
	const error = draftError(
		{ type: 'blocker', start: startAt, end: endAt },
		now
	);
	const changed =
		!!initial &&
		(startAt?.getTime() !== initial.start.getTime() ||
			endAt?.getTime() !== initial.end.getTime() ||
			kind !== initial.kind);
	const conflicts = useMemo(
		() =>
			startAt && endAt
				? findConflicts(
						{ start: startAt, end: endAt },
						entries,
						ownerId
					)
				: [],
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[startAt?.getTime(), endAt?.getTime(), entries, ownerId]
	);

	const save = () => {
		if (!sessionIds || !kindAllowed) return;
		if (error || !startAt || !endAt) {
			setShowError(true);
			return;
		}
		onSave({
			sessionIds,
			start: startAt,
			end: endAt,
			kind,
			...(title.trim() && { title: title.trim() })
		});
	};

	return (
		<M3Dialog
			open
			data-testid="calendar-group-appointment-dialog"
			title={t(
				initial
					? 'calendar.groupAppointment.editTitle'
					: 'calendar.groupAppointment.createTitle'
			)}
			description={t('calendar.groupAppointment.description')}
			icon={<GroupsOutlinedIcon />}
			width={680}
			fullScreen={fullScreen}
			onClose={onClose}
			closeLabel={t('app.close')}
			actions={[
				{ label: t('app.cancel'), onClick: onClose },
				{
					label: t(
						conflicts.length
							? 'calendar.dialog.saveAnyway'
							: initial
								? 'app.save'
								: 'calendar.dialog.save'
					),
					onClick: save,
					primary: true,
					disabled: saving || !sessionIds || !kindAllowed,
					busy: saving,
					testId: 'calendar-group-appointment-save'
				}
			]}
		>
			<div className="calendarDialog calendarDialog--withMonth">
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
				<div className="calendarDialog__fields">
					<div
						className="calendarDialog__fixedColleague"
						data-cy="calendar-group-participants"
					>
						<span className="calendarDialog__fixedColleagueLabel">
							{t('calendar.groupAppointment.participants', {
								count: participants.length
							})}
						</span>
						<ul className="calendarDialog__participants">
							{participants.map((p) => (
								<li
									key={p.cases[0].sessionId}
									className="calendarDialog__fixedColleagueName"
								>
									{p.name}
								</li>
							))}
						</ul>
					</div>
					{participants
						.filter((p) => p.cases.length > 1)
						.map((p) => (
							<OrisoSelect
								key={p.name}
								label={t(
									'calendar.groupAppointment.caseLabel',
									{
										name: p.name
									}
								)}
								value={String(chosen[p.name] ?? '')}
								options={p.cases.map((c, i) => ({
									value: String(c.sessionId),
									label: caseLabel(p.cases, i)
								}))}
								onChange={(event) =>
									setChosen((all) => ({
										...all,
										[p.name]: Number(event.target.value)
									}))
								}
								helperText={t(
									'calendar.groupAppointment.caseHint',
									{ name: p.name }
								)}
							/>
						))}
					<p className="calendarDialog__note">
						{t(
							initial
								? 'calendar.groupAppointment.peopleLocked'
								: 'calendar.groupAppointment.privacy'
						)}
					</p>
					<OrisoTextField
						label={t('calendar.groupAppointment.titleLabel')}
						value={title}
						onChange={(event) =>
							setTitle(event.target.value.slice(0, TITLE_MAX))
						}
						fullWidth
					/>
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
							cancelLabel={t('app.cancel')}
						/>
					</div>
					<AppointmentKindTiles
						value={kind}
						onChange={setKind}
						kinds={kinds}
					/>
					{!digital && (
						<p
							className="calendarDialog__note"
							data-cy="calendar-group-onsite-only"
							data-testid="calendar-group-onsite-only"
						>
							{t('calendar.groupAppointment.onsiteOnly')}
						</p>
					)}
					{changed && (
						<output className="calendarDialog__note">
							{t('calendar.groupAppointment.answersReset')}
						</output>
					)}
					{conflicts.length > 0 && (
						<output className="calendarDialog__note">
							{t('calendar.dialog.conflict', {
								list: conflicts
									.map(
										(c) =>
											`${label(c)} (${format(c.start, c.end)})`
									)
									.join(', ')
							})}
						</output>
					)}
					{showError && error && (
						<p className="calendarDialog__error" role="alert">
							{t(`calendar.dialog.error.${error}`)}
						</p>
					)}
				</div>
			</div>
		</M3Dialog>
	);
};

export interface GroupPickFormProps {
	/** The conversations that take a new appointment, as for "Termin". */
	conversations: CalendarConversation[];
	entries: CalendarEntry[];
	ownerId: string;
	now: Date;
	/** Two or more picked, one conversation each: on to the group dialog. */
	onNext: (participants: GroupParticipant[]) => void;
	onClose: () => void;
}

/**
 * "Neuer Eintrag" → "Gruppentermin": the advice seekers, one picker each,
 * as the colleague form picks several colleagues.
 */
export const useGroupPickForm = ({
	conversations,
	entries,
	ownerId,
	now,
	onNext,
	onClose
}: GroupPickFormProps): DialogForm => {
	const { t } = useTranslation();
	const askers = useMemo(
		() =>
			peopleOf({ ownerId, now, entries, conversations, colleagues: [] }),
		[ownerId, now, entries, conversations]
	);
	const { rows, ids, select } = usePersonRows(
		[],
		askers.map((p) => p.id)
	);
	const [showError, setShowError] = useState(false);
	const picked = ids.flatMap((id) => askers.filter((p) => p.id === id));
	const participants =
		picked.length > 1
			? groupParticipantsOf(picked, conversations)
			: undefined;
	const person = t('calendar.dialog.withConversation');

	return {
		testId: 'calendar-group-pick-dialog',
		description: t('calendar.groupAppointment.description'),
		icon: <GroupsOutlinedIcon />,
		width: 680,
		actions: [
			{ label: t('app.cancel'), onClick: onClose },
			{
				label: t('app.next'),
				primary: true,
				onClick: () =>
					participants ? onNext(participants) : setShowError(true),
				testId: 'calendar-group-pick-next'
			}
		],
		content: (
			<div className="calendarDialog">
				<div className="calendarDialog__fields">
					{rows.map(({ id, key }, i) => (
						<div key={key}>
							<OrisoPersonSelect
								label={
									i === 0
										? person
										: id
											? `${person} ${i + 1}`
											: t(
													'calendar.groupAppointment.addPerson'
												)
								}
								value={id}
								options={askers
									.filter(
										(p) =>
											p.id === id || !ids.includes(p.id)
									)
									.map((p) => ({
										id: p.id,
										name: p.name,
										avatar: p.avatar
									}))}
								onChange={(next) => select(key, next)}
								error={showError && !participants}
								data-testid={
									i === 0 ? 'calendar-group-pick' : undefined
								}
							/>
							{id && ids.length > 1 && (
								<button
									type="button"
									onClick={() => select(key, '')}
								>
									{t('calendar.dialog.removePerson', {
										name:
											askers.find((p) => p.id === id)
												?.name ?? i + 1
									})}
								</button>
							)}
						</div>
					))}
					<p className="calendarDialog__note">
						{t('calendar.groupAppointment.privacy')}
					</p>
					{showError && !participants && (
						<p className="calendarDialog__error" role="alert">
							{t(
								picked.length > 1
									? 'calendar.groupAppointment.caseSelection'
									: 'calendar.groupAppointment.pickError'
							)}
						</p>
					)}
				</div>
			</div>
		)
	};
};
