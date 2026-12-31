// @vitest-environment oriso-jsdom

import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { PlatformLegalLinks } from './PlatformLegalLinks';

vi.mock('../../api/apiGetPlatformLegalNote', () => ({
	apiGetPlatformLegalNote: () => Promise.resolve({})
}));

vi.mock('../../globalState/provider/TenantProvider', () => ({
	useTenant: () => ({
		content: {
			privacy: '<p>Published privacy text</p>',
			impressum: '<p>Published imprint text</p>'
		}
	})
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	}),
	Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>
}));

const getUrl = vi.fn((path: string) => `https://example.test/${path}`);

const renderLinks = () =>
	render(
		<LegalLinksContext.Provider
			value={[
				{
					label: 'login.legal.infoText.dataprotection',
					getUrl: () => getUrl('datenschutz')
				},
				{
					label: 'login.legal.infoText.impressum',
					getUrl: () => getUrl('impressum')
				}
			]}
		>
			<PlatformLegalLinks />
		</LegalLinksContext.Provider>
	);

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('PlatformLegalLinks (#3117)', () => {
	it('offers privacy policy and imprint as buttons, not as links that leave the page', () => {
		renderLinks();

		expect(screen.getAllByRole('button')).toHaveLength(2);
		expect(screen.queryByRole('link')).toBeNull();
	});

	it.each([
		['login.legal.infoText.dataprotection', 'Published privacy text'],
		['login.legal.infoText.impressum', 'Published imprint text']
	])('opens %s in a dialog with the published text', async (label, text) => {
		const open = vi.spyOn(window, 'open').mockImplementation(() => null);
		renderLinks();

		fireEvent.click(screen.getByRole('button', { name: label }));

		expect(await screen.findByRole('dialog')).toHaveProperty(
			'isConnected',
			true
		);
		expect(await screen.findByText(text)).toBeTruthy();
		expect(open).not.toHaveBeenCalled();
	});
});
