// @vitest-environment oriso-jsdom
import { describe, expect, it, vi } from 'vite-plus/test';
import { refetchEnquiryListState } from './refetchEnquiryList';

describe('refetchEnquiryListState', () => {
	it('does not advance two feed offsets after loading one page from each', async () => {
		const setCurrentOffset = vi.fn();
		await refetchEnquiryListState({
			fetchPage: async () => ({
				sessions: Array.from({ length: 30 }, (_, i) => i),
				total: 60,
				nextOffset: 15
			}),
			pageSize: 15,
			replaceSessions: vi.fn(),
			setTotalItems: vi.fn(),
			setCurrentOffset
		});
		expect(setCurrentOffset).toHaveBeenCalledWith(0);
	});

	it('keeps the requested window after a refresh with deduplicated rows', async () => {
		const setCurrentOffset = vi.fn();
		await refetchEnquiryListState({
			fetchPage: async () => ({
				sessions: [1, 2],
				total: 60,
				nextOffset: 45
			}),
			pageSize: 15,
			replaceSessions: vi.fn(),
			setTotalItems: vi.fn(),
			setCurrentOffset
		});
		expect(setCurrentOffset).toHaveBeenCalledWith(30);
	});
	it.each(['EMPTY', 'FORBIDDEN', 'UNAUTHORIZED'])(
		'clears the visible queue and pagination on %s',
		async (message) => {
			const replaceSessions = vi.fn();
			const setTotalItems = vi.fn();
			const setCurrentOffset = vi.fn();

			await refetchEnquiryListState({
				fetchPage: () => Promise.reject(new Error(message)),
				replaceSessions,
				setTotalItems,
				setCurrentOffset
			});

			expect(replaceSessions).toHaveBeenCalledWith([]);
			expect(setTotalItems).toHaveBeenCalledWith(0);
			expect(setCurrentOffset).toHaveBeenCalledWith(0);
		}
	);

	it.each(['CATCH_ALL', 'TIMEOUT', 'ABORT'])(
		'leaves the previous queue intact on %s',
		async (message) => {
			const replaceSessions = vi.fn();
			const setTotalItems = vi.fn();
			const setCurrentOffset = vi.fn();
			await refetchEnquiryListState({
				fetchPage: () => Promise.reject(new Error(message)),
				replaceSessions,
				setTotalItems,
				setCurrentOffset
			});
			expect(replaceSessions).not.toHaveBeenCalled();
			expect(setTotalItems).not.toHaveBeenCalled();
			expect(setCurrentOffset).not.toHaveBeenCalled();
		}
	);
});

it.each(['success', 'EMPTY', 'FORBIDDEN', 'UNAUTHORIZED'] as const)(
	'does not restore an obsolete %s response after newer reconciliation',
	async (kind) => {
		let finish: (value: { sessions: string[]; total: number }) => void;
		let fail: (error: Error) => void;
		const pending = new Promise<{ sessions: string[]; total: number }>(
			(resolve, reject) => {
				finish = resolve;
				fail = reject;
			}
		);
		const controller = new AbortController();
		const replaceSessions = vi.fn();
		const setTotalItems = vi.fn();
		const setCurrentOffset = vi.fn();
		const previous = refetchEnquiryListState({
			fetchPage: () => pending,
			signal: controller.signal,
			replaceSessions,
			setTotalItems,
			setCurrentOffset
		});
		controller.abort();
		await refetchEnquiryListState({
			fetchPage: async () => ({ sessions: ['current'], total: 1 }),
			replaceSessions,
			setTotalItems,
			setCurrentOffset
		});
		if (kind === 'success') finish({ sessions: ['obsolete'], total: 2 });
		else fail(new Error(kind));
		await previous;
		expect(replaceSessions).toHaveBeenCalledTimes(1);
		expect(replaceSessions).toHaveBeenLastCalledWith(['current']);
		expect(setTotalItems).toHaveBeenCalledTimes(1);
		expect(setCurrentOffset).toHaveBeenCalledTimes(1);
	}
);
