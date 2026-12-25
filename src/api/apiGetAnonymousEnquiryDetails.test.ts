// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const fetchData = vi.hoisted(() => vi.fn(() => Promise.resolve({})));
vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData
}));

const { apiGetAnonymousEnquiryDetails } = await import(
	'./apiGetAnonymousEnquiryDetails'
);

afterEach(() => fetchData.mockClear());

/* Staging demo, Dec 2026: the waiting page says how long the guest has not
   used it, so the server counts inactivity from the last activity. */
describe('the waiting page’s enquiry poll', () => {
	it('sends how long the guest has been idle', () => {
		void apiGetAnonymousEnquiryDetails(7, undefined, 200);
		expect(fetchData.mock.calls[0][0].url).toMatch(
			/\/anonymous\/7\?idleSeconds=200$/
		);
	});

	it('sends nothing more when the idle time is not known', () => {
		void apiGetAnonymousEnquiryDetails(7);
		expect(fetchData.mock.calls[0][0].url).toMatch(/\/anonymous\/7$/);
	});
});
