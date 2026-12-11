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
});
