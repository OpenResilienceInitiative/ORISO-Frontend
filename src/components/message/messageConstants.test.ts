import { describe, expect, it } from 'vite-plus/test';
import {
	parseMessagePrefixes,
	buildVisibleToPrefix,
	chatEndedText,
	chatEndedTextKey,
	SYSTEM_NOTIFICATION_PREFIX
} from './messageConstants';

describe('USER_LEFT_CHAT: who ended the chat (#1838)', () => {
	const leftChat = (extra: Record<string, unknown>) =>
		`${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
			type: 'USER_LEFT_CHAT',
			username: 'trout_milan_8303',
			...extra
		})}`;

	it.each([
		[{ endedBy: 'CONSULTANT' }, 'CONSULTANT'],
		[{ endedBy: 'ADVICE_SEEKER' }, 'ADVICE_SEEKER'],
		[{}, null],
		[{ endedBy: 'SOMEONE_ELSE' }, null]
	])('reads endedBy from %j', (extra, endedBy) => {
		expect(
			parseMessagePrefixes(leftChat(extra)).systemNotificationEndedBy
		).toBe(endedBy);
	});

	it.each([
		['ADVICE_SEEKER', true, 'message.userLeftChat'],
		['ADVICE_SEEKER', false, 'message.youEndedChat'],
		['CONSULTANT', true, 'message.youEndedChat'],
		['CONSULTANT', false, 'message.consultantLeftChat'],
		[null, true, 'message.userLeftChat'],
		[null, false, 'message.chatEnded']
	] as const)(
		'ended by %s, counsellor viewer %s -> %s',
		(endedBy, viewerIsConsultant, key) => {
			expect(chatEndedTextKey(endedBy, viewerIsConsultant)).toBe(key);
		}
	);
});

/**
 * FE#2346 follow-up: the counsellor read "User has left the chat" although
 * the notice names the advice seeker. The person is named as the rest of the
 * session names them; a mail or Matrix handle is never shown as a name. The
 * notice's text is not trusted: only the session's own, undeleted advice
 * seeker is named.
 */
describe('USER_LEFT_CHAT names the advice seeker (#2346)', () => {
	const translate = (key: string, values?: { name?: string }) =>
		({
			'message.personLeftChat': `${values?.name} has left the chat`,
			'message.userLeftChat': 'User has left the chat',
			'message.consultantLeftChat': 'Consultant has left the chat',
			'message.youEndedChat': 'You ended the chat',
			'message.chatEnded': 'The chat has ended'
		})[key] ?? `?${key}`;

	// The session's own advice seeker, as the session list knows them.
	const asker = { username: 'swallow_charlie_6032' };

	it.each([
		['ADVICE_SEEKER', 'swallow_charlie_6032'],
		[null, 'swallow_charlie_6032']
	] as const)(
		'a counsellor reads the username when ended by %s',
		(endedBy, username) => {
			expect(
				chatEndedText(translate, endedBy, true, username, asker)
			).toBe('swallow_charlie_6032 has left the chat');
		}
	);

	it.each([
		['a mail login', 'lisa.simpson_at_trail.ist'],
		['a mail address', 'lisa.simpson@trail.ist'],
		['a Matrix id', '@swallow_charlie_6032:dev.oriso.org'],
		['no name', ''],
		['no username field', undefined]
	])('keeps the role wording for %s', (_case, username) => {
		expect(
			chatEndedText(translate, 'ADVICE_SEEKER', true, username, {
				username
			})
		).toBe('User has left the chat');
	});

	it('shows the name the rest of the session shows: the alias first', () => {
		expect(
			chatEndedText(
				translate,
				'ADVICE_SEEKER',
				true,
				'swallow_charlie_6032',
				{
					username: 'swallow_charlie_6032',
					displayName: 'Maria K.'
				}
			)
		).toBe('Maria K. has left the chat');
	});

	it.each([
		['a deleted account', { ...asker, deleted: true }],
		[
			'a deleted guest',
			{
				...asker,
				temporaryAccount: {
					messageRetention: 'ALWAYS_TEMPORARY' as const,
					deleted: true
				}
			}
		]
	])('names no one for %s', (_case, deletedAsker) => {
		expect(
			chatEndedText(
				translate,
				'ADVICE_SEEKER',
				true,
				'swallow_charlie_6032',
				deletedAsker
			)
		).toBe('User has left the chat');
	});

	it('trusts no free text: a notice naming someone else keeps the role wording', () => {
		expect(
			chatEndedText(
				translate,
				'ADVICE_SEEKER',
				true,
				'Team notice: please call 0151 1234567',
				asker
			)
		).toBe('User has left the chat');
	});

	it('names no one without the session the notice belongs to', () => {
		expect(
			chatEndedText(
				translate,
				'ADVICE_SEEKER',
				true,
				'swallow_charlie_6032',
				null
			)
		).toBe('User has left the chat');
	});

	it.each([
		['CONSULTANT', true, 'You ended the chat'],
		['CONSULTANT', false, 'Consultant has left the chat'],
		['ADVICE_SEEKER', false, 'You ended the chat'],
		[null, false, 'The chat has ended']
	] as const)(
		'never names the advice seeker when ended by %s, counsellor viewer %s',
		(endedBy, viewerIsConsultant, text) => {
			expect(
				chatEndedText(
					translate,
					endedBy,
					viewerIsConsultant,
					'swallow_charlie_6032',
					asker
				)
			).toBe(text);
		}
	);
});

/**
 * ADR-017 hard cut: `[THREAD:…]` no longer carries thread identity. These
 * guard the one behaviour that survives — a purely cosmetic strip of a
 * leftover leading token — plus the unrelated prefixes that must keep working.
 */
describe('parseMessagePrefixes — ADR-017 thread cosmetic strip', () => {
	it('strips a leading [THREAD:…] token from the body with no thread semantics', () => {
		const parsed = parseMessagePrefixes('[THREAD:$root:hs] Hallo Welt');

		expect(parsed.cleanedMessage).toBe('Hallo Welt');
		// No thread fields are exposed anymore.
		expect(parsed).not.toHaveProperty('threadRootId');
		expect(parsed).not.toHaveProperty('isThreadMessage');
	});

	it('leaves a message without the token untouched', () => {
		expect(parseMessagePrefixes('kein Prefix hier').cleanedMessage).toBe(
			'kein Prefix hier'
		);
	});

	it('keeps VISIBLE_TO parsing intact (ADR-008 aside routing)', () => {
		const parsed = parseMessagePrefixes(
			`${buildVisibleToPrefix(['u1', 'u2'])} geheim`
		);

		expect(parsed.visibleToUserIds).toEqual(['u1', 'u2']);
		expect(parsed.cleanedMessage).toBe('geheim');
	});

	it('still strips the [THREAD:…] token even when combined with VISIBLE_TO', () => {
		const parsed = parseMessagePrefixes(
			`[THREAD:$root:hs] ${buildVisibleToPrefix(['u1'])} inhalt`
		);

		expect(parsed.visibleToUserIds).toEqual(['u1']);
		expect(parsed.cleanedMessage).toBe('inhalt');
	});
});

describe('persisted handover grant metadata', () => {
	const event = (metadata: unknown) =>
		'[SYSTEM_NOTIFICATION]' +
		JSON.stringify({
			type: 'CASE_HANDOVER_GRANTED',
			description: 'The counsellor has taken over.',
			handover: metadata
		});
	it('keeps the event-time NONE and completed takeover metadata', () => {
		expect(
			parseMessagePrefixes(
				event({
					requestId: 42,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				})
			).systemNotificationHandoverGrant
		).toEqual({
			requestId: 42,
			clientConsent: 'NONE',
			accessType: 'TAKEOVER'
		});
	});
	it.each([
		undefined,
		null,
		{},
		{ requestId: 0, clientConsent: 'NONE', accessType: 'TAKEOVER' },
		{ requestId: 42, clientConsent: 'UNKNOWN', accessType: 'TAKEOVER' },
		{ requestId: 42, clientConsent: 'NONE', accessType: 'UNKNOWN' }
	])(
		'does not infer a policy for missing or malformed metadata: %j',
		(metadata) => {
			const parsed = parseMessagePrefixes(event(metadata));
			expect(parsed.systemNotificationHandoverGrant).toBeNull();
			expect(parsed.systemNotificationDescription).toBe(
				'The counsellor has taken over.'
			);
		}
	);
});

describe('persisted initial acceptance metadata', () => {
	const event = (acceptance: unknown) =>
		'[SYSTEM_NOTIFICATION]' +
		JSON.stringify({ type: 'INQUIRY_ACCEPTED', acceptance });
	it('keeps the exact immutable acceptance scope and timestamp', () => {
		expect(
			parseMessagePrefixes(
				event({ sessionId: 73, acceptedAt: '2026-10-09T10:20:00Z' })
			).systemNotificationAcceptance
		).toEqual({ sessionId: 73, acceptedAt: '2026-10-09T10:20:00Z' });
	});
	it.each([
		undefined,
		{},
		{ sessionId: 0, acceptedAt: '2026-10-09T10:20:00Z' },
		{ sessionId: 73, acceptedAt: 'not-a-date' },
		{ sessionId: 73, acceptedAt: '2026-02-30T10:20:00Z' },
		{ sessionId: 73, acceptedAt: '2026-10-09T10:20:00' }
	])('rejects incomplete or invalid acceptance metadata: %j', (metadata) => {
		expect(
			parseMessagePrefixes(event(metadata)).systemNotificationAcceptance
		).toBeNull();
	});
});
