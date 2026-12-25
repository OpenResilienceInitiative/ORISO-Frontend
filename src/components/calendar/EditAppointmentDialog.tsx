/**
 * Termin-Info of one's own 1:1 appointment as the "Neuer Eintrag" dialog
 * (#2733, product owner 2 Dec 2026): the same form — month, Beginn/Ende,
 * Art Video/Telefon/Vor Ort/Chat — filled in with the appointment, so the
 * counsellor changes it where they made it, e.g. switches it to "Vor Ort".
 * The existing appointment actions sit under the form.
 *
 * Saving is one reschedule (UserService `PUT …/appointments/{id}` takes the
 * time and, optionally, the kind); the conversation gets the "verschoben"
 * notice only when the time changed.
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Stack } from '@mui/material';
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined';
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined';
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { useInvitationForm } from '../directInvitation/InvitationDialog';
import { CalendarEntryGlyph } from './CalendarEntryGlyph';
import { useEntryActionText } from './calendarMenus';
import {
	findConflicts,
	type AppointmentKind,
	type CalendarConversation,
	type CalendarEntry
} from './calendarModel';
import { useEntryLabel, useRangeFormat } from './useEntryLabel';

export interface EditAppointmentDialogProps {
	open: boolean;
	entry: CalendarEntry;
	/** Where the entry's conversation is found for its name and avatar. */
	conversations: CalendarConversation[];
	entries: CalendarEntry[];
	ownerId: string;
	now: Date;
	fullScreen?: boolean;
	saving?: boolean;
	onSave: (start: Date, end: Date, kind?: AppointmentKind) => void;
	onStart?: () => void;
	onChat?: () => void;
	onCancelAppointment?: () => void;
	/** The appointment's invitation link, copied as on the Termin-Info. */
	invitationUrl?: string;
	onClose: () => void;
}

/** The time or the Art changed: otherwise there is nothing to save. */
export const appointmentChanged = (
	entry: Pick<CalendarEntry, 'start' | 'end' | 'kind'>,
	start: Date,
	end: Date,
	kind?: AppointmentKind
) =>
	new Date(entry.start).getTime() !== start.getTime() ||
	new Date(entry.end).getTime() !== end.getTime() ||
	(kind !== undefined && kind !== entry.kind);

export type EditChange = 'none' | 'time' | 'kind' | 'both';

/** What the primary button names: "Termin verschieben", "Terminart ändern"… */
export const editChange = (
	entry: Pick<CalendarEntry, 'start' | 'end' | 'kind'>,
	current: { start?: Date; end?: Date; kind?: AppointmentKind }
): EditChange => {
	const time =
		(current.start !== undefined &&
			current.start.getTime() !== new Date(entry.start).getTime()) ||
		(current.end !== undefined &&
			current.end.getTime() !== new Date(entry.end).getTime());
	const kind = current.kind !== undefined && current.kind !== entry.kind;
	if (time && kind) return 'both';
	if (time) return 'time';
	if (kind) return 'kind';
	return 'none';
};

export const EditAppointmentDialog = ({
	open,
	entry,
	conversations,
	entries,
	ownerId,
	now,
	fullScreen,
	saving,
	onSave,
	onStart,
	onChat,
	onCancelAppointment,
	invitationUrl,
	onClose
}: EditAppointmentDialogProps) => {
	const { t } = useTranslation();
	const { label: actionLabel } = useEntryActionText(entry);
	const [copied, setCopied] = React.useState(false);
	const format = useRangeFormat();
	const label = useEntryLabel();
	const start = new Date(entry.start);
	const end = new Date(entry.end);
	const known = conversations.find((c) => c.sessionId === entry.sessionId);
	const conversation: CalendarConversation | undefined =
		known ??
		(entry.sessionId !== undefined
			? { sessionId: entry.sessionId, username: entry.title ?? '' }
			: undefined);
	// The appointment itself is no conflict with its new time.
	const others = entries.filter((e) => e.id !== entry.id);

	const form = useInvitationForm({
		variant: 'appointment',
		mode: 'edit',
		initial: { start, end, kind: entry.kind },
		// Shown, not known: the counsellor may change both.
		known: { slot: false, kind: false },
		withKind: true,
		conversations: {
			options: conversation
				? [
						{
							sessionId: conversation.sessionId,
							label: conversation.username,
							detail: conversation.detail,
							avatar: conversation.avatar
						}
					]
				: [],
			initial: conversation?.sessionId
		},
		dateLayout: 'month',
		conflicts: (range) => {
			const found = findConflicts(range, others, ownerId);
			return found.length
				? {
						note: t('calendar.dialog.conflict', {
							list: found
								.map(
									(c) =>
										`${label(c)} (${format(c.start, c.end)})`
								)
								.join(', ')
						}),
						actionLabel: t('calendar.dialog.saveAnyway')
					}
				: undefined;
		},
		now,
		description: format(start, end),
		// The menus' "Verschieben" glyph for editing, not the Art's.
		icon: <EventRepeatOutlinedIcon />,
		testIds: {
			root: 'calendar-edit-appointment',
			submit: 'calendar-edit-appointment-save'
		},
		saving,
		onSubmit: (value) => {
			if (!value.appointment) return;
			const { start: nextStart, end: nextEnd } = value.appointment;
			if (!appointmentChanged(entry, nextStart, nextEnd, value.kind)) {
				onClose();
				return;
			}
			onSave(nextStart, nextEnd, value.kind);
		},
		onClose
	});
	const moveLabel = t('sessionList.timeline.appointment.dialog.moveAction');
	const change = editChange(entry, form.current);
	const actions = (form.actions ?? []).map((action) =>
		action.label === moveLabel
			? {
					...action,
					label: t(`calendar.dialog.editSave.${change}`),
					disabled: action.disabled || change === 'none'
				}
			: action
	);

	return (
		<M3Dialog
			open={open}
			data-testid={form.testId}
			title={t('calendar.dialog.editTitle')}
			description={form.description}
			icon={form.icon}
			width={680}
			fullScreen={fullScreen}
			onClose={onClose}
			closeLabel={t('app.close')}
			actions={actions}
			footerContent={
				onStart || onChat || onCancelAppointment || invitationUrl ? (
					<Stack
						direction="row"
						spacing={1}
						flexWrap="wrap"
						useFlexGap
						alignItems="center"
						// Clear of the divider above, like the action row below.
						sx={{ pt: 2 }}
						data-testid="calendar-edit-appointment-more"
					>
						{onStart && (
							<Button
								variant="text"
								startIcon={<CalendarEntryGlyph entry={entry} />}
								onClick={onStart}
								sx={{
									borderRadius: 999,
									textTransform: 'none'
								}}
							>
								{actionLabel('start')}
							</Button>
						)}
						{onChat && (
							<Button
								variant="text"
								startIcon={<ChatOutlinedIcon />}
								onClick={onChat}
								sx={{
									borderRadius: 999,
									textTransform: 'none'
								}}
							>
								{t('calendar.entryMenu.chat')}
							</Button>
						)}
						{invitationUrl && (
							<Button
								variant="outlined"
								startIcon={<LinkRoundedIcon />}
								onClick={() =>
									void navigator.clipboard
										?.writeText(invitationUrl)
										.then(() => setCopied(true))
								}
								data-testid="calendar-edit-appointment-copy"
								sx={{
									borderRadius: 999,
									textTransform: 'none'
								}}
							>
								{copied
									? t('calendar.info.copied')
									: t('directLink.copy')}
							</Button>
						)}
						{onCancelAppointment && (
							<Button
								variant="text"
								color="error"
								startIcon={<EventBusyOutlinedIcon />}
								onClick={onCancelAppointment}
								sx={{
									borderRadius: 999,
									textTransform: 'none'
								}}
							>
								{t('calendar.entryMenu.cancel')}
							</Button>
						)}
					</Stack>
				) : undefined
			}
		>
			<div className="calendarNewEntry">{form.content}</div>
		</M3Dialog>
	);
};
