// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vite-plus/test';

const accepted = vi.hoisted(() => ({ value: false }));

vi.mock('react-i18next', () => {
	const t = (key: string) => key;
	return { useTranslation: () => ({ t, i18n: { language: 'de' } }) };
});
vi.mock('../../api/apiAcceptAnonymousEnquiry', () => ({
	apiAcceptAnonymousEnquiry: vi.fn(async () => {
		accepted.value = true;
	})
}));
vi.mock('../../api/apiGetConsultantSessionList', () => ({
	apiGetConsultantSessionList: vi.fn(async () => {
		if (!accepted.value) throw new Error('EMPTY');
		return {
			total: 1,
			sessions: [
				{
					session: {
						id: 91,
						status: 2,
						registrationType: 'ANONYMOUS',
						matrixRoomId: '!r91:oriso.test'
					},
					consultant: { id: 'me' },
					user: { username: 'guest91', displayName: 'Fuchs' }
				}
			]
		};
	})
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomBySessionId: vi.fn(async () => ({
		sessions: [{ session: { id: 91, matrixRoomId: '!r91:oriso.test' } }]
	}))
}));
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ encryptRoom: () => Promise.resolve() })
}));
vi.mock('../../hooks/useWatcher', () => ({
	useWatcher: () => [() => undefined, () => undefined, true]
}));

const { ActiveSessionContext, SessionTypeContext, UserDataContext } =
	await import('../../globalState');
const { RunningLiveChatsBar } = await import(
	'../sessionsList/RunningLiveChatsBar'
);
const { AcceptAssign } = await import('./AcceptAssign');

afterEach(cleanup);

// The strip stays mounted from the enquiry list to the accepted chat (#3039).
it('shows a live chat above the lists as soon as it is accepted', async () => {
	const activeSession = {
		item: {
			id: 91,
			status: 1,
			conversationType: 'LIVE_CHAT',
			registrationType: 'ANONYMOUS'
		},
		isEnquiry: true,
		isSession: true
	};
	render(
		<MemoryRouter
			initialEntries={['/sessions/consultant/sessionPreview/session/91']}
		>
			<UserDataContext.Provider
				value={
					{
						userData: { userId: 'me', userRoles: ['consultant'] }
					} as any
				}
			>
				<RunningLiveChatsBar />
				<Routes>
					<Route
						path="/sessions/consultant/sessionPreview/*"
						element={
							<ActiveSessionContext.Provider
								value={{ activeSession } as any}
							>
								<SessionTypeContext.Provider
									value={{ path: '' } as any}
								>
									<AcceptAssign btnLabel="accept" />
								</SessionTypeContext.Provider>
							</ActiveSessionContext.Provider>
						}
					/>
					<Route path="*" element={<p>accepted chat</p>} />
				</Routes>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(screen.queryByRole('link')).toBeNull();

	fireEvent.click(screen.getByText('accept'));
	await screen.findByText('accepted chat');
	await waitFor(
		() =>
			expect(
				screen
					.getByRole('link', { name: 'Fuchs' })
					.getAttribute('aria-current')
			).toBe('page'),
		{ timeout: 3000 }
	);
});
