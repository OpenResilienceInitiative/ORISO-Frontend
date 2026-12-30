/**
 * ADR-042 §5 (UserService#1880): above a calendar range that reaches before
 * the retention period, a short notice says why it is empty, so an old week
 * does not look like lost data. "Im Kalender öffnen" on an old appointment
 * card opens such a range and therefore shows the same notice.
 *
 * Shaped like the calendar's other banners (`calendarPage__banner`), as
 * information rather than an error: the info glyph says it, not colour alone.
 * An `<output>`, so assistive technology reads it as a status.
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';

export const CalendarRetentionNotice = () => {
	const { t } = useTranslation();
	return (
		<output
			className="calendarPage__banner calendarPage__banner--info"
			data-cy="calendar-retention-notice"
		>
			<InfoOutlinedIcon aria-hidden="true" fontSize="small" />
			<span>{t('calendar.retention.notice')}</span>
		</output>
	);
};
