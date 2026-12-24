import { describe, expect, it, vi } from 'vite-plus/test';
import { ConnectionError } from 'matrix-js-sdk';
import { createBrowserMatrixSdkClient } from './browserMatrixSdkClient';

const makeClient = () => {
	const client = createBrowserMatrixSdkClient({
		baseUrl: 'https://matrix.example.org',
		userId: '@counsellor:example.org',
		accessToken: 'not-a-real-token'
	});
	const authedRequest = vi.fn().mockResolvedValue({});
	(
		client.http as unknown as { authedRequest: typeof authedRequest }
	).authedRequest = authedRequest;
	const shareRoomHistoryWithUser = vi.fn().mockResolvedValue(undefined);
	// The SDK shares history through its crypto backend inside invite().
	(client as unknown as { cryptoBackend: unknown }).cryptoBackend = {
		shareRoomHistoryWithUser
	};
	return { client, authedRequest, shareRoomHistoryWithUser };
};

describe('BrowserMatrixSdkClient.invite', () => {
	it('invites without sharing encrypted room history', async () => {
		const { client, authedRequest, shareRoomHistoryWithUser } =
			makeClient();

		// The room is not in the store, which the SDK treats as `shared`
		// visibility and would share history for.
		await client.invite('!room:example.org', '@seeker:example.org');

		expect(shareRoomHistoryWithUser).not.toHaveBeenCalled();
		expect(authedRequest).toHaveBeenCalledWith(
			'POST',
			'/rooms/!room%3Aexample.org/invite',
			undefined,
			{ user_id: '@seeker:example.org' }
		);
	});

	it('passes a reason, as a string or in the options', async () => {
		const { client, authedRequest } = makeClient();

		await client.invite('!room:example.org', '@a:example.org', 'handover');
		await client.invite('!room:example.org', '@b:example.org', {
			reason: 'second opinion'
		});

		expect(authedRequest.mock.calls.map((call) => call[3])).toEqual([
			{ user_id: '@a:example.org', reason: 'handover' },
			{ user_id: '@b:example.org', reason: 'second opinion' }
		]);
	});
});

describe('BrowserMatrixSdkClient sending without a connection', () => {
	// From matrix-js-sdk 45 the default scheduler retries connection errors for
	// 30 s: the composer stays blocked and a discarded recording still goes out.
	it('gives up at once, so the person sees the failure and decides', () => {
		const { client } = makeClient();

		const wait = client.scheduler!.retryAlgorithm(
			null,
			1,
			new ConnectionError('offline')
		);

		expect(wait).toBe(-1);
	});
});
