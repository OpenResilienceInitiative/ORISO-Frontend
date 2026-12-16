// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import { UserDataInterface } from '../../globalState/interfaces/UserDataInterface';
import { ErstantwortMessage } from './ErstantwortMessage';
import { SYSTEM_NOTIFICATION_PREFIX } from '../message/messageConstants';
import { TenantContext } from '../../globalState/provider/TenantProvider';
import { accountPolicyTenant } from '../../test/fixtures/askerAccountPolicyFixtures';
import type { TenantDataSettingsInterface } from '../../globalState/interfaces/TenantDataInterface';
import { notificationSettingsStore } from '../../utils/notificationSettings/store';

vi.hoisted(() => {
	HTMLCanvasElement.prototype.getContext = (() => ({
		fillStyle: '',
		fillRect() {}
	})) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, fallback?: unknown) =>
			typeof fallback === 'string' ? fallback : key
	})
}));
vi.mock('../../hooks/useOpenTwoFactorSettings', () => ({
	TWO_FACTOR_SETTINGS_PATH: '/security',
	useOpenTwoFactorSettings: () => () => {}
}));
vi.mock('lottie-web', () => ({
	default: {
		loadAnimation: () => ({
			destroy() {},
			addEventListener() {},
			play() {},
			stop() {}
		})
	}
}));

function setup(
	emailActive = false,
	conversationType: string = 'AGENCY_COUNSELLING',
	isAskerEmailEnabled?: boolean,
	rawMessage?: string,
	messageId?: string,
	settings: Partial<TenantDataSettingsInterface> = {},
	capability?: boolean,
	passSkipAnimation: boolean | 'animate' = true
) {
	const userData = {
		email: 'asker@example.org',
		isAskerEmailCollectionAllowed: capability,
		emailNotifications: {
			emailNotificationsEnabled: emailActive,
			settings: { newChatMessageNotificationEnabled: emailActive }
		}
	} as UserDataInterface;
	return render(
		<MemoryRouter>
			<UserDataContext.Provider
				value={{
					userData,
					reloadUserData: async () => userData,
					setUserData: vi.fn()
				}}
			>
				<TenantContext.Provider
					value={{
						tenant: accountPolicyTenant(settings),
						setTenant: vi.fn(),
						updateTenantSettings: vi.fn()
					}}
				>
					<ModalProvider>
						<ErstantwortMessage
							trigger="AFTER_ENQUIRY_DISPATCHED"
							rawMessage={rawMessage}
							messageId={messageId}
							conversationType={conversationType}
							isAskerEmailEnabled={isAskerEmailEnabled}
							{...(passSkipAnimation === 'animate'
								? { skipAnimation: false }
								: passSkipAnimation
									? { skipAnimation: true }
									: {})}
						/>
					</ModalProvider>
				</TenantContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
}
beforeEach(() => {
	localStorage.clear();
	notificationSettingsStore.resetForTests();
	vi.stubGlobal('Notification', {
		permission: 'default',
		requestPermission: vi.fn()
	});
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});
it('does not automatically invite an already email-reachable asker to configure notifications again', () => {
	setup(true);
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
});
it('does not automatically invite an already browser-reachable asker to configure notifications again', () => {
	vi.stubGlobal('Notification', {
		permission: 'granted',
		requestPermission: vi.fn()
	});
	localStorage.setItem(
		'BROWSER_NOTIFICATIONS',
		JSON.stringify({ enabled: true })
	);
	setup();
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
});
it('offers actual setup when no notification channel is active', () => {
	setup();
	expect(
		screen.getByRole('button', { name: /notificationChoice.email / })
	).toBeTruthy();
});

it('does not mistake a saved address with notifications switched off for an active channel', () => {
	setup(false);
	expect(
		screen.getByRole('button', { name: /notificationChoice.email / })
	).toBeTruthy();
});
it('does not count a silenced browser as reachable', () => {
	vi.stubGlobal('Notification', {
		permission: 'granted',
		requestPermission: vi.fn()
	});
	localStorage.setItem(
		'BROWSER_NOTIFICATIONS',
		JSON.stringify({ enabled: true })
	);
	notificationSettingsStore.setDeviceSilenced(true);
	setup();
	expect(
		screen.getByRole('button', { name: /notificationChoice.email / })
	).toBeTruthy();
});
it('does not invite live-chat participants to collect an email address', () => {
	setup(false, 'LIVE_CHAT');
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
});
it('respects the current tenant email-off policy without inventing per-type settings', () => {
	setup(false, 'AGENCY_COUNSELLING', false);
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
	expect(
		screen.getByRole('button', { name: /notificationChoice.browser / })
	).toBeTruthy();
});

it('keeps frozen FAQ and invitation words when the saved channel suppresses its live setup controls', () => {
	const rawMessage =
		SYSTEM_NOTIFICATION_PREFIX +
		JSON.stringify({
			type: 'FIRST_RESPONSE',
			version: 1,
			bausteine: [
				{
					id: 'whoReadsAlong',
					headline: 'Who reads this?',
					body: 'Only the responsible counselling team.'
				},
				{
					id: 'emailNotification',
					body: 'You can add an email address.',
					action: { kind: 'ADD_EMAIL', label: 'Add email' }
				}
			]
		});
	setup(true, 'AGENCY_COUNSELLING', true, rawMessage);
	expect(
		screen.getByText('Who reads this?').closest('summary')
	).not.toBeNull();
	expect(screen.getByText('You can add an email address.')).toBeTruthy();
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
	expect(screen.queryByRole('button', { name: 'Add email' })).toBeNull();
});

it('keeps the setup collapsed after a reload once the person closed it with the X (ORISO-Frontend#1700)', () => {
	const first = setup(
		false,
		undefined,
		undefined,
		undefined,
		'$first-answer'
	);
	fireEvent.click(
		screen.getByRole('button', {
			name: 'erstantwort.notificationSummary.dismiss'
		})
	);
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
	first.unmount();

	// The same message, rendered again after a reload.
	setup(false, undefined, undefined, undefined, '$first-answer');
	expect(
		screen.getByRole('button', {
			name: 'erstantwort.notificationSummary.changeLabel'
		})
	).toBeTruthy();
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
});
it('shows the setup in full again after "ändern", also after a reload', () => {
	const first = setup(
		false,
		undefined,
		undefined,
		undefined,
		'$first-answer'
	);
	fireEvent.click(
		screen.getByRole('button', {
			name: 'erstantwort.notificationSummary.dismiss'
		})
	);
	fireEvent.click(
		screen.getByRole('button', {
			name: 'erstantwort.notificationSummary.changeLabel'
		})
	);
	first.unmount();

	setup(false, undefined, undefined, undefined, '$first-answer');
	expect(
		screen.getByRole('button', { name: /notificationChoice.email / })
	).toBeTruthy();
});

const firstResponse = (...ids: string[]) =>
	SYSTEM_NOTIFICATION_PREFIX +
	JSON.stringify({
		type: 'FIRST_RESPONSE',
		version: 1,
		bausteine: ids.map((id) =>
			id === 'emailNotification'
				? {
						id,
						body: 'You can add an email address.',
						action: { kind: 'ADD_EMAIL', label: 'Add email' }
					}
				: { id, headline: `Headline ${id}`, body: `Body ${id}` }
		)
	});

it('draws a persisted first answer as one block on first render and after a remount', () => {
	// Frank, 2026-10-14: the staged reveal (typing dots, 1.4 s per bubble) is far
	// too slow. No animation prop: every bubble is on screen at once.
	vi.useFakeTimers();
	try {
		const raw = firstResponse('whoReadsAlong', 'emailNotification');
		const first = setup(
			false,
			undefined,
			undefined,
			raw,
			'$first-answer',
			{},
			undefined,
			false
		);
		expect(screen.getByText('Body whoReadsAlong')).toBeTruthy();
		expect(screen.getByText('You can add an email address.')).toBeTruthy();
		expect(
			first.container.querySelector('.erstantwort__bubble--typing')
		).toBeNull();
		first.unmount();

		// The same persisted message, rendered again after a reload.
		const second = setup(
			false,
			undefined,
			undefined,
			raw,
			'$first-answer',
			{},
			undefined,
			false
		);
		expect(screen.getByText('Body whoReadsAlong')).toBeTruthy();
		expect(
			second.container.querySelector('.erstantwort__bubble--typing')
		).toBeNull();
	} finally {
		vi.useRealTimers();
	}
});

it('plays the entrance of a just-arrived answer once: reopening the chat within the minute shows it as one block (#2838 review)', () => {
	vi.useFakeTimers();
	try {
		const raw = firstResponse('whoReadsAlong', 'emailNotification');
		const first = setup(
			false,
			undefined,
			undefined,
			raw,
			'$entrance-once',
			{},
			undefined,
			'animate'
		);
		expect(
			first.container.querySelector('.erstantwort__bubble--typing')
		).not.toBeNull();
		first.unmount();

		// The person leaves and comes back while the answer is still "new".
		const second = setup(
			false,
			undefined,
			undefined,
			raw,
			'$entrance-once',
			{},
			undefined,
			'animate'
		);
		expect(screen.getByText('Body whoReadsAlong')).toBeTruthy();
		expect(
			second.container.querySelector('.erstantwort__bubble--typing')
		).toBeNull();
	} finally {
		vi.useRealTimers();
	}
});

it('keeps the one-line summary and "change" on the persisted invitation once a channel is reachable (ORISO-Frontend#1767 review)', () => {
	setup(
		true,
		'AGENCY_COUNSELLING',
		true,
		firstResponse('whoReadsAlong', 'emailNotification'),
		'$first-answer'
	);
	expect(screen.getByText('You can add an email address.')).toBeTruthy();
	expect(
		screen.getByRole('button', {
			name: 'erstantwort.notificationSummary.changeLabel'
		})
	).toBeTruthy();
	// Still no automatic invitation: the choices stay hidden behind "change".
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
	fireEvent.click(
		screen.getByRole('button', {
			name: 'erstantwort.notificationSummary.changeLabel'
		})
	);
	expect(
		screen.getByRole('button', { name: /notificationChoice.email / })
	).toBeTruthy();
});

it('keeps the one-line summary and "change" on a persisted channel choice once a channel is reachable (ORISO-Frontend#1767 review)', () => {
	setup(
		true,
		'AGENCY_COUNSELLING',
		true,
		firstResponse('whoReadsAlong', 'notificationChoice'),
		'$first-answer'
	);
	expect(screen.getByText('Body notificationChoice')).toBeTruthy();
	expect(
		screen.getByRole('button', {
			name: 'erstantwort.notificationSummary.changeLabel'
		})
	).toBeTruthy();
});

it('shows no summary on a persisted message when the tenant offers no channel at all', () => {
	setup(
		false,
		'AGENCY_COUNSELLING',
		false,
		firstResponse('whoReadsAlong', 'notificationChoice'),
		'$first-answer'
	);
	expect(
		screen.queryByRole('button', {
			name: 'erstantwort.notificationSummary.changeLabel'
		})
	).toBeNull();
});

it('silences collection in a denied conversation even when delivery remains enabled', () => {
	setup(false, 'AGENCY_COUNSELLING', true, undefined, undefined, {
		featureAskerEmailCollectionAgencyCounsellingEnabled: false
	});
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
	expect(
		screen.getByRole('button', { name: /notificationChoice.browser / })
	).toBeTruthy();
});
it('does not infer an email collection context for an unknown modality', () => {
	setup(false, 'UNKNOWN', true);
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
});

it('does not offer a dead email action after the server denies collection', () => {
	setup(false, 'AGENCY_COUNSELLING', true, undefined, undefined, {}, false);
	expect(
		screen.queryByRole('button', { name: /notificationChoice.email / })
	).toBeNull();
});

/* ADR-036 decision 42 (ORISO-Admin#1660): the first reply built from the
   journey arrives as version 2 and is drawn by the module renderer. */
const journeyFirstReply = (sections: unknown[]) =>
	SYSTEM_NOTIFICATION_PREFIX +
	JSON.stringify({
		type: 'FIRST_RESPONSE',
		version: 2,
		conversationType: 'AGENCY_COUNSELLING',
		sections
	});

it('draws a first reply from the journey: an editor panel and the emergency numbers', () => {
	setup(
		false,
		'AGENCY_COUNSELLING',
		undefined,
		journeyFirstReply([
			{
				id: 'u25:info:aspect',
				kind: 'panel',
				title: 'Neu bei U25',
				display: 'open',
				body: 'Wir antworten Dir bald.'
			},
			{
				id: 'platform:emergencyNumbers',
				kind: 'panel',
				title: 'Wenn es nicht warten kann',
				display: 'collapsed',
				body: 'Telefonseelsorge 0800 111 0 111',
				safety: true
			}
		]),
		'event-v2'
	);
	expect(screen.getByTestId('erstantwort-module-sequence')).toBeTruthy();
	expect(screen.getByText('Neu bei U25')).toBeTruthy();
	expect(screen.getByText('Wir antworten Dir bald.')).toBeTruthy();
	expect(screen.getByText('Wenn es nicht warten kann')).toBeTruthy();
});

it('places the notification setup where the journey puts the e-mail module', () => {
	setup(
		false,
		'AGENCY_COUNSELLING',
		undefined,
		journeyFirstReply([
			{ id: 'greeting', kind: 'message', body: 'Hallo!' },
			{ id: 'email', kind: 'fixed', module: 'email' }
		]),
		'event-v2-email'
	);
	expect(screen.getByText('Hallo!')).toBeTruthy();
	expect(
		screen.getByRole('button', { name: /notificationChoice.email / })
	).toBeTruthy();
});

it('leaves out a journey question block until its answers can be saved', () => {
	setup(
		false,
		'AGENCY_COUNSELLING',
		undefined,
		journeyFirstReply([
			{ id: 'greeting', kind: 'message', body: 'Hallo!' },
			{
				id: 'intake',
				kind: 'questions',
				title: 'Ein paar Fragen',
				questions: [
					{ id: 'age', type: 'text', label: 'Wie alt bist Du?' }
				]
			}
		]),
		'event-v2-questions'
	);
	expect(screen.getByText('Hallo!')).toBeTruthy();
	expect(screen.queryByText('Wie alt bist Du?')).toBeNull();
});
