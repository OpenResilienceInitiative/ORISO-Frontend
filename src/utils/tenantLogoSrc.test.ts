// @vitest-environment oriso-jsdom

import { describe, expect, it } from 'vite-plus/test';
import { tenantLogoSrc } from './tenantLogoSrc';

// A stored `javascript:` logo; assembled so lint does not read it as a script URL.
const UNSAFE_LOGO = ['javascript', 'alert(1)'].join(':');

describe('tenantLogoSrc', () => {
	it('passes an https address', () => {
		expect(
			tenantLogoSrc({ theming: { logo: 'https://cdn.test/logo.svg' } })
		).toBe('https://cdn.test/logo.svg');
	});

	it('passes a decoded base64 data URL', () => {
		const logo = 'data:image/png;base64,iVBORw0KGgo+/=';
		expect(tenantLogoSrc({ theming: { logo } })).toBe(logo);
	});

	it('refuses a script URL and a still-encoded payload', () => {
		expect(
			tenantLogoSrc({ theming: { logo: UNSAFE_LOGO } })
		).toBeUndefined();
		expect(
			tenantLogoSrc({
				theming: { logo: 'data:image/png;base64,iVBO&#43;' }
			})
		).toBeUndefined();
	});

	it('is undefined without a tenant, theming or logo', () => {
		expect(tenantLogoSrc(null)).toBeUndefined();
		expect(tenantLogoSrc({ theming: null })).toBeUndefined();
		expect(tenantLogoSrc({ theming: { logo: '  ' } })).toBeUndefined();
	});
});
