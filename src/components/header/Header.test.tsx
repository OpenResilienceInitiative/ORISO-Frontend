// @vitest-environment oriso-jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { Provider as JotaiProvider, createStore } from 'jotai';
import { TenantContext } from '../../globalState/provider/TenantProvider';
import { TenantDataInterface } from '../../globalState/interfaces';
import { agencyLogoAtom } from '../../store/agencyLogoAtom';
import { Header } from './Header';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options?.name ? `${key}:${options.name}` : key
	})
}));

vi.mock('../uiVersionToggle/UIVersionToggle', () => ({
	UIVersionToggle: () => null
}));

// A stored `javascript:` logo; assembled so lint does not read it as a script URL.
const UNSAFE_LOGO = ['javascript', 'alert(1)'].join(':');

const TENANT_LOGO = 'https://cdn.test.local/traeger.svg';
const AGENCY_LOGO = 'https://cdn.test.local/agency.svg';

const tenant = (
	overrides: Partial<TenantDataInterface> = {},
	logo = TENANT_LOGO
): TenantDataInterface =>
	({
		id: 7,
		name: 'Caritas Musterstadt',
		theming: {
			logo,
			associationLogo: null,
			favicon: '',
			primaryColor: '',
			secondaryColor: ''
		},
		content: { claim: 'Tenant claim' },
		...overrides
	}) as TenantDataInterface;

const renderHeader = (value: TenantDataInterface | null, agencyLogo = '') => {
	const store = createStore();
	store.set(agencyLogoAtom, agencyLogo);
	return render(
		<JotaiProvider store={store}>
			<TenantContext.Provider
				value={{ tenant: value, setTenant: vi.fn() }}
			>
				<Header />
			</TenantContext.Provider>
		</JotaiProvider>
	);
};

/**
 * ORISO-Frontend#2926, decision A option 2 (product owner, 11 Dec 2026):
 * agency logo, else the Träger logo, else the claim; the title is the
 * Träger name.
 */
describe('Header branding', () => {
	afterEach(cleanup);

	it('shows the agency logo when one is set, even with a Träger logo', () => {
		renderHeader(tenant(), AGENCY_LOGO);

		const logo = screen.getByRole('img');
		expect(logo.getAttribute('src')).toBe(AGENCY_LOGO);
		expect(screen.queryByText('Tenant claim')).toBeNull();
	});

	it('shows the Träger logo when there is no agency logo', () => {
		renderHeader(tenant());

		const logo = screen.getByRole('img');
		expect(logo.getAttribute('src')).toBe(TENANT_LOGO);
		expect(logo.getAttribute('alt')).toBe(
			'app.tenantLogoAlt:Caritas Musterstadt'
		);
		expect(screen.queryByText('Tenant claim')).toBeNull();
	});

	it('accepts a base64 data URL as the Träger logo', () => {
		const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
		renderHeader(tenant({}, dataUrl));

		expect(screen.getByRole('img').getAttribute('src')).toBe(dataUrl);
	});

	it('refuses an unsafe Träger logo and falls back to the claim', () => {
		renderHeader(tenant({}, UNSAFE_LOGO));

		expect(screen.queryByRole('img')).toBeNull();
		expect(screen.getByText('Tenant claim')).toBeTruthy();
	});

	it('shows the claim when there is neither an agency nor a Träger logo', () => {
		renderHeader(tenant({}, ''));

		expect(screen.queryByRole('img')).toBeNull();
		expect(screen.getByText('Tenant claim')).toBeTruthy();
	});

	it('falls back to the claim when the Träger logo fails to load', () => {
		renderHeader(tenant());

		fireEvent.error(screen.getByRole('img'));

		expect(screen.queryByRole('img')).toBeNull();
		expect(screen.getByText('Tenant claim')).toBeTruthy();
	});

	it('labels the logo plainly when the Träger has no name', () => {
		renderHeader(tenant({ name: '' }));

		expect(screen.getByRole('img', { name: 'app.logo' })).toBeTruthy();
	});

	it('titles the header with the Träger name', () => {
		renderHeader(tenant());

		expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
			'Caritas Musterstadt'
		);
	});

	it('falls back to the app title without a Träger name', () => {
		renderHeader(null);

		expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
			'app.title'
		);
		expect(screen.getByText('app.claim')).toBeTruthy();
	});
});
