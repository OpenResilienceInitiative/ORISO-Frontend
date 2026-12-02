// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, it, expect, vi } from 'vite-plus/test';
import {
	cleanup,
	render,
	screen,
	fireEvent,
	waitFor
} from '@testing-library/react';
import { SupervisorReturns } from './SupervisorReturns';
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
afterEach(cleanup);
it.each(['later', 'take_back', 'keep_permanent'])(
	'sends %s only for this case and advances after success',
	async (decision) => {
		const row = { id: 72, sessionId: 14, standInName: 'Patty' };
		const answer = vi.fn().mockResolvedValue(undefined);
		render(
			<SupervisorReturns
				load={async () => [row, { ...row, id: 73, sessionId: 15 }]}
				answer={answer}
			/>
		);
		fireEvent.click(
			await screen.findByText('managePeople.replace.' + decision)
		);
		await waitFor(() => expect(answer).toHaveBeenCalledWith(row, decision));
		expect(await screen.findByText(/#15/)).toBeTruthy();
	}
);

vi.mock('../../api/fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/fetchData')>()),
	fetchData: vi.fn()
}));

it('keeps login available if optional returns cannot load and handles a stale answer locally', async () => {
	const { fetchData, FETCH_ERRORS } = await import('../../api/fetchData');
	const api = vi.mocked(fetchData);
	const localErrors = expect.objectContaining({
		responseHandling: [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED]
	});
	api.mockRejectedValueOnce(new Error('Unavailable'));
	const first = render(<SupervisorReturns />);
	expect(api).toHaveBeenLastCalledWith(localErrors);
	expect(screen.queryByRole('dialog')).toBeNull();
	first.unmount();
	api.mockResolvedValueOnce([
		{ id: 72, sessionId: 14, standInName: 'Patty' }
	]);
	api.mockRejectedValueOnce(new Error('Stale return'));
	render(<SupervisorReturns />);
	fireEvent.click(await screen.findByText('managePeople.replace.take_back'));
	expect(api).toHaveBeenLastCalledWith(localErrors);
	expect(await screen.findByRole('alert')).toBeTruthy();
});
