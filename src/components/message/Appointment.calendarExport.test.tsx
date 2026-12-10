// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { ALIAS_MESSAGE_TYPES } from '../../api/apiSendAliasMessage';
import { Appointment } from './Appointment';

/*
 * #2351 / #1050: a calendar file leaves ORISO (Google, Outlook, phones), so
 * the single-appointment download says no more than the counsellor's
 * subscription feed: the neutral title, the exact time and the normal
 * signed-in calendar entry point. Nothing the counsellor typed.
 */

const download = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('../../utils/downloadICSFile', () => ({
	downloadICSFile: download
}));

afterEach(() => {
	cleanup();
	download.mockClear();
});

const SYNTHETIC = {
	title: 'Zzsecrettitle Schuldnerberatung',
	note: 'Zzsecretnote bring the eviction letter',
	location: 'Zzsecretlocation Hauptstrasse 5'
};

const exportAppointment = (
	overrides: Record<string, unknown> = {},
	messageId?: string
) => {
	render(
		<Appointment
			data={JSON.stringify({
				title: SYNTHETIC.title,
				date: '2026-08-12T09:00:00.000Z',
				duration: 50,
				location: SYNTHETIC.location,
				note: SYNTHETIC.note,
				...overrides
			})}
			messageType={ALIAS_MESSAGE_TYPES.APPOINTMENT_SET}
			messageId={messageId}
		/>
	);
	fireEvent.click(
		screen.getByRole('button', {
			name: 'message.appointmentSet.addToCalendar'
		})
	);
	expect(download).toHaveBeenCalledTimes(1);
	const [filename, ics] = download.mock.calls[0] as [string, string];
	// Unfold RFC 5545 continuation lines before looking for content.
	return { filename, ics: ics.replace(/\r\n /g, '') };
};

describe('Appointment calendar export', () => {
	it('carries no title, note or location of the conversation', () => {
		const { filename, ics } = exportAppointment();

		for (const value of Object.values(SYNTHETIC)) {
			expect(ics).not.toContain(value.split(' ')[0]);
			expect(filename).not.toContain(value.split(' ')[0]);
		}
		expect(ics).not.toMatch(/^DESCRIPTION/m);
		expect(ics).not.toMatch(/^LOCATION/m);
	});

	it('uses the neutral title of the subscription feed in SUMMARY and name', () => {
		const { filename, ics } = exportAppointment();

		expect(ics).toMatch(/^SUMMARY:ORISO-Termin\r$/m);
		expect(filename).toMatch(/^ORISO-Termin-2026-08-1[12]$/);
	});

	it('keeps the exact start and end', () => {
		const { ics } = exportAppointment();

		expect(ics).toMatch(/^DTSTART:20260812T090000Z\r$/m);
		expect(ics).toMatch(/^DTEND:20260812T095000Z\r$/m);
	});

	it('links only to the signed-in calendar entry point', () => {
		const { ics } = exportAppointment();

		expect(ics).toContain(
			`\r\nURL:${window.location.origin}/booking/events\r\n`
		);
	});

	it('gives the same appointment the same uid on every export', () => {
		const first = exportAppointment().ics.match(/^UID:(.+)\r$/m)?.[1];
		cleanup();
		download.mockClear();
		const second = exportAppointment({
			title: 'Another title',
			note: undefined
		}).ics.match(/^UID:(.+)\r$/m)?.[1];

		expect(first).toBeTruthy();
		expect(second).toBe(first);
	});

	it('keeps two messages at the same time apart by their message id', () => {
		const uid = (messageId: string) => {
			cleanup();
			download.mockClear();
			return exportAppointment({}, messageId).ics.match(
				/^UID:(.+)\r$/m
			)?.[1];
		};

		expect(uid('$one:matrix.test')).toBe(uid('$one:matrix.test'));
		expect(uid('$one:matrix.test')).not.toBe(uid('$two:matrix.test'));
		expect(uid('$one:matrix.test')).not.toContain('Zzsecret');
	});

	it('stays neutral without a note', () => {
		const { ics } = exportAppointment({ note: undefined });

		expect(ics).toMatch(/^SUMMARY:ORISO-Termin\r$/m);
		expect(ics).not.toMatch(/^(DESCRIPTION|LOCATION)/m);
		expect(ics).not.toContain('Zzsecret');
	});
});
