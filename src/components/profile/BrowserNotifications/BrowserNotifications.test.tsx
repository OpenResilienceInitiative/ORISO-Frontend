// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { UserDataContext } from '../../../globalState';
import { BrowserNotification } from './index';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../../utils/useIsFirstVisit', () => ({ default: () => false }));
vi.mock('../../Switch', () => ({
	Switch: ({ titleKey, checked }: { titleKey: string; checked: boolean }) => (
		<label>
			{titleKey}
			<input type="checkbox" readOnly checked={checked} />
		</label>
	)
}));

const renderPanel = () =>
	render(
		<UserDataContext.Provider value={{ userData: {} } as any}>
			<BrowserNotification embedded />
		</UserDataContext.Provider>
	);

const browserPermission = { value: 'denied' as NotificationPermission };

describe('BrowserNotification recheck (#2558)', () => {
	beforeEach(() => {
		localStorage.clear();
		localStorage.setItem(
			'BROWSER_NOTIFICATIONS',
			JSON.stringify({ enabled: true, visited: true })
		);
		browserPermission.value = 'denied';
		vi.stubGlobal(
			'Notification',
			class {
				static get permission() {
					return browserPermission.value;
				}
				static requestPermission = vi.fn();
			}
		);
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	it('shows the switch on once the browser allows notifications again', () => {
		renderPanel();
		expect(screen.getByTestId('browser-notifications-denied')).toBeTruthy();

		browserPermission.value = 'granted';
		fireEvent.click(
			screen.getByRole('button', {
				name: 'profile.browserNotifications.denied.recheck'
			})
		);

		expect(screen.queryByTestId('browser-notifications-denied')).toBeNull();
		expect(
			(
				screen.getByRole('checkbox', {
					name: 'profile.browserNotifications.toggle'
				}) as HTMLInputElement
			).checked
		).toBe(true);
	});

	it('keeps the steps while the browser still blocks them', () => {
		renderPanel();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'profile.browserNotifications.denied.recheck'
			})
		);
		expect(screen.getByTestId('browser-notifications-denied')).toBeTruthy();
	});
});
