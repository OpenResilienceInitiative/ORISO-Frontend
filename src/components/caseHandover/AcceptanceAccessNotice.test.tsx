// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { AcceptanceAccessNotice } from './AcceptanceAccessNotice';

const api = vi.hoisted(() => ({
	rule: vi.fn(),
	get: vi.fn(),
	put: vi.fn(),
	agency: vi.fn()
}));
vi.mock('../../api/apiCaseHandover', async (original) => ({
	...(await original<typeof import('../../api/apiCaseHandover')>()),
	apiGetCaseHandoverConsentRule: api.rule,
	apiGetCaseHandoverConsentPreference: api.get,
	apiSaveCaseHandoverConsentPreference: api.put
}));
vi.mock('../../api/apiGetAgencyId', () => ({ apiGetAgencyById: api.agency }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const K = 'caseHandover.acceptedAccess';
const SWITCH = `${K}.withoutAsking`;

const answer = (rule: string, someAccessWithoutAsking = false) => {
	let alwaysAsk = rule === 'ALWAYS_ASK';
	api.rule.mockReset().mockImplementation(async () => ({
		sessionId: 73,
		rule: alwaysAsk && rule !== 'TEAM_COUNSELLING' ? 'ALWAYS_ASK' : rule,
		someAccessWithoutAsking
	}));
	api.get.mockReset().mockImplementation(async () => ({
		sessionId: 73,
		alwaysAskBeforeAdditionalAccess: alwaysAsk
	}));
	api.put.mockReset().mockImplementation(async (_id, value) => {
		alwaysAsk = value;
		return { sessionId: 73, alwaysAskBeforeAdditionalAccess: value };
	});
	api.agency.mockReset().mockResolvedValue(null);
};

const userData = { userId: 'asker' };
const AsAsker = ({ children }: { children: React.ReactNode }) => (
	<UserDataContext.Provider value={{ userData } as any}>
		{children}
	</UserDataContext.Provider>
);
const notice = (props = {}) =>
	render(
		<AcceptanceAccessNotice
			sessionId={73}
			counsellor={{
				displayName: 'Maggie M.',
				username: 'login-name'
			}}
			agency={{
				id: 5,
				name: 'Beratungsstelle Nord',
				url: 'www.nord.example.org'
			}}
			{...props}
		/>,
		{ wrapper: AsAsker }
	);

const confirm = () =>
	fireEvent.click(
		screen.getByRole('button', {
			name: 'caseHandover.alwaysAskConfirm.confirm'
		})
	);

afterEach(cleanup);

describe('who can read the accepted counselling (FE#2400)', () => {
	it('names the counsellor by the public name only, with an avatar', async () => {
		answer('ASK_BEFORE_ACCESS');
		const view = notice();
		expect(await screen.findByText(`${K}.subtitle`)).toBeTruthy();
		expect(screen.getByText('Maggie M.')).toBeTruthy();
		expect(view.getByTestId('counsellor-avatar')).toBeTruthy();
		expect(view.container.textContent).not.toContain('login-name');
	});

	it('falls back to a neutral counsellor when no public name is permitted', async () => {
		answer('INFORM');
		const view = notice({ counsellor: { username: 'login-name' } });
		expect(
			await screen.findByText('caseHandover.accepted.advisorFallback')
		).toBeTruthy();
		expect(view.container.textContent).not.toContain('login-name');
		expect(view.getByTestId('acceptance-counsellor-fallback')).toBeTruthy();
	});

	it('promises approval first and needs no switch when every reason asks', async () => {
		answer('ASK_BEFORE_ACCESS');
		notice();
		expect(await screen.findByText(`${K}.askBeforeAccess`)).toBeTruthy();
		expect(screen.queryByRole('switch')).toBeNull();
		expect(screen.queryByText(`${K}.exceptions`)).toBeNull();
	});

	it('says that some situations do not ask, and offers the switch for them', async () => {
		answer('ASK_BEFORE_ACCESS', true);
		notice();
		expect(await screen.findByText(`${K}.exceptions`)).toBeTruthy();
		expect(
			await screen.findByRole('switch', { name: SWITCH })
		).toBeTruthy();
	});

	it('asks before turning the direct switch off, then confirms in the same message', async () => {
		answer('INFORM', true);
		notice();
		const control = await screen.findByRole('switch', { name: SWITCH });
		expect(control.matches(':checked')).toBe(true);
		expect(screen.getByText(`${K}.inform`)).toBeTruthy();
		fireEvent.click(control);
		expect(api.put).not.toHaveBeenCalled();
		confirm();
		expect(await screen.findByText(`${K}.alwaysAsk`)).toBeTruthy();
		expect(api.put).toHaveBeenCalledWith(73, true);
		expect(control.matches(':checked')).toBe(false);
		expect(screen.queryByText(`${K}.inform`)).toBeNull();
	});

	it('keeps the rule and reports a failed save', async () => {
		answer('INFORM', true);
		api.put.mockReset().mockRejectedValue(new Error('down'));
		notice();
		fireEvent.click(await screen.findByRole('switch', { name: SWITCH }));
		confirm();
		expect((await screen.findByRole('alert')).textContent).toBe(
			'caseHandover.standingPreference.saveFailed'
		);
		expect(screen.queryByText(`${K}.alwaysAsk`)).toBeNull();
	});

	it('shows the saved choice after a reload and lets it be undone', async () => {
		answer('ALWAYS_ASK');
		notice();
		expect(await screen.findByText(`${K}.alwaysAsk`)).toBeTruthy();
		const control = await screen.findByRole('switch', { name: SWITCH });
		expect(control.matches(':checked')).toBe(false);
		fireEvent.click(control);
		await waitFor(() => expect(api.put).toHaveBeenCalledWith(73, false));
		await waitFor(() =>
			expect(screen.queryByText(`${K}.alwaysAsk`)).toBeNull()
		);
	});

	it('explains Teamberatung and links the actual centre', async () => {
		answer('TEAM_COUNSELLING', true);
		notice();
		expect(await screen.findByText(`${K}.team`)).toBeTruthy();
		expect(
			screen
				.getByRole('link', { name: 'Beratungsstelle Nord' })
				.getAttribute('href')
		).toBe('https://www.nord.example.org/');
		expect(screen.queryByRole('switch')).toBeNull();
		expect(api.get).not.toHaveBeenCalled();
		await waitFor(() => expect(api.agency).toHaveBeenCalledWith(5));
	});

	it.each(['NO_ADDITIONAL_ACCESS', 'SOMETHING_NEW', null])(
		'claims nothing about sharing when the rule is %s',
		async (rule) => {
			answer('INFORM');
			if (rule) {
				api.rule.mockResolvedValue({ sessionId: 73, rule });
			} else {
				api.rule.mockRejectedValue(new Error('503'));
			}
			const view = notice();
			await waitFor(() => expect(api.rule).toHaveBeenCalled());
			await Promise.resolve();
			expect(screen.getByText('Maggie M.')).toBeTruthy();
			expect(view.container.textContent).not.toContain(`${K}.`);
			expect(screen.queryByRole('switch')).toBeNull();
			expect(screen.queryByRole('button')).toBeNull();
		}
	);

	it('keeps examples of advice and cover behind "learn more"', async () => {
		answer('ASK_BEFORE_ACCESS');
		notice();
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'caseHandover.consent.info.more'
			})
		);
		const dialog = within(screen.getByRole('dialog'));
		expect(
			dialog.getByText('caseHandover.consent.info.needCopy')
		).toBeTruthy();
		expect(
			dialog.queryByText('caseHandover.consent.info.choiceTitle')
		).toBeNull();
	});

	it('has no controls in a read-only preview', async () => {
		answer('INFORM', true);
		notice({ readOnly: true });
		expect(await screen.findByText(`${K}.inform`)).toBeTruthy();
		expect(screen.queryByRole('switch')).toBeNull();
		expect(screen.queryByRole('button')).toBeNull();
	});
});

// ORISO-Frontend#1315
describe('standing supervision on the acceptance card', () => {
	it('names the supervisor only when the room announced supervision', async () => {
		answer('ASK_BEFORE_ACCESS');
		notice({ supervisionActive: true });
		expect(await screen.findByText(`${K}.askBeforeAccess`)).toBeTruthy();
		expect(screen.getByText(`${K}.supervision`)).toBeTruthy();
		cleanup();
		answer('ASK_BEFORE_ACCESS');
		notice();
		expect(await screen.findByText(`${K}.askBeforeAccess`)).toBeTruthy();
		expect(screen.queryByText(`${K}.supervision`)).toBeNull();
	});
});
