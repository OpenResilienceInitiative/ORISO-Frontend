/**
 * "Erinnerung" for an appointment (#2733), from the appointment card's ⋮.
 *
 * Two ways, each a checkbox: "Benachrichtigung" (the browser's push) and
 * "E-Mail". Push that is off in this browser shows why and the way to turn
 * it on; e-mail is only offered when the person has an address and the
 * Träger allows e-mail notifications — otherwise it is not there at all.
 * The lead time: quick picks (1 Tag, 1 Std, 15 Min) and − / + to adjust.
 */
import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	Box,
	Button,
	Checkbox,
	Chip,
	FormControlLabel,
	IconButton,
	Link,
	Stack,
	Typography
} from '@mui/material';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import {
	REMINDER_DELIVERY_AVAILABLE,
	type AppointmentReminder,
	type ReminderChannel
} from '../../api/appointmentReminder';

/** The quick picks, in minutes. */
export const LEAD_PRESETS = [1440, 60, 15] as const;
export const DEFAULT_LEAD = 60;
const MIN_LEAD = 5;
const MAX_LEAD = 7 * 1440;

/** − / + move in steps that fit the size: 5 min, 15 min, then hours. */
export const stepLead = (minutes: number, direction: 1 | -1): number => {
	const step = (value: number) =>
		value < 60 ? 5 : value < 240 ? 15 : value < 1440 ? 60 : 1440;
	const size = direction > 0 ? step(minutes) : step(minutes - 1);
	const next = Math.round((minutes + direction * size) / size) * size;
	return Math.min(MAX_LEAD, Math.max(MIN_LEAD, next));
};

/** "1 Tag", "2 Std 30 Min", "15 Min" in the reader's language. */
export const useLeadLabel = () => {
	const { t } = useTranslation();
	return (minutes: number) => {
		const days = Math.floor(minutes / 1440);
		const hours = Math.floor((minutes % 1440) / 60);
		const rest = minutes % 60;
		return [
			days && t('message.appointmentReminder.lead.days', { count: days }),
			hours &&
				t('message.appointmentReminder.lead.hours', { count: hours }),
			rest &&
				t('message.appointmentReminder.lead.minutes', { count: rest })
		]
			.filter(Boolean)
			.join(' ');
	};
};

/** The browser's notification permission: granted, default or denied. */
export type PushState = NotificationPermission;

export interface AppointmentReminderDialogProps {
	open: boolean;
	/** "Mi 2. Dez 18:00–19:00" */
	slotText: string;
	appointmentKey: string;
	start: Date;
	/** The browser's notification permission ("denied" also if unsupported). */
	pushState: PushState;
	/** Asks the browser for permission; resolves with the new state. */
	onRequestPush?: () => Promise<PushState>;
	/** Where the notification settings are. */
	settingsHref: string;
	/** An address and the Träger allows e-mail; otherwise no e-mail option. */
	emailAvailable: boolean;
	initial?: AppointmentReminder | null;
	fullScreen?: boolean;
	onSave: (reminder: AppointmentReminder) => void;
	onRemove?: () => void;
	onClose: () => void;
}

const sectionSx = {
	fontSize: 14,
	fontWeight: 600,
	letterSpacing: '0.1px',
	color: 'var(--m3-on-surface, #1a1c1e)'
} as const;
const hintSx = {
	fontSize: 14,
	lineHeight: '20px',
	color: 'var(--m3-on-surface-variant, #444748)'
} as const;

export const AppointmentReminderDialog = ({
	open,
	slotText,
	appointmentKey,
	start,
	pushState: initialPushState,
	onRequestPush,
	settingsHref,
	emailAvailable,
	initial,
	fullScreen,
	onSave,
	onRemove,
	onClose
}: AppointmentReminderDialogProps) => {
	const { t } = useTranslation();
	const leadLabel = useLeadLabel();
	const [pushState, setPushState] = useState(initialPushState);
	const [channels, setChannels] = useState<ReminderChannel[]>(
		() => initial?.channels ?? ['push']
	);
	const [lead, setLead] = useState(initial?.leadMinutes ?? DEFAULT_LEAD);
	// The page's push state and, on opening, the saved reminder replace the
	// local choice. Adjusted while rendering, not in an effect, so the dialog
	// never shows a stale choice for one frame.
	const [seenPush, setSeenPush] = useState(initialPushState);
	if (seenPush !== initialPushState) {
		setSeenPush(initialPushState);
		setPushState(initialPushState);
	}
	const [seenOpen, setSeenOpen] = useState<{
		open: boolean;
		initial: typeof initial;
		emailAvailable: typeof emailAvailable;
	}>({ open: false, initial, emailAvailable });
	if (
		seenOpen.open !== open ||
		(open &&
			(seenOpen.initial !== initial ||
				seenOpen.emailAvailable !== emailAvailable))
	) {
		setSeenOpen({ open, initial, emailAvailable });
		if (open) {
			setChannels(
				(initial?.channels ?? ['push']).filter(
					(channel) => channel !== 'email' || emailAvailable
				)
			);
			setLead(initial?.leadMinutes ?? DEFAULT_LEAD);
		}
	}

	const toggle = (channel: ReminderChannel) =>
		setChannels((current) =>
			current.includes(channel)
				? current.filter((value) => value !== channel)
				: [...current, channel]
		);
	const pushBlocked = pushState !== 'granted';
	const usable = channels.filter(
		(channel) => channel !== 'push' || !pushBlocked
	);

	return (
		<M3Dialog
			open={open}
			data-testid="appointment-reminder-dialog"
			icon={<NotificationsActiveOutlinedIcon />}
			title={t('message.appointmentReminder.title')}
			description={slotText}
			width={480}
			fullScreen={fullScreen}
			closeLabel={t('app.close')}
			onClose={onClose}
			actions={[
				...(initial && onRemove
					? [
							{
								label: t('message.appointmentReminder.remove'),
								onClick: onRemove,
								testId: 'appointment-reminder-remove'
							}
						]
					: [
							{
								label: t('message.appointmentReminder.cancel'),
								onClick: onClose
							}
						]),
				{
					label: t('message.appointmentReminder.save'),
					primary: true,
					disabled: usable.length === 0,
					testId: 'appointment-reminder-save',
					onClick: () =>
						onSave({
							appointmentKey,
							start: start.toISOString(),
							leadMinutes: lead,
							channels: usable
						})
				}
			]}
		>
			<Stack spacing={2.5}>
				<Stack spacing={0.5}>
					<Typography component="h3" sx={sectionSx}>
						{t('message.appointmentReminder.how')}
					</Typography>
					<FormControlLabel
						control={
							<Checkbox
								checked={
									channels.includes('push') && !pushBlocked
								}
								disabled={pushBlocked}
								onChange={() => toggle('push')}
							/>
						}
						label={t('message.appointmentReminder.push')}
					/>
					{pushBlocked && (
						<Box
							data-testid="appointment-reminder-push-hint"
							sx={{ pl: 4 }}
						>
							<Typography sx={hintSx}>
								{t(
									pushState === 'default'
										? 'message.appointmentReminder.pushAsk'
										: 'message.appointmentReminder.pushOff'
								)}
							</Typography>
							{pushState === 'default' && onRequestPush ? (
								<Button
									size="small"
									onClick={async () => {
										const next = await onRequestPush();
										setPushState(next);
										if (next === 'granted')
											setChannels((current) =>
												current.includes('push')
													? current
													: [...current, 'push']
											);
									}}
									sx={{ textTransform: 'none', px: 0 }}
								>
									{t('message.appointmentReminder.pushAllow')}
								</Button>
							) : (
								<Link href={settingsHref} sx={hintSx}>
									{t(
										'message.appointmentReminder.pushSettings'
									)}
								</Link>
							)}
						</Box>
					)}
					{emailAvailable && (
						<FormControlLabel
							control={
								<Checkbox
									checked={channels.includes('email')}
									onChange={() => toggle('email')}
								/>
							}
							label={t('message.appointmentReminder.email')}
						/>
					)}
				</Stack>

				<Stack spacing={1}>
					<Typography
						component="h3"
						sx={sectionSx}
						id="reminder-lead"
					>
						{t('message.appointmentReminder.when')}
					</Typography>
					<Stack
						direction="row"
						spacing={1}
						flexWrap="wrap"
						useFlexGap
					>
						{LEAD_PRESETS.map((minutes) => (
							<Chip
								key={minutes}
								label={leadLabel(minutes)}
								color={lead === minutes ? 'primary' : 'default'}
								variant={
									lead === minutes ? 'filled' : 'outlined'
								}
								aria-pressed={lead === minutes}
								onClick={() => setLead(minutes)}
							/>
						))}
					</Stack>
					<Stack
						direction="row"
						alignItems="center"
						spacing={1}
						component="fieldset"
						sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}
						aria-labelledby="reminder-lead"
					>
						<IconButton
							aria-label={t('message.appointmentReminder.later')}
							onClick={() =>
								setLead((value) => stepLead(value, -1))
							}
						>
							<RemoveRoundedIcon />
						</IconButton>
						<Typography
							aria-live="polite"
							data-testid="appointment-reminder-lead"
							sx={{
								...sectionSx,
								minWidth: 120,
								textAlign: 'center'
							}}
						>
							{t('message.appointmentReminder.before', {
								lead: leadLabel(lead)
							})}
						</Typography>
						<IconButton
							aria-label={t(
								'message.appointmentReminder.earlier'
							)}
							onClick={() =>
								setLead((value) => stepLead(value, 1))
							}
						>
							<AddRoundedIcon />
						</IconButton>
					</Stack>
				</Stack>

				{!REMINDER_DELIVERY_AVAILABLE && (
					<Typography
						sx={hintSx}
						data-testid="appointment-reminder-preview"
					>
						{t('message.appointmentReminder.notSentYet')}
					</Typography>
				)}
			</Stack>
		</M3Dialog>
	);
};
