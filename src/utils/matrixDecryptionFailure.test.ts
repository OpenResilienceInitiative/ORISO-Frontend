import { MatrixEvent, type Room } from 'matrix-js-sdk';
import { describe, expect, it } from 'vite-plus/test';
import {
	failedSessionKeys,
	getUndecryptedReason,
	isDecryptionPending,
	isMissingKeyDecryptionFailure,
	isSettledDecryptionFailure,
	isUndecryptedRoomEvent
} from './matrixDecryptionFailure';

const failedEvent = (reason: string | null) => ({
	getType: () => 'm.room.encrypted',
	getContent: () => ({ msgtype: 'm.bad.encrypted' }),
	getClearContent: () => ({ msgtype: 'm.bad.encrypted' }),
	isDecryptionFailure: () => true,
	decryptionFailureReason: reason
});

describe('missing-key classification (#1827)', () => {
	it.each([
		'MEGOLM_UNKNOWN_INBOUND_SESSION_ID',
		'MEGOLM_KEY_WITHHELD',
		'MEGOLM_KEY_WITHHELD_FOR_UNVERIFIED_DEVICE',
		'HISTORICAL_MESSAGE_NO_KEY_BACKUP',
		'HISTORICAL_MESSAGE_BACKUP_UNCONFIGURED',
		'HISTORICAL_MESSAGE_WORKING_BACKUP',
		'HISTORICAL_MESSAGE_USER_NOT_JOINED'
	])('treats %s as "key missing on this device"', (reason) => {
		expect(isMissingKeyDecryptionFailure(failedEvent(reason))).toBe(true);
		expect(getUndecryptedReason(failedEvent(reason))).toBe('missing-key');
	});

	it.each([
		'OLM_UNKNOWN_MESSAGE_INDEX',
		'SENDER_IDENTITY_PREVIOUSLY_VERIFIED',
		'UNSIGNED_SENDER_DEVICE',
		'UNKNOWN_SENDER_DEVICE',
		'UNKNOWN_ERROR',
		null
	])('keeps %s as a generic undecryptable message', (reason) => {
		expect(isMissingKeyDecryptionFailure(failedEvent(reason))).toBe(false);
		expect(getUndecryptedReason(failedEvent(reason))).toBe('other');
	});

	it('does not classify an encrypted event that is still decrypting', () => {
		const pending = {
			getType: () => 'm.room.encrypted',
			getContent: () => ({ algorithm: 'm.megolm.v1.aes-sha2' }),
			getClearContent: () => undefined,
			isDecryptionFailure: () => false,
			decryptionFailureReason: null
		};
		expect(getUndecryptedReason(pending)).toBe('other');
		expect(isMissingKeyDecryptionFailure(pending)).toBe(false);
	});

	it('returns null for a readable message, even with a stale failure reason', () => {
		const readable = {
			getType: () => 'm.room.message',
			getContent: () => ({ msgtype: 'm.text', body: 'Hallo' }),
			getClearContent: () => ({ msgtype: 'm.text', body: 'Hallo' }),
			isDecryptionFailure: () => false,
			decryptionFailureReason: 'MEGOLM_UNKNOWN_INBOUND_SESSION_ID'
		};
		expect(getUndecryptedReason(readable)).toBeNull();
		expect(isMissingKeyDecryptionFailure(readable)).toBe(false);
	});
});

describe('settled decryption failures (#2858)', () => {
	const encrypted = (state: {
		failed: boolean;
		running?: boolean;
		notStarted?: boolean;
	}) => ({
		getType: () => 'm.room.encrypted',
		getContent: () => ({}),
		getClearContent: () => null,
		isDecryptionFailure: () => state.failed,
		isBeingDecrypted: () => state.running === true,
		shouldAttemptDecryption: () => state.notStarted === true
	});

	it('counts a failure the SDK has finished with', () => {
		const event = encrypted({ failed: true });
		expect(isDecryptionPending(event)).toBe(false);
		expect(isSettledDecryptionFailure(event)).toBe(true);
	});

	it('does not count an event that is being decrypted or retried', () => {
		expect(
			isSettledDecryptionFailure(
				encrypted({ failed: false, running: true })
			)
		).toBe(false);
		expect(
			isSettledDecryptionFailure(
				encrypted({ failed: true, running: true })
			)
		).toBe(false);
	});

	it('does not count an event whose decryption has not started', () => {
		expect(
			isSettledDecryptionFailure(
				encrypted({ failed: false, notStarted: true })
			)
		).toBe(false);
	});

	it('counts a raw failure shape without SDK methods', () => {
		expect(
			isSettledDecryptionFailure({
				getContent: () => ({ msgtype: 'm.bad.encrypted' })
			})
		).toBe(true);
	});
});

describe('deleted messages (#3041)', () => {
	const encryptedMessage = (id: string) =>
		new MatrixEvent({
			event_id: id,
			room_id: '!room:example.org',
			sender: '@anna:example.org',
			type: 'm.room.encrypted',
			origin_server_ts: 1,
			content: {
				algorithm: 'm.megolm.v1.aes-sha2',
				ciphertext: 'sealed',
				session_id: `session-of-${id}`
			}
		});
	const decrypt = (event: MatrixEvent, readable: boolean) =>
		event.attemptDecryption({
			decryptEvent: async () => {
				if (!readable) throw new Error('missing room key');
				return {
					clearEvent: {
						type: 'm.room.message',
						content: { msgtype: 'm.text', body: 'Hello' }
					}
				};
			}
		} as unknown as Parameters<MatrixEvent['attemptDecryption']>[0]);
	const remove = (event: MatrixEvent) =>
		event.makeRedacted(
			new MatrixEvent({
				event_id: '$redaction',
				sender: '@anna:example.org',
				type: 'm.room.redaction',
				content: {}
			}),
			{} as Room
		);

	it.each([
		['a readable message', true],
		['a message this device could not read', false]
	])('has nothing to unlock once %s is deleted', async (_label, readable) => {
		const event = encryptedMessage('$deleted');
		await decrypt(event, readable);
		expect(isUndecryptedRoomEvent(event)).toBe(!readable);

		remove(event);

		// The SDK drops the clear content and falls back to the sealed type.
		expect(event.getType()).toBe('m.room.encrypted');
		expect(event.getClearContent()).toBeNull();
		expect(isUndecryptedRoomEvent(event)).toBe(false);
		expect(getUndecryptedReason(event)).toBeNull();
		expect(isSettledDecryptionFailure(event)).toBe(false);
	});

	it('asks for the key of the unreadable message only, not of the deleted one', async () => {
		const deleted = encryptedMessage('$deleted');
		await decrypt(deleted, true);
		remove(deleted);
		const unreadable = encryptedMessage('$unreadable');
		await decrypt(unreadable, false);

		expect(failedSessionKeys([deleted, unreadable])).toEqual([
			'session:session-of-$unreadable'
		]);
	});
});
