import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import {
	phone390Globals,
	tablet820Globals
} from '../message/messageStoryShell';
import { CalendarRetentionNotice } from './CalendarRetentionNotice';
import { APPOINTMENT_RETENTION_DAYS } from './appointmentRetention';
import './calendar.styles.scss';

/**
 * ADR-042 §5 (UserService#1880): above a calendar range older than the
 * retention period. The page shows it in context in
 * "Templates/Calendar/Meine Termine" → "list older than the retention period".
 */
const meta = {
	title: 'Components/Calendar/CalendarRetentionNotice',
	component: CalendarRetentionNotice,
	globals: { locale: 'de' },
	parameters: {
		docs: {
			description: {
				component: `Information, not an error: appointments are kept ${APPOINTMENT_RETENTION_DAYS} days (Europe/Berlin days), older ones are deleted for data protection. Shaped like the calendar's \`calendarPage__banner\`, with the info glyph so it does not rely on colour.`
			}
		}
	}
} satisfies Meta<typeof CalendarRetentionNotice>;
export default meta;
type Story = StoryObj<typeof meta>;

const play: Story['play'] = async ({ canvasElement }) => {
	const notice = within(canvasElement).getByRole('status');
	await expect(notice).toHaveTextContent(
		'Ältere Termine werden aus Datenschutzgründen gelöscht.'
	);
};

export const Default: Story = { play };

export const Phone: Story = { globals: phone390Globals, play };

export const Tablet: Story = { globals: tablet820Globals, play };
