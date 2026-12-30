// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { CentreLegalBlockPopUp } from './CentreLegalBlockPopUp';

const t = vi.hoisted(() => (key: string) => key);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));

afterEach(() => {
	cleanup();
	appSnackbarStack.clear();
});

describe('CentreLegalBlockPopUp (#3068)', () => {
	it('says that the centre is blocked until it is closed', () => {
		render(<CentreLegalBlockPopUp blocked />);
		expect(screen.getByRole('alert').textContent).toContain(
			'counselling.legalTexts.blocked.title'
		);

		fireEvent.click(screen.getByRole('button', { name: 'app.close' }));
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('shows nothing for a released centre', () => {
		render(<CentreLegalBlockPopUp blocked={false} />);
		expect(appSnackbarStack.getSnapshot()).toHaveLength(0);
	});

	it('does not follow the person out of the registration', () => {
		render(<CentreLegalBlockPopUp blocked />).unmount();
		expect(appSnackbarStack.getSnapshot()).toHaveLength(0);
	});
});
