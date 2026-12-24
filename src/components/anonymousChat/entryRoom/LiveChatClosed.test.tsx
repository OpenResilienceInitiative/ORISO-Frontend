// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import de from '../../../resources/i18n/de/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';
import { LiveChatClosed } from './LiveChatClosed';

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

/* On a phone the footer's round variant shows only a close icon. "Ich warte"
   keeps the page open, so an X would say the opposite of what it does. */
it('shows "Ich warte" as words on a phone, not as a close icon', () => {
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches: query.includes('max-width'),
		media: query,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		addListener: () => undefined,
		removeListener: () => undefined,
		onchange: null,
		dispatchEvent: () => false
	}));
	render(
		<LiveChatClosed
			onMailCounselling={() => undefined}
			onLater={() => undefined}
		/>
	);

	const wait = screen.getByRole('button', { name: 'Ich warte' });
	expect(wait.textContent).toContain('Ich warte');
	expect(wait.querySelector('[data-testid="CloseRoundedIcon"]')).toBeNull();
});

it.each([
	['de', de, 'Mo Di Mi Do Fr Sa So'],
	['en', en, 'Mon Tue Wed Thu Fri Sat Sun'],
	['fr', fr, 'lun mar mer jeu ven sam dim'],
	['ru', ru, 'пн вт ср чт пт сб вс'],
	['ti', ti, 'ሰኑ ሰሉ ረቡ ሓሙ ዓር ቀዳ ሰን'],
	['tr', tr, 'Pzt Sal Çar Per Cum Cmt Paz']
])(
	'names the weekdays in the language of the page (%s)',
	(lng, common, week) => {
		const i18n = createInstance();
		void i18n.init({
			lng,
			initImmediate: false,
			resources: { [lng]: { translation: common } }
		});
		render(
			<I18nextProvider i18n={i18n}>
				<LiveChatClosed
					onMailCounselling={() => undefined}
					onLater={() => undefined}
				/>
			</I18nextProvider>
		);

		expect(
			screen
				.getAllByRole('listitem')
				.map((day) => day.firstElementChild?.textContent)
				.join(' ')
		).toBe(week);
	}
);
