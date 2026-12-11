// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it } from 'vite-plus/test';
import { HandoverCarousel } from './HandoverCarousel';

afterEach(cleanup);

it('uses the German illustration only for German and updates when the UI language changes', async () => {
	const i18n = createInstance();
	await i18n.init({
		lng: 'de',
		fallbackLng: 'de',
		resources: {
			de: {
				translation: {
					'registration.handover.steps.write.title':
						'Sie schreiben, was los ist'
				}
			}
		}
	});
	const { container } = render(
		<I18nextProvider i18n={i18n}>
			<HandoverCarousel />
		</I18nextProvider>
	);
	const artwork = () =>
		container.querySelector('[data-cy="handover-card-write"] img');

	expect(artwork()?.getAttribute('src')).toContain('step1-schreiben.webp');

	for (const language of ['de@informal', 'de-CH']) {
		await act(async () => {
			await i18n.changeLanguage(language);
		});
		expect(artwork()?.getAttribute('src')).toContain(
			'step1-schreiben.webp'
		);
	}

	for (const language of ['en', 'fr', 'ru', 'tr', 'ti', 'es-MX']) {
		await act(async () => {
			await i18n.changeLanguage(language);
		});
		expect(artwork()?.getAttribute('src')).toContain(
			'step1-writing-neutral.webp'
		);
	}
});
