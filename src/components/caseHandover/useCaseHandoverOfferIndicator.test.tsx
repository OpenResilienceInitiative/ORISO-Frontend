// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import * as api from '../../api/apiCaseHandover';
import { useCaseHandoverOfferIndicator } from './useCaseHandoverOfferIndicator';

vi.mock('../../api/apiCaseHandover', () => ({
	apiGetCaseHandoverRecipients: vi.fn(),
	apiGetCaseHandoverRequestStatus: vi.fn(),
	apiGetCaseHandoverStatus: vi.fn()
}));
vi.mock('./useCaseHandoverResolutionEvents', () => ({
	useCaseHandoverResolutionEvents: vi.fn()
}));
vi.mock('./useCaseHandoverOffer', () => ({
	isWithdrawableOfferStatus: (status: string) =>
		status === 'PENDING_RECIPIENT_ACCEPTANCE' ||
		status === 'PENDING_CLIENT_CONSENT'
}));

const SESSION_ID = 260;
const offer = {
	requestId: 47,
	sessionId: SESSION_ID,
	status: 'PENDING_RECIPIENT_ACCEPTANCE',
	recipientConsultantId: 'hugo'
} as any;
const ownerStatus = (openOffer: unknown) =>
	({ sessionId: SESSION_ID, status: 'GRANTED', openOffer }) as any;

type Props = Parameters<typeof useCaseHandoverOfferIndicator>[0];
const render = (props: Partial<Props> = {}) =>
	renderHook((p: Props) => useCaseHandoverOfferIndicator(p), {
		initialProps: {
			sessionId: SESSION_ID,
			actorId: 'bart',
			enabled: true,
			dialogOpen: false,
			...props
		}
	});

describe('useCaseHandoverOfferIndicator — the header shows a pending offer', () => {
	afterEach(cleanup);
	beforeEach(() => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockReset();
		vi.mocked(api.apiGetCaseHandoverRequestStatus).mockReset();
		vi.mocked(api.apiGetCaseHandoverRecipients).mockResolvedValue([
			{ consultantId: 'hugo', displayName: 'Hugo Simpson' }
		]);
	});

	it('shows the open offer from the owner status, with the colleague name', async () => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue(
			ownerStatus(offer)
		);
		const { result } = render();
		await waitFor(() =>
			expect(result.current.indicator).toEqual({
				kind: 'pending',
				requestId: 47,
				status: 'PENDING_RECIPIENT_ACCEPTANCE',
				recipientName: 'Hugo Simpson'
			})
		);
	});

	it('shows nothing and reads nothing when not enabled (advice seeker, not owner)', async () => {
		const { result } = render({ enabled: false });
		await Promise.resolve();
		expect(api.apiGetCaseHandoverStatus).not.toHaveBeenCalled();
		expect(result.current.indicator).toBeUndefined();
	});

	it('shows nothing without an open offer', async () => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue(
			ownerStatus(null)
		);
		const { result } = render();
		await waitFor(() =>
			expect(api.apiGetCaseHandoverStatus).toHaveBeenCalled()
		);
		expect(result.current.indicator).toBeUndefined();
	});

	it('takes the offer the dialog just created, without waiting for a read', async () => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue(
			ownerStatus(null)
		);
		const { result, rerender } = render({ dialogOpen: true });
		rerender({
			sessionId: SESSION_ID,
			actorId: 'bart',
			enabled: true,
			dialogOpen: true,
			dialogOfferStatus: offer
		});
		await waitFor(() =>
			expect(result.current.indicator?.kind).toBe('pending')
		);
	});

	it('turns into "declined" when the colleague said no, and clears after a withdrawal', async () => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue(
			ownerStatus(offer)
		);
		const { result, rerender } = render();
		await waitFor(() =>
			expect(result.current.indicator?.kind).toBe('pending')
		);

		// The offer is no longer open; the request tells how it ended.
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue(
			ownerStatus(null)
		);
		vi.mocked(api.apiGetCaseHandoverRequestStatus).mockResolvedValue({
			...offer,
			status: 'RECIPIENT_DECLINED'
		});
		window.dispatchEvent(new Event('focus'));
		await waitFor(() =>
			expect(result.current.indicator?.kind).toBe('declined')
		);
		expect(result.current.indicator?.recipientName).toBe('Hugo Simpson');

		// The dialog withdrew / settled it: nothing left to show.
		rerender({
			sessionId: SESSION_ID,
			actorId: 'bart',
			enabled: true,
			dialogOpen: false,
			dialogOfferStatus: { ...offer, status: 'WITHDRAWN' }
		});
		await waitFor(() => expect(result.current.indicator).toBeUndefined());
	});

	it('drops the pennant when switching to another case', async () => {
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValueOnce(
			ownerStatus(offer)
		);
		const { result, rerender } = render();
		await waitFor(() =>
			expect(result.current.indicator?.kind).toBe('pending')
		);
		vi.mocked(api.apiGetCaseHandoverStatus).mockResolvedValue({
			sessionId: 261,
			status: 'GRANTED',
			openOffer: null
		} as any);
		rerender({
			sessionId: 261,
			actorId: 'bart',
			enabled: true,
			dialogOpen: false
		});
		expect(result.current.indicator).toBeUndefined();
	});
});
