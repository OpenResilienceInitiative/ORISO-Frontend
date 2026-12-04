/**
 * #2744 checkpoint 2: the next appointment's "Beginnt gleich" in the list is
 * a button. It counts down the last five minutes ("in 4 Min.") and opens a
 * small menu to arm an alarm: a beep that gets insistent in the last minute,
 * or a spoken countdown. The page runs one alarm at a time.
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import NotificationsOffOutlinedIcon from '@mui/icons-material/NotificationsOffOutlined';
import RecordVoiceOverOutlinedIcon from '@mui/icons-material/RecordVoiceOverOutlined';
import ScheduleIcon from '@mui/icons-material/Schedule';
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined';
import { ChatMenuDropdownItem } from '../chatMenuDropdown/ChatMenuDropdown';
import { useSoonText } from './CalendarEntryGlyph';
import { CalendarMenu } from './CalendarMenu';
import {
	createSoonAlarm,
	playBeeps,
	speakText,
	type AlarmOutput,
	type SoonAlarm,
	type SoonAlarmMode
} from './calendarSoonAlarm';

let output: AlarmOutput = {
	beep: playBeeps,
	speak: (text) => speakText(text, document.documentElement.lang || 'de'),
	words: { minutes: (count) => String(count), start: '' },
	now: () => new Date()
};

/** The page's one alarm. Tests and stories may pass their own. */
export const pageSoonAlarm: SoonAlarm = createSoonAlarm(() => output);

/** The mounted badge hands the page language to the page's alarm. */
const updatePageOutput = (next: Partial<AlarmOutput>) => {
	output = { ...output, ...next };
};

export interface SoonAlarmBadgeProps {
	entryId: string;
	start: Date | string;
	/** Fixed "now" for Storybook and tests. */
	now?: Date;
	alarm?: SoonAlarm;
}

export const SoonAlarmBadge = ({
	entryId,
	start,
	now,
	alarm = pageSoonAlarm
}: SoonAlarmBadgeProps) => {
	const { t, i18n } = useTranslation();
	const text = useSoonText(start, now);
	const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
	const mode = React.useSyncExternalStore(
		alarm.subscribe,
		() => alarm.modeFor(entryId),
		() => undefined
	);

	// The words the alarm speaks follow the page language.
	React.useEffect(() => {
		updatePageOutput({
			speak: (spoken) => speakText(spoken, i18n.language || 'de'),
			words: {
				minutes: (count) => t('calendar.alarm.speak', { count }),
				start: t('calendar.alarm.speakStart')
			},
			...(now ? { now: () => now } : { now: () => new Date() })
		});
	}, [i18n.language, now, t]);

	const choose = (next: SoonAlarmMode | 'off') => {
		setAnchor(null);
		if (next === 'off') alarm.disarm();
		else alarm.arm(entryId, start, next);
	};

	return (
		<>
			<button
				type="button"
				className={`calendarSoonButton${mode ? ' calendarSoonButton--armed' : ''}`}
				data-cy="calendar-soon"
				data-row-action
				aria-haspopup="menu"
				aria-expanded={anchor ? true : undefined}
				aria-label={`${text}. ${t(
					mode ? 'calendar.alarm.armedLabel' : 'calendar.alarm.menu'
				)}`}
				onClick={(event) => {
					/* The row itself opens the entry. */
					event.stopPropagation();
					setAnchor(event.currentTarget);
				}}
			>
				{mode ? (
					<NotificationsActiveOutlinedIcon
						className="calendarSoonButton__icon"
						aria-hidden
					/>
				) : (
					<ScheduleIcon
						className="calendarSoonButton__icon"
						aria-hidden
					/>
				)}
				<span>{text}</span>
			</button>
			{/* The menu is portalled; its clicks must not reach the row. */}
			<span
				className="calendarSoonButton__menuHost"
				role="presentation"
				onClick={(event) => event.stopPropagation()}
				onKeyDown={(event) => event.stopPropagation()}
			>
				<CalendarMenu
					open={Boolean(anchor)}
					anchor={anchor}
					label={t('calendar.alarm.menu')}
					width={300}
					align="end"
					onClose={() => setAnchor(null)}
					data-cy="calendar-soon-menu"
				>
					<ChatMenuDropdownItem
						role="menuitemradio"
						aria-checked={mode === 'beep'}
						active={mode === 'beep'}
						icon={<VolumeUpOutlinedIcon fontSize="small" />}
						title={t('calendar.alarm.beep')}
						description={t('calendar.alarm.beepHint')}
						onClick={() => choose('beep')}
						data-cy="calendar-soon-alarm-beep"
					/>
					<ChatMenuDropdownItem
						role="menuitemradio"
						aria-checked={mode === 'voice'}
						active={mode === 'voice'}
						icon={<RecordVoiceOverOutlinedIcon fontSize="small" />}
						title={t('calendar.alarm.voice')}
						description={t('calendar.alarm.voiceHint')}
						onClick={() => choose('voice')}
						data-cy="calendar-soon-alarm-voice"
					/>
					{mode && (
						<ChatMenuDropdownItem
							role="menuitem"
							icon={
								<NotificationsOffOutlinedIcon fontSize="small" />
							}
							title={t('calendar.alarm.off')}
							onClick={() => choose('off')}
							data-cy="calendar-soon-alarm-off"
						/>
					)}
				</CalendarMenu>
			</span>
		</>
	);
};
