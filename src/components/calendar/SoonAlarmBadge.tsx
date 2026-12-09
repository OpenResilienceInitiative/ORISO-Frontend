/**
 * #2744 checkpoint 2: the next appointment's "Beginnt gleich" in the list is
 * a button. It counts down the last five minutes ("in 4 Min.") and opens a
 * small menu to arm an alarm: soft ORISO tones that get more frequent in the
 * last minute (tones only, Frank, 9 Dec 2026). The page runs one alarm at a
 * time.
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import NotificationsOffOutlinedIcon from '@mui/icons-material/NotificationsOffOutlined';
import ScheduleIcon from '@mui/icons-material/Schedule';
import VolumeUpOutlinedIcon from '@mui/icons-material/VolumeUpOutlined';
import { ChatMenuDropdownItem } from '../chatMenuDropdown/ChatMenuDropdown';
import { useSoonText } from './CalendarEntryGlyph';
import { CalendarMenu } from './CalendarMenu';
import {
	createSoonAlarm,
	playAlarmTone,
	type AlarmOutput,
	type SoonAlarm
} from './calendarSoonAlarm';

let output: AlarmOutput = {
	tone: playAlarmTone,
	now: () => new Date()
};

/** The page's one alarm. Tests and stories may pass their own. */
export const pageSoonAlarm: SoonAlarm = createSoonAlarm(() => output);

/** The mounted badge hands its clock to the page's alarm. */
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
	const { t } = useTranslation();
	const text = useSoonText(start, now);
	const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
	const armed = React.useSyncExternalStore(
		alarm.subscribe,
		() => alarm.isArmed(entryId),
		() => false
	);

	React.useEffect(() => {
		updatePageOutput(now ? { now: () => now } : { now: () => new Date() });
	}, [now]);

	const choose = (next: 'tone' | 'off') => {
		setAnchor(null);
		if (next === 'off') alarm.disarm();
		else alarm.arm(entryId, start);
	};

	return (
		<>
			<button
				type="button"
				className={`calendarSoonButton${armed ? ' calendarSoonButton--armed' : ''}`}
				data-cy="calendar-soon"
				data-row-action
				aria-haspopup="menu"
				aria-expanded={anchor ? true : undefined}
				aria-label={`${text}. ${t(
					armed ? 'calendar.alarm.armedLabel' : 'calendar.alarm.menu'
				)}`}
				onClick={(event) => {
					/* The row itself opens the entry. */
					event.stopPropagation();
					setAnchor(event.currentTarget);
				}}
			>
				{armed ? (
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
						aria-checked={armed}
						active={armed}
						icon={<VolumeUpOutlinedIcon fontSize="small" />}
						title={t('calendar.alarm.beep')}
						description={t('calendar.alarm.beepHint')}
						onClick={() => choose('tone')}
						data-cy="calendar-soon-alarm-beep"
					/>
					{armed && (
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
