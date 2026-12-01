// @vitest-environment oriso-jsdom
/**
 * FE#2494 *4 (Frank, 30.11.2026): a reading colleague takes a Teamberatung
 * case over through the Case Handover "request access" with TEAM_TAKEOVER.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import * as api from '../../api/apiCaseHandover';
import { FETCH_ERRORS } from '../../api/fetchData';
import { clearCaseHandoverOperation } from './caseHandoverOperationStore';
import { isPendingTeamTakeover, useTeamTakeover } from './useTeamTakeover';

vi.mock('../../api/apiCaseHandover', () => ({
	apiRequestCaseHandoverAccess: vi.fn(),
	apiGetCaseHandoverStatus: vi.fn()
}));

const reading = {
	sessionId: 412,
	status: 'GRANTED',
	canViewContent: true,
	clientConsentRequired: false,
	auditOutcome: 'TEAM_READER',
	ownershipRevision: 3
};
const pending = {
	...reading,
	status: 'PENDING_CLIENT_CONSENT',
	auditOutcome: 'PENDING_CLIENT_CONSENT',
	accessType: 'TAKEOVER',
	clientConsentRequired: true
};

describe('useTeamTakeover', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		clearCaseHandoverOperation({
			actorId: 'jacqueline',
			sessionId: 412,
			kind: 'PULL'
		});
	});

	it('is absent for everyone but a colleague reading a team case', () => {
		const { result } = renderHook(() =>
			useTeamTakeover({
				enabled: false,
				sessionId: 412,
				actorId: 'jacqueline',
				status: reading
			})
		);
		expect(result.current).toBeUndefined();
	});

	it('requests the takeover with TEAM_TAKEOVER and the current ownership revision', async () => {
		vi.mocked(api.apiRequestCaseHandoverAccess).mockResolvedValue(pending);
		const onStatusChange = vi.fn();
		const { result } = renderHook(() =>
			useTeamTakeover({
				enabled: true,
				sessionId: 412,
				actorId: 'jacqueline',
				status: reading,
				onStatusChange
			})
		);
		expect(result.current?.pending).toBe(false);

		act(() => result.current?.onRequest());

		await waitFor(() =>
			expect(onStatusChange).toHaveBeenCalledWith(pending)
		);
		const [sessionId, reason, explanation, revision, operationId] =
			vi.mocked(api.apiRequestCaseHandoverAccess).mock.calls[0];
		expect([sessionId, reason, explanation, revision]).toEqual([
			412,
			'TEAM_TAKEOVER',
			'',
			3
		]);
		expect(operationId).toEqual(expect.any(String));
	});

	it('reports a failed request and shows what the server holds now', async () => {
		vi.mocked(api.apiRequestCaseHandoverAccess).mockRejectedValue(
			new Error('FORBIDDEN')
		);
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue(reading);
		const onStatusChange = vi.fn();
		const { result } = renderHook(() =>
			useTeamTakeover({
				enabled: true,
				sessionId: 412,
				actorId: 'jacqueline',
				status: reading,
				onStatusChange
			})
		);

		act(() => result.current?.onRequest());

		await waitFor(() => expect(result.current?.failed).toBe(true));
		await waitFor(() =>
			expect(onStatusChange).toHaveBeenCalledWith(reading)
		);
	});

	it('knows a takeover that waits for consent', () => {
		expect(isPendingTeamTakeover(pending)).toBe(true);
		expect(isPendingTeamTakeover(reading)).toBe(false);
		expect(
			isPendingTeamTakeover({ ...pending, accessType: 'CO_ACCESS' })
		).toBe(false);
	});

	it.each([
		[FETCH_ERRORS.CONFLICT, 4, false],
		['NETWORK_ERROR', 3, true]
	])(
		'retries %s with the correct revision and operation ID',
		async (message, revision, keepsId) => {
			vi.mocked(api.apiRequestCaseHandoverAccess)
				.mockRejectedValueOnce(new Error(message))
				.mockResolvedValueOnce(pending);
			const refreshed = { ...reading, ownershipRevision: 4 };
			vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValueOnce(
				refreshed
			);
			const onStatusChange = vi.fn();
			const { result, rerender } = renderHook(
				({ status }) =>
					useTeamTakeover({
						enabled: true,
						sessionId: 412,
						actorId: 'jacqueline',
						status,
						onStatusChange
					}),
				{ initialProps: { status: reading } }
			);
			act(() => result.current?.onRequest());
			await waitFor(() =>
				expect(onStatusChange).toHaveBeenCalledWith(refreshed)
			);
			rerender({ status: refreshed });
			await act(async () => result.current?.onRequest());
			const [first, retry] = vi.mocked(api.apiRequestCaseHandoverAccess)
				.mock.calls;
			expect(retry[3]).toBe(revision);
			expect(retry[4] === first[4]).toBe(keepsId);
		}
	);

	it.each(['POST', 'fallback GET'] as const)(
		'ignores a %s response after opening a different case',
		async (source) => {
			let resolve!: (status: api.CaseHandoverStatus) => void;
			const response = new Promise<api.CaseHandoverStatus>((done) => {
				resolve = done;
			});
			if (source === 'POST') {
				vi.mocked(api.apiRequestCaseHandoverAccess).mockReturnValueOnce(
					response
				);
			} else {
				vi.mocked(
					api.apiRequestCaseHandoverAccess
				).mockRejectedValueOnce(new Error('NETWORK_ERROR'));
				vi.mocked(api.apiGetCaseHandoverStatus).mockReturnValueOnce(
					response
				);
			}
			const onStatusChange = vi.fn();
			const { result, rerender } = renderHook(
				({ sessionId }) =>
					useTeamTakeover({
						enabled: true,
						sessionId,
						actorId: 'jacqueline',
						status: { ...reading, sessionId },
						onStatusChange
					}),
				{ initialProps: { sessionId: 412 } }
			);
			await act(async () => result.current?.onRequest());
			rerender({ sessionId: 413 });
			await act(async () => resolve(pending));
			expect(onStatusChange).not.toHaveBeenCalled();
			expect(result.current).toMatchObject({
				pending: false,
				failed: false
			});
		}
	);
});
