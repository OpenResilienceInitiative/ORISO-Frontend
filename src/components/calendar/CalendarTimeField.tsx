/**
 * A time of day in the calendar's dense rows and menus, always 24-hour
 * (#2557): a native `<input type="time">` follows the browser's locale, so an
 * English browser showed AM/PM in the German app.
 */
import * as React from 'react';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import { OrisoTimePicker } from '../form/OrisoTimePicker';

dayjs.extend(customParseFormat);

export interface CalendarTimeFieldProps {
	/** Names the field for screen readers; not shown. */
	label: string;
	/** "HH:mm", or '' for none. */
	value: string;
	onChange: (value: string) => void;
	disabled?: boolean;
	error?: boolean;
}

export const CalendarTimeField = ({
	label,
	value,
	onChange,
	disabled,
	error
}: CalendarTimeFieldProps) => {
	// The picker resets its text whenever `value` is a new object, so keep one
	// per time: a re-render must not wipe what is being typed.
	const time = React.useMemo(() => {
		const parsed = dayjs(value, 'HH:mm', true);
		return parsed.isValid() ? parsed : null;
	}, [value]);
	return (
		<OrisoTimePicker
			label={label}
			hideLabel
			size="small"
			ampm={false}
			stepMinutes={15}
			// These rows fill scrolling dialogs: the wheel scrolls them.
			wheel={false}
			strictInput
			value={time}
			onChange={(next) => onChange(next ? next.format('HH:mm') : '')}
			disabled={disabled}
			error={error}
		/>
	);
};
