import { MatrixClient } from 'matrix-js-sdk/lib/client';
import {
	MatrixScheduler,
	MemoryCryptoStore,
	MemoryStore,
	Method,
	type EmptyObject,
	type ICreateClientOpts,
	type InviteOpts,
	type IStartClientOpts
} from 'matrix-js-sdk';
import { encodeUri } from 'matrix-js-sdk/lib/utils';
import type { SyncApiOptions } from 'matrix-js-sdk/lib/sync';

const cancelledStartup = new Error('Matrix sync startup cancelled');

/** An ORISO client has one lifetime. A refresh creates a fresh SDK client. */
class BrowserMatrixSdkClient extends MatrixClient {
	private stopped = false;
	private starting = false;

	constructor(
		options: ICreateClientOpts,
		private isStartupActive?: () => boolean
	) {
		super(options);
	}

	public override async startClient(
		options?: IStartClientOpts
	): Promise<void> {
		if (this.stopped || this.starting || this.clientRunning) return;
		this.starting = true;
		try {
			await super.startClient(options);
		} catch (error) {
			if (error !== cancelledStartup) throw error;
			if (!this.stopped) this.stopClient();
		} finally {
			this.starting = false;
			this.isStartupActive = undefined;
		}
	}

	public override stopClient(): void {
		this.stopped = true;
		super.stopClient();
	}

	/**
	 * Invites without sharing encrypted room history.
	 *
	 * From matrix-js-sdk 41.5.0 on, `invite()` sends the invitee the keys to
	 * earlier encrypted messages whenever the room's history visibility allows
	 * it, or the room is not in the local store yet, and the opt-out became a
	 * no-op. ORISO shares history only through its consent flow
	 * (`matrixRoomHistoryKeyTransfer`: the invitee asks, a member approves).
	 * Until data protection decides otherwise (Frank, Dec 2026, #232), an
	 * invite is only the membership change, as in matrix-js-sdk 38.
	 */
	public override async invite(
		roomId: string,
		userId: string,
		opts: InviteOpts | string = {}
	): Promise<EmptyObject> {
		// The SDK still accepts a bare string as the reason (older API).
		const reason = opts instanceof Object ? opts.reason : opts;
		return this.http.authedRequest<EmptyObject>(
			Method.Post,
			encodeUri('/rooms/$roomId/invite', { $roomId: roomId }),
			undefined,
			reason === undefined
				? { user_id: userId }
				: { user_id: userId, reason }
		);
	}

	protected override buildSyncApiOptions(): SyncApiOptions {
		// SDK 38.4.0 awaits server versions before creating SyncApi, without
		// rechecking stopClient. This hook runs before that construction.
		if (
			this.starting &&
			(this.stopped || this.isStartupActive?.() === false)
		) {
			throw cancelledStartup;
		}
		return super.buildSyncApiOptions();
	}
}

export const createBrowserMatrixSdkClient = (
	options: ICreateClientOpts,
	isStartupActive?: () => boolean
): MatrixClient =>
	new BrowserMatrixSdkClient(
		{
			...options,
			// Keep matrix-js-sdk createClient's defaults for the browser.
			store:
				options.store ??
				new MemoryStore({ localStorage: globalThis.localStorage }),
			// A send without a connection fails at once, as in matrix-js-sdk 38.
			// The SDK 45 default retries it for 30 s behind the composer's back.
			scheduler:
				options.scheduler ??
				new MatrixScheduler(MatrixScheduler.RETRY_BACKOFF_RATELIMIT),
			cryptoStore: options.cryptoStore ?? new MemoryCryptoStore()
		},
		isStartupActive
	);
