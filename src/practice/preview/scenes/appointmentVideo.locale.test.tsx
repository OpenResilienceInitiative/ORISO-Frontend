// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { PerspectivePreview } from '../PerspectivePreview';

// The app's informal German is `de@informal`, which Intl rejects.
vi.mock('react-i18next', async (importOriginal) => {
	const actual = await importOriginal<typeof import('react-i18next')>();
	return {
		...actual,
		useTranslation: () => ({
			t: (key: string) => key,
			i18n: { language: 'de@informal', resolvedLanguage: undefined }
		})
	};
});

const NAMES = { counsellor: 'Kim', asker: 'Sam', supervisor: 'Robin' };

describe('appointment preview in informal German', () => {
	afterEach(() => cleanup());

	it('formats the booked appointment and the call card without throwing', () => {
		render(
			<PerspectivePreview
				scene={['asker-appointment-video', 'asker-appointment-join']}
				names={NAMES}
				autoplay={false}
			/>
		);
		fireEvent.click(
			document.querySelector(
				'.practicePreview__chatRow--button'
			) as HTMLElement
		);
		fireEvent.click(
			screen.getByTestId('practice-preview-scene-asker-appointment-join')
		);
		expect(screen.getByTestId('practice-phone')).toBeTruthy();
	});
});
