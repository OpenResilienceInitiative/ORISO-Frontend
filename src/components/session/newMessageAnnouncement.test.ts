// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';
import {
	ANNOUNCEMENT_MAX_CHARS,
	newMessageAnnouncement
} from './newMessageAnnouncement';

const t = (key: string, values?: Record<string, string>) =>
	`${key}|${values?.name ?? ''}|${values?.text ?? ''}`;

const message = (overrides: Record<string, unknown> = {}) =>
	({
		_id: '$m1',
		message: 'Hallo, wie geht es Ihnen?',
		userId: '@counsellor1:matrix.example.org',
		displayName: 'Anna',
		username: 'anna',
		t: null,
		...overrides
	}) as any;

describe('newMessageAnnouncement', () => {
	it('names the sender and reads the message as plain text', () => {
		expect(
			newMessageAnnouncement(
				message({ message: '<p>Hallo <b>du</b></p>' }),
				'Anna',
				t
			)
		).toBe('session.announcement.newMessage|Anna|Hallo du');
	});

	it('names only the sender of a message without text', () => {
		expect(
			newMessageAnnouncement(message({ message: '' }), 'Anna', t)
		).toBe('session.announcement.newMessageNoText|Anna|');
	});

	it('does not read out the fallback text of a message it cannot decrypt', () => {
		expect(
			newMessageAnnouncement(
				message({
					message: 'Encrypted message',
					undecryptableReason: 'missing-key'
				}),
				'Anna',
				t
			)
		).toBe('session.announcement.newMessageNoText|Anna|');
	});

	it('shortens a long message', () => {
		const text = newMessageAnnouncement(
			message({ message: 'a'.repeat(500) }),
			'Anna',
			t
		)!.split('|')[2];
		expect(text.length).toBe(ANNOUNCEMENT_MAX_CHARS + 1);
		expect(text.endsWith('…')).toBe(true);
	});

	it('announces no platform notice, call event or system row', () => {
		expect(
			newMessageAnnouncement(
				message({ alias: { messageType: 'VIDEOCALL' } }),
				'Anna',
				t
			)
		).toBeNull();
		expect(
			newMessageAnnouncement(message({ t: 'rm' }), 'Anna', t)
		).toBeNull();
	});

	it('does not cut an emoji in half at the limit', () => {
		const text = newMessageAnnouncement(
			message({
				message: `${'a'.repeat(ANNOUNCEMENT_MAX_CHARS - 1)}😀 und mehr`
			}),
			'Anna',
			t
		)!.split('|')[2];
		expect(text).toBe(`${'a'.repeat(ANNOUNCEMENT_MAX_CHARS - 1)}😀…`);
	});

	it('does not read out the words of a message a moderator blurred', () => {
		expect(
			newMessageAnnouncement(
				message({
					message: 'Mein Name ist Erika Muster',
					passageBlurs: [{ id: '$b1', start: 12, end: 24 }]
				}),
				'Anna',
				t
			)
		).toBe('session.announcement.newMessageNoText|Anna|');
	});

	it('does not read out a call card', () => {
		expect(
			newMessageAnnouncement(
				message({
					message: 'video call running',
					callLifecycle: {
						callId: 'c1',
						state: 'running',
						callType: 'video'
					}
				}),
				'Anna',
				t
			)
		).toBeNull();
	});

	it('does not read out a message addressed only to other people', () => {
		const targeted = message({
			message:
				'[VISIBLE_TO:@participant-a:matrix.example.org] Nur für dich'
		});
		const notARecipient = new Set(['@participant-b:matrix.example.org']);
		expect(newMessageAnnouncement(targeted, 'Anna', t, notARecipient)).toBe(
			null
		);
		// Without knowing who reads, a targeted message stays silent.
		expect(newMessageAnnouncement(targeted, 'Anna', t)).toBeNull();
	});

	it('reads out a targeted message to one of its recipients', () => {
		expect(
			newMessageAnnouncement(
				message({
					message:
						'[VISIBLE_TO:@participant-a:matrix.example.org] Nur für dich'
				}),
				'Anna',
				t,
				new Set(['participant-a'])
			)
		).toBe('session.announcement.newMessage|Anna|Nur für dich');
	});
});
