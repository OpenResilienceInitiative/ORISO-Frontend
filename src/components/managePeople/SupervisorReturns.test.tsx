// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, it, expect, vi } from 'vite-plus/test';
import {
	act,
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
	api.mockRejectedValueOnce(new Error('Transient failure'));
	render(<SupervisorReturns />);
	fireEvent.click(await screen.findByText('managePeople.replace.take_back'));
	expect(api).toHaveBeenLastCalledWith(
		expect.objectContaining({
			responseHandling: [
				FETCH_ERRORS.NO_MATCH,
				FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
			]
		})
	);
	expect(await screen.findByRole('alert')).toBeTruthy();
});

it.each([{ tenantId: 2 }, { iss: 'other-issuer' }, { sid: 'new-login' }])(
	'discards the previous case when the login scope changes: %j',
	async (change) => {
		const { AUTH_SESSION_CHANGE_EVENT } = await import(
			'../sessionCookie/accessSessionCookie'
		);
		const login = (extra = {}) => {
			const claims = {
				iss: 'issuer',
				sub: 'user',
				tenantId: 1,
				sid: 'login',
				...extra
			};
			document.cookie =
				'keycloak=x.' + btoa(JSON.stringify(claims)) + '.x;path=/';
			window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
		};
		const load = vi
			.fn()
			.mockResolvedValueOnce([
				{ id: 1, sessionId: 41, standInName: 'First' }
			])
			.mockResolvedValueOnce([
				{ id: 2, sessionId: 52, standInName: 'Second' }
			]);
		try {
			login();
			render(
				<SupervisorReturns userId="user" load={load} answer={vi.fn()} />
			);
			expect(await screen.findByText(/#41/)).toBeTruthy();
			act(() => login(change));
			expect(screen.queryByText(/#41/)).toBeNull();
			expect(await screen.findByText(/#52/)).toBeTruthy();
			fireEvent.click(screen.getByText('managePeople.replace.later'));
			await waitFor(() =>
				expect(screen.queryByRole('dialog')).toBeNull()
			);
			act(() => login({ ...change, exp: 999 }));
			expect(load).toHaveBeenCalledTimes(2);
			load.mockResolvedValueOnce([
				{ id: 2, sessionId: 52, standInName: 'Second' }
			]);
			act(() => login({ ...change, sid: 'later-login' }));
			expect(await screen.findByText(/#52/)).toBeTruthy();
		} finally {
			document.cookie = 'keycloak=;max-age=0;path=/';
			sessionStorage.clear();
		}
	}
);

it('reloads remaining offers when a different client has already resolved this return', async () => {
	const { fetchData, FETCH_ERRORS } = await import('../../api/fetchData');
	const api = vi.mocked(fetchData);
	api.mockResolvedValueOnce([{ id: 1, sessionId: 41, standInName: 'First' }])
		.mockRejectedValueOnce(new Error(FETCH_ERRORS.NO_MATCH))
		.mockResolvedValueOnce([
			{ id: 2, sessionId: 52, standInName: 'Second' }
		]);
	render(<SupervisorReturns />);
	fireEvent.click(await screen.findByText('managePeople.replace.take_back'));
	expect(await screen.findByText(/#52/)).toBeTruthy();
	expect(screen.queryByText(/#41/)).toBeNull();
	expect(api).toHaveBeenCalledWith(
		expect.objectContaining({
			method: 'PUT',
			responseHandling: expect.arrayContaining([FETCH_ERRORS.NO_MATCH])
		})
	);
});

it.each([
	[{ standInName: 'Patty' }, '#14 · managePeople.replace.standIn · Patty'],
	[{ standInName: ' Patty ' }, '#14 · managePeople.replace.standIn · Patty'],
	[{ standInName: null }, '#14 · managePeople.replace.standIn'],
	[{ standInName: '  ' }, '#14 · managePeople.replace.standIn'],
	[{}, '#14 · managePeople.replace.standIn']
] as const)('shows the return label for %j', async (name, label) => {
	render(
		<SupervisorReturns
			load={async () => [{ id: 72, sessionId: 14, ...name }]}
			answer={vi.fn()}
		/>
	);
	expect((await screen.findByText(/#14/)).textContent).toBe(label);
});
