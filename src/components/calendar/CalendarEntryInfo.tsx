/**
 * FE#2597 *34 (Frank, 30 Nov): "Klick auf irgendeine Fläche sollte eher die
 * Detailansicht öffnen, die dem Chat einstellen sehr ähnelt." A row of the
 * calendar list opens this "Termin-Info": the same M3 surface as the group
 * Chat-Info (top bar with back, a hero, section cards with icon rows).
 *
 * Presentational: the page decides the actions and finds the invitation
 * link; this only lays them out.
 */
import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	Box,
	Button,
	Chip,
	IconButton,
	List,
	ListItem,
	ListItemButton,
	ListItemIcon,
	ListItemText,
	Typography
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import EventRepeatOutlinedIcon from '@mui/icons-material/EventRepeatOutlined';
import LabelOutlinedIcon from '@mui/icons-material/LabelOutlined';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined';
import {
	InfoFactRow,
	SectionHeading,
	onSurface,
	onSurfaceVariant,
	outlinedActionSx,
	sectionCardSx,
	type
} from '../groupChat/chatInfoM3/chatInfoM3Parts';
import type { CalendarEntry, Colleague } from './calendarModel';
import type { EntryAction } from './calendarActions';
import { ACTION_ICON, useEntryActionText } from './calendarMenus';
import { CalendarEntryGlyph, FacetIcon, facetOf } from './CalendarEntryGlyph';
import { CalendarPersonAvatar } from './CalendarPersonAvatar';
import { calendarLocale } from './calendarLocale';
import {
	useDurationLabel,
	useEntryKindLabel,
	useEntryLabel
} from './useEntryLabel';
import { copyTextToClipboard } from '../../utils/clipboardHelpers';
import { groupStatusLines } from './groupAppointment';

/** How long "Link kopiert" stays before the button reads "Link kopieren" again. */
const COPIED_MS = 2000;
const HERO_AVATAR_PX = 56;

/** The direct invitation an appointment came from, when there is one. */
export interface CalendarEntryInvitation {
	url: string;
	topic?: string;
}

export interface CalendarEntryInfoProps {
	entry: CalendarEntry;
	/** Set when the entry is a colleague's. */
	colleague?: Colleague;
	/** What may be done with the entry, as the entry menu lists it. */
	actions: EntryAction[];
	invitation?: CalendarEntryInvitation;
	onBack: () => void;
	/** "Zum Chat" in the hero, as on the row. */
	onChat?: () => void;
	/** Any other action; `el` anchors "Verschieben …" to its button. */
	onAction: (action: EntryAction, el: HTMLElement) => void;
	onCopy?: (url: string) => void | Promise<void>;
}

export const CalendarEntryInfo = ({
	entry,
	colleague,
	actions,
	invitation,
	onBack,
	onChat,
	onAction,
	onCopy = (url) => copyTextToClipboard(url)
}: CalendarEntryInfoProps) => {
	const { t, i18n } = useTranslation();
	const label = useEntryLabel();
	const kindLabel = useEntryKindLabel()(entry);
	const durationLabel = useDurationLabel();
	const { label: actionLabel, hint: actionHint } = useEntryActionText(
		entry,
		colleague
	);
	const baseId = useId().replace(/:/g, '');
	const ids = {
		title: `${baseId}-title`,
		facts: `${baseId}-facts`,
		link: `${baseId}-link`,
		actions: `${baseId}-actions`
	};
	const titleRef = useRef<HTMLHeadingElement>(null);
	// The view replaces the list: focus goes to its heading, as on a new page.
	useEffect(() => titleRef.current?.focus(), []);

	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return undefined;
		const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
		return () => window.clearTimeout(timer);
	}, [copied]);

	const locale = calendarLocale(i18n.language);
	const start = new Date(entry.start);
	const end = new Date(entry.end);
	const dayOf = (d: Date) =>
		d.toLocaleDateString(locale, {
			weekday: 'short',
			day: '2-digit',
			month: '2-digit',
			year: '2-digit'
		});
	// An entry that runs into another day names both days; an end at
	// midnight still closes the day before.
	const lastMoment = new Date(Math.max(start.getTime(), end.getTime() - 1));
	const date =
		start.toDateString() === lastMoment.toDateString()
			? dayOf(start)
			: `${dayOf(start)} – ${dayOf(lastMoment)}`;
	const time = (d: Date) =>
		d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
	const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
	const duration = entry.allDay ? '' : durationLabel(minutes);
	const startLine = entry.allDay
		? t('calendar.allDay')
		: `${time(start)}–${time(end)}`;
	const summary = [date, startLine, duration].filter(Boolean).join(' · ');

	const person = colleague?.displayName ?? label(entry, !!colleague);
	// "Mit": one's own appointment names the person; a colleague's keeps
	// the privacy-aware label ("Belegt" unless the Träger shows names).
	const withValue = colleague
		? label(entry, true)
		: entry.type === 'appointment' && entry.title && !entry.group
			? t('calendar.entryMenu.withYou', { name: entry.title })
			: undefined;
	const groupLines = groupStatusLines(entry, t);
	const shownActions = actions.filter((action) => action !== 'chat');

	const copy = async () => {
		if (!invitation) return;
		try {
			await onCopy(invitation.url);
			setCopied(true);
		} catch {
			setCopied(false);
		}
	};

	return (
		<Box
			component="section"
			aria-labelledby={ids.title}
			className="calendarEntryInfo"
			data-cy="calendar-entry-info"
			sx={{
				display: 'flex',
				flexDirection: 'column',
				height: '100%',
				minHeight: 0,
				bgcolor: 'var(--m3-surface-container-lowest)',
				color: onSurface,
				containerType: 'inline-size'
			}}
		>
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					gap: 0.5,
					minHeight: 64,
					px: 1,
					borderBottom: '1px solid var(--m3-outline-variant)',
					flex: '0 0 auto'
				}}
			>
				<IconButton
					onClick={onBack}
					aria-label={t('calendar.info.back')}
					sx={{ color: onSurfaceVariant }}
					data-cy="calendar-entry-info-back"
				>
					<ArrowBackRoundedIcon />
				</IconButton>
				<Typography
					ref={titleRef}
					id={ids.title}
					component="h2"
					tabIndex={-1}
					sx={{
						...type.titleLarge,
						color: onSurface,
						m: 0,
						pl: 0.5,
						outline: 'none'
					}}
				>
					{t('calendar.info.title')}
				</Typography>
			</Box>

			<Box
				className="calendarEntryInfo__body"
				sx={{
					flex: 1,
					minHeight: 0,
					overflowY: 'auto',
					px: { xs: 2, lg: 3 },
					py: 3
				}}
			>
				<Box sx={{ maxWidth: 960, mx: 'auto' }}>
					{/* Hero: who it is with and when */}
					<Box
						sx={{
							display: 'flex',
							alignItems: 'center',
							gap: 2,
							flexWrap: 'wrap',
							mb: 3
						}}
					>
						{(entry.type === 'appointment' && !entry.group) ||
						colleague ? (
							<CalendarPersonAvatar
								className="calendarEntryInfo__avatar"
								name={person}
								avatar={entry.avatar}
								colleague={colleague}
								size={HERO_AVATAR_PX}
							/>
						) : (
							<Box
								aria-hidden="true"
								sx={{
									width: HERO_AVATAR_PX,
									height: HERO_AVATAR_PX,
									borderRadius: '50%',
									display: 'grid',
									placeItems: 'center',
									bgcolor:
										'var(--m3-surface-container-highest)',
									color: onSurfaceVariant
								}}
							>
								<FacetIcon facet={facetOf(entry)} />
							</Box>
						)}
						<Box sx={{ flex: '1 1 200px', minWidth: 0 }}>
							<Typography
								component="p"
								sx={{
									...type.headlineSmall,
									color: onSurface,
									m: 0,
									overflowWrap: 'anywhere'
								}}
							>
								{person}
							</Typography>
							<Box
								sx={{
									display: 'flex',
									alignItems: 'center',
									flexWrap: 'wrap',
									gap: 1,
									mt: 0.5
								}}
							>
								<Chip
									size="small"
									icon={
										<Box
											component="span"
											sx={{
												display: 'inline-flex',
												pl: 0.5
											}}
										>
											<CalendarEntryGlyph
												entry={entry}
												colleague={!!colleague}
											/>
										</Box>
									}
									label={kindLabel}
									sx={{
										height: 24,
										borderRadius: '8px',
										...type.labelMedium,
										border: '1px solid var(--m3-outline-variant)',
										bgcolor: 'transparent',
										color: onSurfaceVariant
									}}
								/>
								<Typography
									component="span"
									sx={{
										...type.bodyMedium,
										color: onSurfaceVariant
									}}
								>
									{summary}
								</Typography>
							</Box>
						</Box>
						{!colleague &&
							entry.meeting?.invitees?.map((person) => (
								<p key={person.id}>
									{person.displayName} ·{' '}
									{t('calendar.dialog.' + person.status)}
								</p>
							))}
						{groupLines.length > 0 && (
							<Box
								component="ul"
								data-cy="calendar-entry-info-group"
								aria-label={t(
									'calendar.groupAppointment.participantsHeading'
								)}
								sx={{
									flex: '1 1 100%',
									m: 0,
									p: 0,
									listStyle: 'none',
									...type.bodyMedium,
									color: onSurfaceVariant
								}}
							>
								{groupLines.map((line) => (
									<li key={line}>{line}</li>
								))}
							</Box>
						)}
						{onChat && (
							<Button
								variant="outlined"
								startIcon={<ChatBubbleOutlineIcon />}
								onClick={onChat}
								sx={outlinedActionSx}
								data-cy="calendar-entry-info-chat"
							>
								{t('calendar.entryMenu.chat')}
							</Button>
						)}
					</Box>

					<Box
						sx={{
							'display': 'grid',
							'gap': 2,
							'gridTemplateColumns': 'minmax(0, 1fr)',
							'alignItems': 'start',
							'@container (min-width: 720px)': {
								gridTemplateColumns:
									'minmax(0, 1fr) minmax(0, 1fr)'
							}
						}}
					>
						{/* The appointment's facts, like the room settings */}
						<Box
							component="section"
							aria-labelledby={ids.facts}
							sx={sectionCardSx}
						>
							<SectionHeading id={ids.facts}>
								{t('calendar.info.facts')}
							</SectionHeading>
							<List disablePadding>
								{invitation?.topic && (
									<InfoFactRow
										icon={LabelOutlinedIcon}
										label={t('calendar.info.topic')}
										value={invitation.topic}
									/>
								)}
								<InfoFactRow
									icon={EventOutlinedIcon}
									label={t('calendar.info.date')}
									value={date}
								/>
								<InfoFactRow
									icon={ScheduleOutlinedIcon}
									label={t('calendar.info.time')}
									value={startLine}
								/>
								{duration && (
									<InfoFactRow
										icon={TimerOutlinedIcon}
										label={t('calendar.info.duration')}
										value={duration}
									/>
								)}
								{withValue && (
									<InfoFactRow
										icon={PersonOutlineRoundedIcon}
										label={t('calendar.info.with')}
										value={withValue}
									/>
								)}
								{entry.address && (
									<InfoFactRow
										icon={PlaceOutlinedIcon}
										label={t('calendar.details.address')}
										value={entry.address}
									/>
								)}
							</List>
						</Box>

						<Box sx={{ display: 'grid', gap: 2, minWidth: 0 }}>
							{invitation && (
								<Box
									component="section"
									aria-labelledby={ids.link}
									sx={sectionCardSx}
								>
									<SectionHeading id={ids.link}>
										{t('calendar.info.link')}
									</SectionHeading>
									<Box sx={{ px: 2, pb: 1.5 }}>
										<Typography
											component="p"
											sx={{
												...type.bodyMedium,
												color: onSurfaceVariant,
												m: 0,
												mb: 1.5,
												overflowWrap: 'anywhere'
											}}
										>
											{invitation.url}
										</Typography>
										<Button
											variant="outlined"
											startIcon={
												copied ? (
													<CheckRoundedIcon />
												) : (
													<ContentCopyRoundedIcon />
												)
											}
											onClick={() => void copy()}
											sx={outlinedActionSx}
											data-cy="calendar-entry-info-copy"
										>
											{copied
												? t('calendar.info.copied')
												: t('directLink.copy')}
										</Button>
										<Box
											component="output"
											sx={{
												position: 'absolute',
												width: 1,
												height: 1,
												overflow: 'hidden',
												clip: 'rect(0 0 0 0)'
											}}
										>
											{copied
												? t('calendar.info.copied')
												: ''}
										</Box>
									</Box>
								</Box>
							)}
							{shownActions.length > 0 && (
								<Box
									component="section"
									aria-labelledby={ids.actions}
									sx={sectionCardSx}
								>
									<SectionHeading id={ids.actions}>
										{t('calendar.info.actions')}
									</SectionHeading>
									<List disablePadding>
										{shownActions.map((action) => (
											<ListItem
												key={action}
												disablePadding
											>
												<ListItemButton
													onClick={(event) =>
														onAction(
															action,
															event.currentTarget
														)
													}
													sx={{
														px: 2,
														minHeight: 56
													}}
													data-cy={`calendar-entry-info-${action}`}
												>
													<ListItemIcon
														sx={{
															minWidth: 40,
															color: onSurfaceVariant
														}}
													>
														{action === 'move' ||
														action === 'propose' ? (
															<EventRepeatOutlinedIcon />
														) : action ===
														  'start' ? (
															<CalendarEntryGlyph
																entry={entry}
															/>
														) : (
															ACTION_ICON[action]
														)}
													</ListItemIcon>
													<ListItemText
														primary={actionLabel(
															action
														)}
														secondary={actionHint(
															action
														)}
														primaryTypographyProps={{
															sx: {
																...type.bodyLarge,
																color: onSurface
															}
														}}
														secondaryTypographyProps={{
															sx: {
																...type.bodyMedium,
																color: onSurfaceVariant
															}
														}}
													/>
												</ListItemButton>
											</ListItem>
										))}
									</List>
								</Box>
							)}
						</Box>
					</Box>
				</Box>
			</Box>
		</Box>
	);
};
