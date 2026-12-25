// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vitest';
import type { DirectLink } from '../conversationCreate/directLink/directLink';
import type { CalendarEntry } from './calendarModel';
import { invitationFor } from './useAppointmentInvitations';

const entry = (over: Partial<CalendarEntry> = {}): CalendarEntry => ({
	id: 'apt-1',
	type: 'appointment',
	kind: 'video',
	start: '2026-12-03T10:00:00',
	end: '2026-12-03T11:00:00',
	ownerId: 'me',
	title: 'lisa.simpson',
	sessionId: 42,
	...over
});

const link = (over: Partial<DirectLink>): DirectLink =>
	({
		id: 'l',
		url: 'https://app.example/einladung/x',
		topic: 'Schulden',
		active: true,
		...over
	}) as DirectLink;

describe('invitationFor (FE#2597 *34)', () => {
	it('takes the Direkteinladung that carries the appointment', () => {
		const links = [
			link({ id: 'other', url: 'https://a/other', sessionId: 42 }),
			link({
				id: 'own',
				url: 'https://a/own',
				appointment: {
					id: 'apt-1',
					start: '2026-12-03T10:00:00Z',
					end: '2026-12-03T11:00:00Z'
				}
			})
		];
		expect(invitationFor(links, entry())).toEqual({
			url: 'https://a/own',
			topic: 'Schulden'
		});
	});

	it('falls back to an active link of the same conversation', () => {
		expect(
			invitationFor(
				[
					link({
						url: 'https://a/old',
						sessionId: 42,
						active: false
					}),
					link({
						url: 'https://a/gone',
						sessionId: 42,
						expired: true
					}),
					link({ url: 'https://a/live', sessionId: 42, topic: '' })
				],
				entry()
			)
		).toEqual({ url: 'https://a/live', topic: undefined });
	});

	it('never falls back to a link made for another appointment (review on #2619)', () => {
		expect(
			invitationFor(
				[
					link({
						url: 'https://a/other-date',
						sessionId: 42,
						appointment: {
							id: 'apt-2',
							start: '2026-12-10T10:00:00Z',
							end: '2026-12-10T11:00:00Z'
						}
					}),
					link({ url: 'https://a/plain', sessionId: 42 })
				],
				entry()
			)
		).toEqual({ url: 'https://a/plain', topic: 'Schulden' });
	});

	it('has none for blockers or without a matching link', () => {
		expect(
			invitationFor([link({ sessionId: 7 })], entry())
		).toBeUndefined();
		expect(
			invitationFor(
				[link({ sessionId: 42 })],
				entry({ type: 'blocker', sessionId: undefined })
			)
		).toBeUndefined();
	});
});
