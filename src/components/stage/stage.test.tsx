// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { TenantContext } from '../../globalState/provider/TenantProvider';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { TenantDataInterface } from '../../globalState/interfaces';
import { Stage, StageProps } from './stage';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key }),
	Trans: () => null
}));

// lottie-web touches a real canvas at import time, which jsdom does not have.
vi.mock('lottie-react', () => ({ default: () => null }));

// A stored `javascript:` logo; assembled so lint does not read it as a script URL.
const UNSAFE_LOGO = ['javascript', 'alert(1)'].join(':');

const tenantWith = (
	theming: Partial<TenantDataInterface['theming']>
): TenantDataInterface =>
	({
		id: 1,
		name: 'Test tenant',
		theming: {
			logo: '',
			associationLogo: null,
			favicon: '',
			primaryColor: '',
			secondaryColor: '',
			...theming
		},
		content: {}
	}) as TenantDataInterface;

const stageView = (
	tenant: TenantDataInterface | undefined,
	props: StageProps = {}
) => (
	<TenantContext.Provider value={{ tenant, setTenant: vi.fn() }}>
		<LegalLinksContext.Provider value={[]}>
			<Stage {...props} />
		</LegalLinksContext.Provider>
	</TenantContext.Provider>
);

const renderStage = (tenant: TenantDataInterface | undefined) =>
	render(stageView(tenant));

/**
 * The centre of the panel belongs to the lamp-map composition. The Träger
 * mark is back on the stage (ORISO-Frontend#2926, decision A, product owner,
 * 11 Dec 2026 — overriding the 2026-08-19 removal), but it sits in the
 * headline block above the title, never in the centre over the composition.
 * The carrier marks at the panel's foot are a separate element and stay.
 */
describe('Stage centre branding', () => {
	afterEach(cleanup);

	it('shows the Träger logo in the headline block, above the title', () => {
		const { container } = renderStage(
			tenantWith({
				associationLogo: 'https://cdn.test.local/assoc.svg',
				logo: 'https://cdn.test.local/tenant.svg'
			})
		);

		const logo = screen.getByRole('img', {
			name: 'app.tenantLogoAlt'
		});
		expect(logo.getAttribute('src')).toBe(
			'https://cdn.test.local/tenant.svg'
		);
		expect(logo.classList.contains('stage__tenantLogo')).toBe(true);
		const headline = container.querySelector('.stage__headline');
		expect(headline?.contains(logo)).toBe(true);
		expect(headline?.firstElementChild).toBe(logo);
		// Only the Träger logo; the association mark stays off the stage.
		expect(container.querySelectorAll('img')).toHaveLength(1);
	});

	// Without a Träger name the alt text must not name the app as the logo's owner.
	it('labels the logo plainly when the Träger has no name', () => {
		renderStage({
			...tenantWith({ logo: 'https://cdn.test.local/tenant.svg' }),
			name: ''
		});

		expect(screen.getByRole('img', { name: 'app.logo' })).toBeTruthy();
	});

	// A dead logo URL must not leave an empty plate on the stage.
	it('drops a Träger logo that fails to load', () => {
		const { container } = renderStage(
			tenantWith({ logo: 'https://cdn.test.local/gone.svg' })
		);

		fireEvent.error(container.querySelector('.stage__tenantLogo')!);

		expect(container.querySelector('.stage__tenantLogo')).toBeNull();
	});

	it('renders no Träger logo when the tenant has none', () => {
		const { container } = renderStage(tenantWith({ logo: '' }));

		expect(container.querySelector('.stage__tenantLogo')).toBeNull();
		expect(container.querySelector('img')).toBeNull();
	});

	it('renders no Träger logo without a tenant', () => {
		const { container } = renderStage(undefined);

		expect(container.querySelector('.stage__tenantLogo')).toBeNull();
	});

	it('refuses an unsafe Träger logo', () => {
		const { container } = renderStage(tenantWith({ logo: UNSAFE_LOGO }));

		expect(container.querySelector('img')).toBeNull();
	});

	it('keeps the carrier marks at the foot of the panel', () => {
		const { container } = renderStage(tenantWith({}));

		expect(
			container.querySelector('[data-cy="stage-carrier-logos"]')
		).toBeTruthy();
	});

	it('keeps the loading decoration until the stage is ready, then removes it', () => {
		vi.useFakeTimers();
		const canvas = vi
			.spyOn(HTMLCanvasElement.prototype, 'getContext')
			.mockReturnValue(null);
		try {
			const { rerender } = render(
				stageView(undefined, { hasAnimation: true, isReady: false })
			);
			expect(screen.getByText('app.wait')).toBeTruthy();
			act(() => vi.advanceTimersByTime(10000));
			expect(screen.getByText('app.wait')).toBeTruthy();
			rerender(
				stageView(undefined, { hasAnimation: true, isReady: true })
			);
			expect(screen.queryByText('app.wait')).toBeNull();
		} finally {
			canvas.mockRestore();
			vi.useRealTimers();
		}
	});
});
