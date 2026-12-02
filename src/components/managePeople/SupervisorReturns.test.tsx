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
