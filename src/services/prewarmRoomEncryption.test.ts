import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { setMatrixClientServiceRef } from './matrixClientRegistry';
import { prewarmRoomEncryption } from './prewarmRoomEncryption';

const serviceWith = (client: unknown) =>
	({ getClient: () => client }) as unknown as Parameters<
		typeof setMatrixClientServiceRef
	>[0];

describe('prewarmRoomEncryption', () => {
	afterEach(() => setMatrixClientServiceRef(null));

	it('asks the crypto stack to share the room key of a known room', () => {
		const room = { roomId: '!r:x' };
		const prepareToEncrypt = vi.fn();
		setMatrixClientServiceRef(
			serviceWith({
				getRoom: (id: string) => (id === '!r:x' ? room : null),
				getCrypto: () => ({ prepareToEncrypt })
			})
		);

		prewarmRoomEncryption('!r:x');

		expect(prepareToEncrypt).toHaveBeenCalledWith(room);
	});

	it('does nothing without a room id, client, room or crypto', () => {
		const prepareToEncrypt = vi.fn();
		prewarmRoomEncryption(undefined);
		prewarmRoomEncryption('!r:x');
		setMatrixClientServiceRef(
			serviceWith({
				getRoom: () => null,
				getCrypto: () => ({ prepareToEncrypt })
			})
		);
		prewarmRoomEncryption('!r:x');
		setMatrixClientServiceRef(
			serviceWith({ getRoom: () => ({}), getCrypto: () => undefined })
		);
		expect(() => prewarmRoomEncryption('!r:x')).not.toThrow();
		expect(prepareToEncrypt).not.toHaveBeenCalled();
	});

	// Only a synchronous throw reaches us: an asynchronous failure stays in
	// the SDK, and the call's first encrypted send shares the key again.
	it('never throws when the crypto stack throws synchronously', () => {
		setMatrixClientServiceRef(
			serviceWith({
				getRoom: () => ({}),
				getCrypto: () => ({
					prepareToEncrypt: () => {
						throw new Error('not ready');
					}
				})
			})
		);
		expect(() => prewarmRoomEncryption('!r:x')).not.toThrow();
	});
});
