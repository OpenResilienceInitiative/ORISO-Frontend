// @vitest-environment oriso-jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { useTheme } from '@mui/material/styles';
import { AppThemeProvider } from '../../resources/scripts/AppThemeProvider';
import { PersonalDisplayProvider } from '../../features/personal-display/PersonalDisplayProvider';
import { TenantThemingLoader } from './TenantThemingLoader';
import { UserDataContext } from '../../globalState/context/UserDataContext';

vi.mock('../../utils/useTenantTheming', () => ({ default: () => false }));

const read = (file: string) =>
	fs.readFileSync(path.join(process.cwd(), file), 'utf8');

function Probe() {
	const navigate = useNavigate();
	const theme = useTheme();
	return (
		<>
			<p>{theme.palette.mode}</p>
			<button type="button" onClick={() => navigate('/registration')}>
				Register
			</button>
		</>
	);
}

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

/**
 * W2/W8 (Frank, Dev, 30 Nov 2026): the login was dark and the registration
 * light in one session, because only `/login` followed the device's dark
 * mode. Rule (Frank, 1 Dec 2026): what the platform admin sets applies, so
 * every page before sign-in uses the platform's scheme, whatever the device
 * prefers.
 */
describe('scheme of the pages before sign-in', () => {
	it('keeps login and registration in the platform scheme on a dark device', () => {
		vi.stubGlobal('matchMedia', () =>
			Object.assign(new EventTarget(), { matches: true })
		);
		render(
			<MemoryRouter initialEntries={['/login']}>
				<UserDataContext.Provider
					value={
						{ userData: null } as unknown as React.ContextType<
							typeof UserDataContext
						>
					}
				>
					<PersonalDisplayProvider>
						<AppThemeProvider>
							<TenantThemingLoader />
							<Probe />
						</AppThemeProvider>
					</PersonalDisplayProvider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		expect(screen.getByText('light')).toBeTruthy();
		act(() => screen.getByText('Register').click());
		expect(screen.getByText('light')).toBeTruthy();
		expect(document.body.hasAttribute('data-oriso-login-dark')).toBe(false);
	});

	it('mounts no device-scheme override for the login route', () => {
		expect(read('src/components/app/app.tsx')).not.toContain(
			'SystemLoginAppearance'
		);
		expect(read('src/pages/app.html')).not.toContain(
			'color-scheme: light dark'
		);
		expect(read('src/pages/app.html')).not.toContain(
			'data-oriso-system-login'
		);
	});
});
