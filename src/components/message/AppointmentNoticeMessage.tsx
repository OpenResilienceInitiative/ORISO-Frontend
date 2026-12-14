/**
 * A 1:1 appointment change in the chat (FE#1960 notice) as its own card
 * instead of a plain bubble: booked, moved (old → new) or cancelled (struck
 * through), each with the calendar's own glyph — the ones its menus use for
 * "Verschieben" and "Absagen".
 *
 * After a cancellation the counsellor gets "Neuen Termin anlegen", which
 * opens the room's own create dialog; a booked or moved appointment offers
 * "Im Kalender öffnen" on its day to anyone who has "Meine Termine".
 */
import * as React from 'react';
import { useContext, useEffect, useId, useState } from 'react';
import {
	getAuthenticatedPreferenceIdentity,
	subscribeToAuthenticatedTenant
} from '../../utils/authenticatedTenant';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
	Box,
	Button,
	ListItemIcon,
	ListItemText,
	Menu,
	MenuItem,
	Stack,
	Typography
} from '@mui/material';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined';
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined';
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import EditCalendarOutlinedIcon from '@mui/icons-material/EditCalendarOutlined';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import { detectWebShare, type WebShare } from '../call/share/callShareSettings';
import { GroupChatCalendarPopover } from '../groupChat/GroupChatCalendarMenu';
import { useTenant } from '../../globalState/provider/TenantProvider';
import { useResponsive } from '../../hooks/useResponsive';
import { NOTIFICATION_SETTINGS_PATH } from '../profile/notificationSettingsPath';
import { notificationChannelPolicy } from '../erstantwort/notificationChannelPolicy';
import { notificationConversationType } from '../erstantwort/notificationConversationType';
import {
	isSupported as notificationsSupported,
	requestNotificationPermissionSafe
} from '../../utils/notificationHelpers';
import {
	appointmentReminderApi,
	resolveReminderKey,
	type AppointmentReminder
} from '../../api/appointmentReminder';
import {
	AppointmentReminderDialog,
	type PushState
} from './AppointmentReminderDialog';
import {
	ActiveSessionContext,
	AUTHORITIES,
	hasUserAuthority,
	UserDataContext
} from '../../globalState';
import { normalizeTimelineLocale } from '../sessionsList/futureTimelineTime';
import { formatEntrySlot } from '../sessionsList/timeline/timelineModel';
import { useAppointmentCreate } from '../sessionsList/timeline/appointmentCreateBridge';
import { ChatSystemMessageCard } from './ChatSystemMessageCard';
import {
	appointmentNoticeActions,
	calendarDayParam,
	type AppointmentNotice,
	type AppointmentNoticeAction,
	type AppointmentNoticeKind,
	type AppointmentNoticeSlot
} from './appointmentNotice';

/** The calendar of ADR-032 ("Meine Termine"). */
export const CALENDAR_PATH = '/booking/events';

const ICON: Record<
	AppointmentNoticeKind,
	React.ComponentType<{ fontSize?: 'small' | 'medium' }>
> = {
	created: EventAvailableOutlinedIcon,
	moved: EventRepeatOutlinedIcon,
	cancelled: EventBusyOutlinedIcon
};

/** M3 roles: booked and moved are news, a cancellation is muted. */
const TILE: Record<AppointmentNoticeKind, { bg: string; fg: string }> = {
	created: {
		bg: 'var(--m3-primary-container, #ffdad6)',
		fg: 'var(--m3-on-primary-container, #410002)'
	},
	moved: {
		bg: 'var(--m3-secondary-container, #ffdad6)',
		fg: 'var(--m3-on-secondary-container, #2c1512)'
	},
	cancelled: {
		bg: 'var(--m3-surface-container-highest, #e6e1e1)',
		fg: 'var(--m3-on-surface-variant, #444748)'
	}
};

const onSurface = 'var(--m3-on-surface, #1a1c1e)';
const primary = 'var(--m3-primary, #ba1a1a)';
const onPrimary = 'var(--m3-on-primary, #ffffff)';
const outline = 'var(--m3-outline, #857371)';

/** The call card's action shape (CallTimelineSystemMessage): an M3 pill. */
const actionSx = {
	'minHeight': 40,
	'borderRadius': 999,
	'px': 2.5,
	'textTransform': 'none',
	'fontSize': 14,
	'fontWeight': 600,
	'letterSpacing': '0.1px',
	'&:focus-visible': {
		outline: '3px solid var(--m3-primary-container, #ffdad6)',
		outlineOffset: 2
	}
} as const;
const onSurfaceVariant = 'var(--m3-on-surface-variant, #444748)';

const visuallyHidden = {
	position: 'absolute',
	width: 1,
	height: 1,
	padding: 0,
	margin: -1,
	overflow: 'hidden',
	clip: 'rect(0 0 0 0)',
	whiteSpace: 'nowrap',
	border: 0
} as const;

const slotSx = {
	fontSize: 16,
	fontWeight: 600,
	lineHeight: '24px',
	letterSpacing: '0.15px',
	color: onSurface
} as const;

const oldSlotSx = {
	fontSize: 14,
	lineHeight: '20px',
	letterSpacing: '0.25px',
	color: onSurfaceVariant
} as const;

/**
 * "Mi 18. Nov 13:00–14:00": a narrow card may wrap before the times, never
 * inside "13:00–14:00".
 */
const Slot = ({ text }: { text: string }) => {
	const cut = text.lastIndexOf(' ');
	if (cut < 0) return <>{text}</>;
	return (
		<>
			{text.slice(0, cut + 1)}
			<Box component="span" sx={{ whiteSpace: 'nowrap' }}>
				{text.slice(cut + 1)}
			</Box>
		</>
	);
};

export interface AppointmentNoticeMessageProps {
	notice: AppointmentNotice;
	/** Who changed it (the counsellor); absent: not shown. */
	byName?: string;
	/**
	 * #2733: the counsellor set it, so it is their message: on their own
	 * side for them (no "von", like any own message), with their avatar.
	 */
	isMyMessage?: boolean;
	/** The author's avatar; without it the platform's info icon. */
	authorAvatar?: React.ReactNode;
	/** "11:17" */
	timestamp?: string;
	/** Locale for a slot carried as data; defaults to the app language. */
	locale?: string;
	actions?: AppointmentNoticeAction[];
	onCreateNew?: () => void;
	onOpenCalendar?: () => void;
	/**
	 * #2733: "Zum Kalender hinzufügen" (Google, Outlook, Apple .ics) on a
	 * booked or moved appointment whose times the card knows. The title is
	 * neutral ("Online-Termin"), never the topic of the counselling.
	 */
	canAddToCalendar?: boolean;
	/**
	 * #2733: "Teilen" on a booked or moved appointment: the phone's share
	 * sheet, else the text is copied. Only the neutral title and the time,
	 * never the topic or a name.
	 */
	canShare?: boolean;
	/** Omitted: the browser's own `navigator.share`, if any; `null`: none. */
	webShare?: WebShare | null;
	/**
	 * #2733: the ⋮ offers "Erinnerung" on a booked or moved appointment;
	 * the caller opens the reminder dialog. Absent: the ⋮ stays off.
	 */
	onRemind?: () => void;
}

/** Without an end the export assumes the calendar's usual hour. */
const DEFAULT_MINUTES = 60;

export const AppointmentNoticeMessage = ({
	notice,
	byName,
	isMyMessage = false,
	authorAvatar,
	timestamp,
	locale,
	actions = [],
	onCreateNew,
	onOpenCalendar,
	canAddToCalendar = false,
	canShare = false,
	webShare,
	onRemind
}: AppointmentNoticeMessageProps) => {
	const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
	const [share] = useState<WebShare | null>(() =>
		webShare === undefined ? detectWebShare() : webShare
	);
	const [shareState, setShareState] = useState<'copied' | 'error' | null>(
		null
	);
	const [calendarAnchor, setCalendarAnchor] = useState<HTMLElement | null>(
		null
	);
	const calendarIds = useId().replace(/:/g, '');
	const { t, i18n } = useTranslation();
	const lang =
		locale ?? normalizeTimelineLocale(i18n.resolvedLanguage, i18n.language);
	const word = (slot: AppointmentNoticeSlot) => formatEntrySlot(slot, lang);
	const { kind } = notice;
	const slotText = 'slot' in notice ? word(notice.slot) : notice.slotText;
	const previousText =
		'slot' in notice && notice.previous ? word(notice.previous) : undefined;
	const Icon = ICON[kind];
	const title = notice.newModality
		? t('message.appointmentNotice.groupUpdated', {
				modality: t(`calendar.kinds.${notice.newModality}`)
			})
		: t(`message.appointmentNotice.title.${kind}`);
	const cancelled = kind === 'cancelled';
	const exportSlot =
		canAddToCalendar && !cancelled && 'slot' in notice
			? notice.slot
			: undefined;
	const shareable = canShare && !cancelled && 'slot' in notice;
	const hasActions = actions.length > 0 || Boolean(exportSlot) || shareable;
	const shareText = t('message.appointmentNotice.share.text', {
		title: t('groupChat.calendar.defaultTitle'),
		date: slotText
	});
	const onShare = async () => {
		setShareState(null);
		if (share) {
			try {
				await share({
					title: t('groupChat.calendar.defaultTitle'),
					text: shareText
				});
				return;
			} catch (error) {
				// Closing the share sheet is no error.
				if (error instanceof Error && error.name === 'AbortError')
					return;
			}
		}
		try {
			await navigator.clipboard.writeText(shareText);
			setShareState('copied');
		} catch {
			setShareState('error');
		}
	};

	return (
		<ChatSystemMessageCard
			title={title}
			subtitle={
				byName && !isMyMessage
					? t('message.appointmentNotice.by', { name: byName })
					: undefined
			}
			timestamp={timestamp}
			onOpenMenu={
				onRemind && !cancelled && 'slot' in notice
					? (event) => setMenuAnchor(event.currentTarget)
					: undefined
			}
			isMyMessage={isMyMessage}
			avatar={authorAvatar}
			dataCy={`appointment-notice-${kind}`}
		>
			<Stack
				component="section"
				aria-label={title}
				spacing={1.5}
				sx={{ minWidth: 0 }}
			>
				<Stack direction="row" spacing={1.5} alignItems="center">
					<Box
						data-testid={`appointment-notice-icon-${kind}`}
						sx={{
							width: 40,
							height: 40,
							borderRadius: '50%',
							display: 'grid',
							placeItems: 'center',
							flex: '0 0 auto',
							backgroundColor: TILE[kind].bg,
							color: TILE[kind].fg
						}}
					>
						<Icon fontSize="small" />
					</Box>
					<Stack sx={{ minWidth: 0 }}>
						{previousText && (
							<Typography
								component="del"
								sx={{
									...oldSlotSx,
									textDecoration: 'line-through'
								}}
								data-testid="appointment-notice-previous"
							>
								<Box component="span" sx={visuallyHidden}>
									{t('message.appointmentNotice.before')}{' '}
								</Box>
								<Slot text={previousText} />
							</Typography>
						)}
						{cancelled ? (
							<Typography
								component="del"
								sx={{
									...slotSx,
									color: onSurfaceVariant,
									textDecoration: 'line-through'
								}}
								data-testid="appointment-notice-slot"
							>
								<Slot text={slotText} />
							</Typography>
						) : (
							<Typography
								sx={slotSx}
								data-testid="appointment-notice-slot"
							>
								{previousText && (
									<Box
										component="span"
										aria-hidden
										sx={{
											mr: 0.5,
											color: onSurfaceVariant
										}}
									>
										→
									</Box>
								)}
								{previousText && (
									<Box component="span" sx={visuallyHidden}>
										{t(
											'message.appointmentNotice.after'
										)}{' '}
									</Box>
								)}
								<Slot text={slotText} />
							</Typography>
						)}
					</Stack>
				</Stack>

				{hasActions && (
					<Stack
						direction="row"
						spacing={1}
						flexWrap="wrap"
						useFlexGap
					>
						{actions.includes('createNew') && onCreateNew && (
							<Button
								variant="contained"
								disableElevation
								startIcon={<AddRoundedIcon />}
								onClick={onCreateNew}
								data-cy="appointment-notice-create"
								sx={{
									...actionSx,
									'backgroundColor': primary,
									'color': onPrimary,
									'&:hover': { backgroundColor: primary }
								}}
							>
								{t(
									'message.appointmentNotice.action.createNew'
								)}
							</Button>
						)}
						{actions.includes('openCalendar') && onOpenCalendar && (
							<Button
								variant="outlined"
								startIcon={<EventOutlinedIcon />}
								onClick={onOpenCalendar}
								data-cy="appointment-notice-calendar"
								sx={{
									...actionSx,
									borderColor: outline,
									color: primary
								}}
							>
								{t(
									'message.appointmentNotice.action.openCalendar'
								)}
							</Button>
						)}
						{exportSlot && (
							<Button
								id={`${calendarIds}-add`}
								variant="outlined"
								startIcon={<EditCalendarOutlinedIcon />}
								onClick={(event) =>
									setCalendarAnchor(event.currentTarget)
								}
								aria-haspopup="dialog"
								aria-expanded={Boolean(calendarAnchor)}
								aria-controls={
									calendarAnchor
										? `${calendarIds}-menu`
										: undefined
								}
								data-cy="appointment-notice-add-to-calendar"
								data-tour-target="appointment-notice-add-to-calendar"
								sx={{
									...actionSx,
									borderColor: outline,
									color: primary
								}}
							>
								{t('groupChat.calendar.add')}
							</Button>
						)}
						{shareable && (
							<Button
								variant="outlined"
								startIcon={<ShareOutlinedIcon />}
								onClick={() => void onShare()}
								data-cy="appointment-notice-share"
								sx={{
									...actionSx,
									borderColor: outline,
									color: primary
								}}
							>
								{t('message.appointmentNotice.action.share')}
							</Button>
						)}
					</Stack>
				)}
				<Menu
					anchorEl={menuAnchor}
					open={Boolean(menuAnchor)}
					onClose={() => setMenuAnchor(null)}
				>
					<MenuItem
						data-cy="appointment-notice-remind"
						onClick={() => {
							setMenuAnchor(null);
							onRemind?.();
						}}
					>
						<ListItemIcon>
							<NotificationsActiveOutlinedIcon fontSize="small" />
						</ListItemIcon>
						<ListItemText>
							{t('message.appointmentReminder.title')}
						</ListItemText>
					</MenuItem>
				</Menu>
				{shareState && (
					<Typography
						role={shareState === 'copied' ? 'status' : 'alert'}
						data-testid="appointment-notice-share-state"
						sx={{ ...oldSlotSx, color: onSurfaceVariant }}
					>
						{t(
							shareState === 'copied'
								? 'message.appointmentNotice.share.copied'
								: 'message.appointmentNotice.share.copyError'
						)}
					</Typography>
				)}
				{exportSlot && (
					<GroupChatCalendarPopover
						variant="appointment"
						start={exportSlot.start}
						durationMinutes={
							exportSlot.end
								? Math.round(
										(exportSlot.end.getTime() -
											exportSlot.start.getTime()) /
											60_000
									)
								: DEFAULT_MINUTES
						}
						eventId={`appointment-${exportSlot.start.getTime()}`}
						id={`${calendarIds}-menu`}
						triggerId={`${calendarIds}-add`}
						anchorEl={calendarAnchor}
						onClose={() => setCalendarAnchor(null)}
					/>
				)}
			</Stack>
		</ChatSystemMessageCard>
	);
};

/**
 * The card with what this viewer may do: "Neuen Termin anlegen" only while
 * the room lends its create dialog (its counsellor, a running conversation,
 * nothing booked yet), "Im Kalender öffnen" only with "Meine Termine".
 */
const BoundAppointmentNoticeCard = ({
	notice,
	sessionId,
	byName,
	isMyMessage,
	authorAvatar,
	timestamp,
	readOnly = false
}: {
	notice: AppointmentNotice;
	sessionId?: number;
	byName?: string;
	isMyMessage?: boolean;
	authorAvatar?: React.ReactNode;
	timestamp?: string;
	/** Previews (Timeline) draw the card without actions. */
	readOnly?: boolean;
}) => {
	const navigate = useNavigate();
	const { i18n } = useTranslation();
	const { userData } = useContext(UserDataContext);
	const { activeSession } = useContext(ActiveSessionContext);
	const loan = useAppointmentCreate(readOnly ? undefined : sessionId);
	// Counsellors always have "Meine Termine"; an advice seeker once a
	// counsellor is assigned (RouterConfig `showAppointmentsMenuItem`).
	const hasCalendar =
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
		(hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
			Boolean(activeSession?.consultant));
	// #2733: "Erinnerung" from the ⋮ of a booked or moved appointment.
	const tenant = useTenant();
	const { untilS } = useResponsive();
	const slotStart = 'slot' in notice ? notice.slot.start : undefined;
	const appointmentId = 'slot' in notice ? notice.appointmentId : undefined;
	const start = slotStart?.getTime();
	const end = 'slot' in notice ? notice.slot.end?.getTime() : undefined;
	const [reminderKey, setKey] = useState('');
	const [reminderOpen, setReminderOpen] = useState(false);
	const [reminder, setReminder] = useState<AppointmentReminder | null>(null);
	const [failed, setFailed] = useState(false);
	const [saving, setSaving] = useState(false);
	useEffect(() => {
		if (!reminderOpen || !start || !sessionId || readOnly) return;
		let live = true;
		void resolveReminderKey(sessionId, start, end, appointmentId)
			.then(async (key) => {
				const found = await appointmentReminderApi.get(
					key,
					new Date(start).toISOString()
				);
				if (live) {
					setReminder(found);
					setKey(key);
				}
			})
			.catch(() => {
				if (live) setFailed(true);
			});
		return () => {
			live = false;
		};
	}, [reminderOpen, start, end, sessionId, readOnly, appointmentId]);
	const update = async (next: AppointmentReminder | null) => {
		if (!reminderKey || saving) return;
		setSaving(true);
		try {
			if (next) await appointmentReminderApi.save(next);
			else await appointmentReminderApi.remove(reminderKey);
			setReminder(next);
			setReminderOpen(false);
		} catch {
			setFailed(true);
		} finally {
			setSaving(false);
		}
	};
	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	const conversationType =
		sessionId === activeSession?.item?.id
			? notificationConversationType(activeSession)
			: undefined;
	const preferences = userData?.emailNotifications;
	const emailAvailable =
		tenant != null &&
		tenant.settings?.featureSystemNotificationEmailsEnabled !== false &&
		Boolean(userData?.email?.trim()) &&
		preferences?.emailNotificationsEnabled === true &&
		preferences.settings?.appointmentNotificationEnabled === true &&
		(isConsultant ||
			(hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
				!userData?.temporaryAccount &&
				Boolean(conversationType) &&
				notificationChannelPolicy(tenant.settings, conversationType)
					.emailAllowed));
	const pushState: PushState = notificationsSupported()
		? Notification.permission
		: 'denied';
	const [openedAt] = useState(() => Date.now());
	const canRemind =
		!('groupAppointment' in notice && notice.groupAppointment === true) &&
		!readOnly &&
		Boolean(sessionId && start && start > openedAt) &&
		notice.kind !== 'cancelled';

	const actions = readOnly
		? []
		: appointmentNoticeActions({
				notice,
				canCreate: Boolean(loan),
				hasUpcoming: Boolean(loan?.hasUpcoming),
				canOpenCalendar: hasCalendar
			});

	const card = (
		<AppointmentNoticeMessage
			notice={notice}
			byName={byName}
			isMyMessage={isMyMessage}
			authorAvatar={authorAvatar}
			timestamp={timestamp}
			actions={actions}
			canAddToCalendar={!readOnly}
			canShare={!readOnly}
			onRemind={
				canRemind
					? () => {
							setKey('');
							setFailed(false);
							setReminderOpen(true);
						}
					: undefined
			}
			onCreateNew={loan?.open}
			onOpenCalendar={
				'slot' in notice
					? () =>
							navigate(
								`${CALENDAR_PATH}?date=${calendarDayParam(notice.slot.start)}`
							)
					: undefined
			}
		/>
	);
	if (!canRemind || !slotStart) return card;
	return (
		<>
			{card}
			<AppointmentReminderDialog
				open={reminderOpen}
				slotText={formatEntrySlot(
					'slot' in notice ? notice.slot : { start: slotStart },
					normalizeTimelineLocale(
						i18n.resolvedLanguage,
						i18n.language
					)
				)}
				appointmentKey={reminderKey}
				start={slotStart}
				pushState={pushState}
				onRequestPush={async () => requestNotificationPermissionSafe()}
				settingsHref={NOTIFICATION_SETTINGS_PATH}
				emailAvailable={emailAvailable}
				initial={reminderKey ? reminder : null}
				fullScreen={untilS}
				key={reminderKey}
				pending={!reminderKey || saving}
				failed={failed}
				onClose={() => !saving && setReminderOpen(false)}
				onSave={(next) => void update(next)}
				onRemove={
					reminderKey && !saving ? () => void update(null) : undefined
				}
			/>
		</>
	);
};

/** Personal choices and in-flight requests belong to one viewer and slot. */
export const AppointmentNoticeCard = (
	props: Parameters<typeof BoundAppointmentNoticeCard>[0]
) => {
	const { userData } = useContext(UserDataContext);
	const slot = 'slot' in props.notice ? props.notice.slot : undefined;
	const viewer = React.useSyncExternalStore(
		subscribeToAuthenticatedTenant,
		getAuthenticatedPreferenceIdentity
	);
	const scope = JSON.stringify([
		viewer,
		userData?.userName,
		props.sessionId,
		slot?.start,
		slot?.end,
		props.notice.kind,
		'slot' in props.notice ? props.notice.appointmentId : undefined
	]);
	return <BoundAppointmentNoticeCard key={scope} {...props} />;
};
