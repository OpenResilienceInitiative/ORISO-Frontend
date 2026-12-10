import * as React from 'react';
import { Button, BUTTON_TYPES } from '../button/Button';
import { ReactComponent as CalendarICSIcon } from '../../resources/img/icons/calendar-ics.svg';
import './downloadICSFile.styles';
import {
	buildNeutralAppointmentIcs,
	neutralAppointmentIcsFilename
} from '../../utils/appointmentIcs';
import { downloadICSFile } from '../../utils/downloadICSFile';

/**
 * #2351: only the time goes out. The file is synced to calendars outside
 * ORISO, so it has no field for a title, note or location of the
 * conversation; the builder writes the neutral title of the subscription
 * feed instead.
 */
export interface AppointmentInfoICS {
	/** Start as ISO-8601 string, epoch millis or Date. */
	start: string | number | Date;
	/** End of the appointment; alternative to `durationMinutes`. */
	end?: string | number | Date;
	/** Length in minutes; alternative to `end`. */
	durationMinutes?: number;
	/** Stable id (e.g. the booking uid) so re-exports update the same event. */
	uid?: string;
}

const handleICSAppointment = (appointmentInfo: AppointmentInfoICS) => {
	try {
		const ics = buildNeutralAppointmentIcs({
			start: appointmentInfo.start,
			end: appointmentInfo.end,
			durationMinutes: appointmentInfo.durationMinutes,
			uid: appointmentInfo.uid,
			appUrl: window.location.origin
		});
		downloadICSFile(
			neutralAppointmentIcsFilename(appointmentInfo.start),
			ics
		);
	} catch (error) {
		// Never let a malformed appointment crash the surrounding message/list.
		// eslint-disable-next-line no-console
		console.error('Could not create calendar file', error);
	}
};

export const DownloadICSFile = (params: AppointmentInfoICS) => (
	<Button
		type="button"
		item={{
			type: BUTTON_TYPES.LINK_INLINE,
			label: 'message.appointmentSet.addToCalendar',
			icon: (
				<CalendarICSIcon
					className="downloadICSFile__icon"
					aria-hidden="true"
				/>
			)
		}}
		className="downloadICSFile"
		buttonHandle={() => handleICSAppointment(params)}
	/>
);
