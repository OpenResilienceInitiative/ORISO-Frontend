// @vitest-environment oriso-jsdom
import * as React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { LocaleContext } from '../globalState';
import useUrlParamsLoader from './useUrlParamsLoader';

// `../globalState` is a barrel that drags in the lottie player (see
// useTenantTheming.test.tsx); nothing here renders it.
vi.mock('lottie-react', () => ({ default: () => null }));

const mocks = vi.hoisted(() => ({
	apiGetAgencyById: vi.fn(),
	apiGetConsultingType: vi.fn()
}));

vi.mock('../api', () => ({
	apiGetAgencyById: mocks.apiGetAgencyById,
	apiGetConsultingType: mocks.apiGetConsultingType
}));

vi.mock('../hooks/useAppConfig', () => ({
	useAppConfig: () => ({ urls: {}, registration: {} })
}));

const AGENCY = { id: 2, consultingType: 1, topicIds: [17] };

const loadAt = (search: string) => {
	window.history.replaceState(
		null,
		'',
		`/registration/account-data${search}`
	);
	return renderHook(() => useUrlParamsLoader(), {
		wrapper: ({ children }: { children: React.ReactNode }) => (
			<LocaleContext.Provider value={{ setLocale: vi.fn() } as any}>
				<MemoryRouter>{children}</MemoryRouter>
			</LocaleContext.Provider>
		)
	});
};

beforeEach(() => {
	mocks.apiGetAgencyById.mockReset().mockResolvedValue(AGENCY);
	mocks.apiGetConsultingType.mockReset().mockResolvedValue({ id: 1 });
});

/*
 * The agency a link names is what opens the self-help circle's entry screen.
 * With stray characters behind the number (`aid=2de`, a link pasted into a
 * sentence) no agency was loaded, so the person got the four steps and then
 * the server-error page (Dev, 4 Dec 2026).
 */
describe('agency from the link', () => {
	it.each(['2', '2de', '2.', '2)'])(
		'loads agency 2 for "aid=%s"',
		async (aid) => {
			const { result } = loadAt(`?gcid=19.Zx9_made-up&aid=${aid}`);

			await waitFor(() => expect(result.current.loaded).toBe(true));
			expect(mocks.apiGetAgencyById).toHaveBeenCalledWith(2, true);
			expect(result.current.agency).toEqual(AGENCY);
		}
	);

	it('asks for no agency when the link names none by number', async () => {
		const { result } = loadAt('?gcid=19.Zx9_made-up&aid=abc');

		await waitFor(() => expect(result.current.loaded).toBe(true));
		expect(mocks.apiGetAgencyById).not.toHaveBeenCalled();
		expect(result.current.agency).toBeNull();
	});
});
