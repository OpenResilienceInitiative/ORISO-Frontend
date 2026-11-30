// @vitest-environment jsdom
import * as React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { ActiveSessionContext, UserDataContext } from '../../globalState';
import * as api from '../../api/apiCaseHandover';
import * as store from './caseHandoverOperationStore';
import { useCaseHandoverOffer } from './useCaseHandoverOffer';

vi.mock('../../api/apiCaseHandover', () => ({
	apiCreateCaseHandoverOffer: vi.fn(),
	apiGetCaseHandoverReasons: vi.fn(),
	apiGetCaseHandoverRecipients: vi.fn(),
	apiGetCaseHandoverRequestStatus: vi.fn(),
	apiGetCaseHandoverStatus: vi.fn(),
	apiWithdrawCaseHandoverOffer: vi.fn()
}));
vi.mock('./caseHandoverOperationStore', () => ({
	activateCaseHandoverActor: vi.fn(),
	clearCaseHandoverOperation: vi.fn(),
	getCaseHandoverOperation: vi.fn(),
	getOrCreateCaseHandoverOperation: vi.fn(),
	recordCaseHandoverOperationStatus: vi.fn()
}));
vi.mock('./useCaseHandoverResolutionEvents', () => ({
	useCaseHandoverResolutionEvents: vi.fn()
}));

const SESSION_ID = 13;
const pending = {
	requestId: 5,
	sessionId: SESSION_ID,
	status: 'PENDING_RECIPIENT_ACCEPTANCE'
} as any;

const deferred = <T,>() => {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => (resolve = done));
	return { promise, resolve };
};

const render = () => {
	const wrapper = ({ children }: { children: React.ReactNode }) => (
		<UserDataContext.Provider value={{ userData: { userId: 'c1' } } as any}>
			<ActiveSessionContext.Provider
				value={{ activeSession: { item: { id: SESSION_ID } } } as any}
			>
				{children}
			</ActiveSessionContext.Provider>
		</UserDataContext.Provider>
	);
	return renderHook(() => useCaseHandoverOffer(), { wrapper });
};

describe('useCaseHandoverOffer — the "Beratung übergeben" form never stays loading', () => {
	beforeEach(() => {
		vi.mocked(api.apiGetCaseHandoverRecipients).mockResolvedValue([]);
		vi.mocked(api.apiGetCaseHandoverReasons).mockResolvedValue([]);
		vi.mocked(store.getCaseHandoverOperation).mockReturnValue(undefined);
	});

	it('finishes loading when a status refresh starts while the form reloads', async () => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue({
			sessionId: SESSION_ID,
			ownershipRevision: 1,
			openOffer: pending
		} as any);
		vi.mocked(api.apiGetCaseHandoverRequestStatus).mockResolvedValue(
			pending
		);
		const { result } = render();
		act(() => result.current.handleOpen());
		await waitFor(() => expect(result.current.offerStatus).toBeTruthy());

		const reload = deferred<any>();
		vi.mocked(api.apiGetCaseHandoverStatus).mockReturnValueOnce(
			reload.promise
		);
		act(() => void result.current.loadForm());
		expect(result.current.loading).toBe(true);
		// Coming back to the tab refreshes the pending offer meanwhile.
		act(() => void window.dispatchEvent(new Event('focus')));
		await act(async () =>
			reload.resolve({ sessionId: SESSION_ID, ownershipRevision: 2 })
		);

		await waitFor(() => expect(result.current.loading).toBe(false));
		expect(result.current.status?.ownershipRevision).toBe(2);
	});

	it('is not loading when reopened onto a retained offer after closing mid-load', async () => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockReturnValue(
			new Promise(() => undefined)
		);
		vi.mocked(api.apiGetCaseHandoverRequestStatus).mockResolvedValue(
			pending
		);
		const { result } = render();
		act(() => result.current.handleOpen());
		expect(result.current.loading).toBe(true);
		act(() => result.current.handleClose());
		expect(result.current.loading).toBe(false);

		vi.mocked(store.getCaseHandoverOperation).mockReturnValue({
			status: pending,
			reasonCode: 'PLANNED_ABSENCE',
			targetConsultantId: 'colleague-1'
		} as any);
		act(() => result.current.handleOpen());
		expect(result.current.loading).toBe(false);
	});
});
