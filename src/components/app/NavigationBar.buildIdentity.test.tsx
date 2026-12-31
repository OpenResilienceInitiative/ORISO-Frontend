// @vitest-environment oriso-jsdom
import '@testing-library/jest-dom/vitest';
import * as React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { NavigationBar } from './NavigationBar';
import { NavigationStoryProviders } from './navigationStoryHelpers';

// Imported transitively; lottie-web needs a real canvas at module load.
vi.mock('lottie-react', () => ({ default: () => null }));

const responsive = vi.hoisted(() => ({ fromL: true }));
vi.mock('../../hooks/useResponsive', () => ({
	useResponsive: () => ({
		fromS: true,
		fromM: responsive.fromL,
		fromL: responsive.fromL,
		fromXL: false,
		fromXXL: false,
		untilL: !responsive.fromL
	})
}));

vi.mock('../../api/apiSetLiveChatAvailability', () => ({
	apiGetLiveChatAvailability: vi.fn(() => Promise.resolve(false)),
	apiGetNewCounsellingAllowed: vi.fn(() => Promise.resolve(null)),
	apiHeartbeatLiveChatAvailability: vi.fn(() => Promise.resolve(true)),
	apiSetLiveChatAvailability: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiGetTools', () => ({
	userHasBudibaseTools: vi.fn(() => Promise.resolve(false))
}));
vi.mock('./useOpenEnquiryCount', () => ({
	useOpenEnquiryCount: () => null
}));

const COMMIT = 'a6b74669b6fe20a515c277228bdb42d67eb5a9a9';

const routerConfig = {
	navigation: [
		{
			to: '/sessions/consultant/sessionView',
			titleKeys: { large: 'navigation.consultant.sessions.large' }
		}
	]
};

const renderNavigation = async (role: 'consultant' | 'asker') => {
	const view = render(
		<MemoryRouter initialEntries={['/sessions/consultant/sessionView']}>
			<NavigationStoryProviders role={role}>
				<NavigationBar
					routerConfig={routerConfig}
					onLogout={() => {}}
				/>
			</NavigationStoryProviders>
		</MemoryRouter>
	);
	await act(async () => {});
	return view;
};

const stubBuild = (release: string, commit: string) => {
	vi.stubEnv('REACT_APP_PLATFORM_VERSION', release);
	vi.stubEnv('VITE_PLATFORM_VERSION', '');
	vi.stubEnv('REACT_APP_BUILD_COMMIT', commit);
};

// ORISO-Frontend#3023: after login the build stays in view, so every
// screenshot in a bug report names the version it was taken on.
describe('NavigationBar build label', () => {
	afterEach(() => {
		cleanup();
		vi.unstubAllEnvs();
		responsive.fromL = true;
	});

	it.each(['consultant', 'asker'] as const)(
		'ends the %s rail with the sign-in version and commit, below logout',
		async (role) => {
			stubBuild('v2.0.21', COMMIT);
			const { container } = await renderNavigation(role);

			const label = screen.getByTestId('navigation-build-identity');
			expect(label).toHaveTextContent('v2.0.21 - a6b7466');
			expect(label).toHaveAttribute('data-platform-version', 'v2.0.21');
			expect(label).toHaveAttribute('data-build-commit', COMMIT);

			const bottom = container.querySelector(
				'.navigation__itemContainer .navigation__item__bottom'
			) as HTMLElement;
			expect(bottom.lastElementChild).toBe(label);
			// Plain text: not a toolbar stop and not something to click.
			expect(label.closest('a, button, [role="button"]')).toBeNull();
			expect(label).not.toHaveAttribute('tabindex');
		}
	);

	it('says "unknown" for a build without an injected commit', async () => {
		stubBuild('v2.0.21', 'not-a-commit');
		await renderNavigation('consultant');

		expect(
			screen.getByTestId('navigation-build-identity')
		).toHaveTextContent(/^v2\.0\.21 - unknown$/);
	});

	it('shows nothing when the deployment names no version or commit', async () => {
		stubBuild('', '');
		await renderNavigation('consultant');

		expect(screen.queryByTestId('navigation-build-identity')).toBeNull();
	});

	it('keeps the phone bar free and shows the label at the foot of "Mehr"', async () => {
		responsive.fromL = false;
		stubBuild('v2.0.21', COMMIT);
		const { container } = await renderNavigation('consultant');

		const bar = container.querySelector(
			'.navigation__mobileBar'
		) as HTMLElement;
		expect(
			within(bar).queryByTestId('navigation-build-identity')
		).toBeNull();

		await userEvent.click(
			container.querySelector('.navigation__mobileMore') as HTMLElement
		);

		const sheet = await screen.findByRole('dialog');
		expect(
			within(sheet).getByTestId('navigation-build-identity')
		).toHaveTextContent('v2.0.21 - a6b7466');
	});
});
