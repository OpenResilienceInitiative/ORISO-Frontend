import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';

import { ALIAS_MESSAGE_TYPES } from '../../api/apiSendAliasMessage';
import { Appointment } from './Appointment';
import {
	mobileParameters,
	phone390Globals,
	type MessageStoryParameters,
	withMessageShell
} from './messageStoryShell';
import './message.styles.scss';

/**
 * The appointment card. Four alias message types share one component and one
 * payload shape; the type selects the wording (set / cancelled / rescheduled /
 * initial appointment defined).
 *
 * Note the API: `data` is a **JSON string**, parsed unguarded with
 * `JSON.parse` at render time, so malformed data throws inside render rather
 * than degrading. There is deliberately no story for that case — it would only
 * ever render Storybook's error boundary. It is noted here because a backend
 * payload change would surface as a blank conversation, not as an error.
 *
 * Like the other alias-based messages, this path is currently not reachable —
 * see `ReassignMessage.stories.tsx` for the routing detail.
 */
const meta = {
	id: 'components-chat-appointment',
	title: 'Chat/System messages/Appointments',
	component: Appointment,
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Appointment card for the four appointment alias types. `data` is a JSON string; `messageType` picks the wording. Times are converted from UTC to local, so the rendered hour depends on the viewer’s timezone.'
			}
		}
	},
	decorators: [
		(Story, ctx) =>
			withMessageShell(Story, {
				parameters: ctx.parameters as MessageStoryParameters
			})
	]
} satisfies Meta<typeof Appointment>;

export default meta;
type Story = StoryObj<typeof meta>;

const appointment = (overrides: Record<string, unknown> = {}) =>
	JSON.stringify({
		title: 'Beratungstermin',
		user: 'sanftes Alpaka Mika',
		counselor: 'Karina P',
		date: '2026-08-12T09:00:00.000Z',
		duration: 50,
		location: 'Video',
		...overrides
	});

export const Set: Story = {
	name: 'Appointment set',
	args: {
		data: appointment(),
		messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_SET
	}
};

export const Cancelled: Story = {
	name: 'Appointment cancelled',
	args: {
		data: appointment(),
		messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_CANCELLED
	}
};

export const Rescheduled: Story = {
	name: 'Appointment rescheduled',
	args: {
		data: appointment({ date: '2026-08-19T13:30:00.000Z' }),
		messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_RESCHEDULED
	}
};

export const InitialAppointmentDefined: Story = {
	name: 'Initial appointment defined',
	args: {
		data: appointment(),
		messageType: ALIAS_MESSAGE_TYPES.INITIAL_APPOINTMENT_DEFINED
	}
};

export const WithNote: Story = {
	name: 'With a note (expandable)',
	args: {
		data: appointment({
			note: 'Bitte bringen Sie, wenn möglich, Ihre Unterlagen mit. Falls Ihnen der Termin nicht passt, melden Sie sich gern vorher.'
		}),
		messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_SET
	},
	parameters: {
		docs: {
			description: {
				story: 'The note is behind an expand toggle. Collapsed is the default state — click to expand.'
			}
		}
	}
};

export const LongTitleAndNames: Story = {
	name: 'Long title and generated name',
	args: {
		data: appointment({
			title: 'Ausführliches Erstgespräch zur Klärung der weiteren Begleitung',
			user: 'absichtslose Schildkröte Andrea'
		}),
		messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_SET
	}
};

export const Mobile: Story = {
	name: 'Mobile (390px) — with note',
	args: {
		data: appointment({
			note: 'Bitte bringen Sie, wenn möglich, Ihre Unterlagen mit.',
			user: 'absichtslose Schildkröte Andrea'
		}),
		messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_SET
	},
	parameters: mobileParameters,
	globals: phone390Globals
};

/*
 * #2351: the calendar file leaves ORISO, so it says what the subscription
 * feed says and nothing the counsellor typed. The download is caught here
 * (no file is saved) and its content is checked.
 */
const exported: { name?: string; ics?: Promise<string> } = {};

export const CalendarExportIsNeutral: Story = {
	name: 'Calendar export stays neutral',
	args: {
		data: appointment({
			title: 'Schuldnerberatung Familie Muster',
			note: 'Bitte den Räumungsbescheid mitbringen.',
			location: 'Hauptstraße 5, Springfield'
		}),
		messageType: ALIAS_MESSAGE_TYPES.APPOINTMENT_SET
	},
	parameters: {
		docs: {
			description: {
				story: 'The download carries the neutral title “ORISO-Termin”, the exact time and a link to the signed-in calendar: no title, note or place of the conversation, and a neutral file name.'
			}
		}
	},
	beforeEach() {
		const createObjectURL = URL.createObjectURL;
		const click = HTMLAnchorElement.prototype.click;
		const ownClick = Object.prototype.hasOwnProperty.call(
			HTMLAnchorElement.prototype,
			'click'
		);
		delete exported.name;
		delete exported.ics;
		// Only the calendar file is caught; anything else goes through.
		URL.createObjectURL = (object: Blob | MediaSource) => {
			if (
				!(object instanceof Blob) ||
				!object.type.includes('calendar')
			) {
				return createObjectURL(object);
			}
			exported.ics = object.text();
			return 'blob:calendar-export';
		};
		HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
			if (this.href !== 'blob:calendar-export') {
				return click.call(this);
			}
			exported.name = this.download;
		};
		return () => {
			URL.createObjectURL = createObjectURL;
			// `click` is inherited from HTMLElement: drop the own override
			// instead of pinning a copy that later spies would miss.
			if (ownClick) {
				HTMLAnchorElement.prototype.click = click;
			} else {
				delete (
					HTMLAnchorElement.prototype as Partial<HTMLAnchorElement>
				).click;
			}
		};
	},
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: /kalender|calendar/i })
		);
		await waitFor(() => expect(exported.name).toBeTruthy());
		const ics = ((await exported.ics) ?? '').replace(/\r\n /g, '');

		await expect(exported.name).toMatch(
			/^ORISO-Termin-2026-08-1[12]\.ics$/
		);
		await expect(ics).toContain('\r\nSUMMARY:ORISO-Termin\r\n');
		await expect(ics).toContain('\r\nDTSTART:20260812T090000Z\r\n');
		await expect(ics).toContain('\r\nDTEND:20260812T095000Z\r\n');
		await expect(ics).toContain(
			`\r\nURL:${window.location.origin}/booking/events\r\n`
		);
		await expect(ics).not.toMatch(/Schuldner|Muster|Räumung|Hauptstraße/);
		await expect(ics).not.toMatch(/\r\n(DESCRIPTION|LOCATION)[:;]/);
	}
};
