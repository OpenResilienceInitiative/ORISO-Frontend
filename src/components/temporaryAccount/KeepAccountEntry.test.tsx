// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import {
	KeepAccountEntry,
	isKeepableTemporaryAccount,
	useLeaveMessageGate
} from './KeepAccountEntry';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
/* The dialog has its own tests; here it only reports a kept account. */
vi.mock('./KeepAccountDialog', () => ({
	KeepAccountDialog: ({ onKept, onClose, userName }: any) => (
		<div role="dialog" aria-label={`keep ${userName}`}>
			<button type="button" onClick={() => onKept('kept')}>
				kept
			</button>
			<button type="button" onClick={onClose}>
				close
			</button>
		</div>
	)
}));

const ASKER = 'AUTHORIZATION_USER_DEFAULT';
const user = (overrides: Record<string, unknown> = {}) =>
	({
		userId: 'u-1',
		userName: 'eule_mika_4821',
		grantedAuthorities: [ASKER],
		userRoles: ['user'],
		temporaryAccount: true,
		temporaryAccountKeepAllowed: true,
		...overrides
	}) as any;

const renderEntry = (
	userData = user(),
	reloadUserData = vi.fn().mockResolvedValue(undefined)
) => {
	render(
		<UserDataContext.Provider
			value={{ userData, setUserData: vi.fn(), reloadUserData }}
		>
			<KeepAccountEntry />
		</UserDataContext.Provider>
	);
	return reloadUserData;
};

afterEach(cleanup);

describe('KeepAccountEntry (UserService#1662)', () => {
	it('is offered to an asker with a temporary account only', () => {
		expect(isKeepableTemporaryAccount(user())).toBe(true);
		expect(
			isKeepableTemporaryAccount(user({ temporaryAccount: false }))
		).toBe(false);
		expect(
			isKeepableTemporaryAccount(user({ temporaryAccount: undefined }))
		).toBe(false);
		expect(
			isKeepableTemporaryAccount(
				user({
					grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT']
				})
			)
		).toBe(false);
		expect(isKeepableTemporaryAccount(null as any)).toBe(false);
	});

	it('is offered only when the server says keeping will succeed', () => {
		// A guest who entered under "Nach der Sitzung löschen" cannot keep it.
		expect(
			isKeepableTemporaryAccount(
				user({ temporaryAccountKeepAllowed: false })
			)
		).toBe(false);
		// An older server that does not say: not offered.
		expect(
			isKeepableTemporaryAccount(
				user({ temporaryAccountKeepAllowed: undefined })
			)
		).toBe(false);
		renderEntry(user({ temporaryAccountKeepAllowed: false }));
		expect(
			screen.queryByRole('button', {
				name: 'guestAccountMode.keep.action'
			})
		).toBeNull();
	});

	it('shows nothing for a permanent account', () => {
		renderEntry(user({ temporaryAccount: false }));
		expect(
			screen.queryByRole('button', {
				name: 'guestAccountMode.keep.action'
			})
		).toBeNull();
	});

	it('opens the dialog and refreshes the user data once the account is kept and the dialog closes', () => {
		const reload = renderEntry();
		expect(
			screen.getByText('guestAccountMode.keep.actionDescription')
		).toBeTruthy();
		fireEvent.click(
			screen.getByRole('button', { name: 'guestAccountMode.keep.action' })
		);
		expect(
			screen.getByRole('dialog', { name: 'keep eule_mika_4821' })
		).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'kept' }));
		expect(reload).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('button', { name: 'close' }));
		expect(reload).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('does not refresh anything when the dialog is closed without keeping', () => {
		const reload = renderEntry();
		fireEvent.click(
			screen.getByRole('button', { name: 'guestAccountMode.keep.action' })
		);
		fireEvent.click(screen.getByRole('button', { name: 'close' }));
		expect(reload).not.toHaveBeenCalled();
	});
});

/** Shows whether "Nachricht hinterlassen" is offered and what it does. */
const GateProbe = ({ leave }: { leave: () => void }) => {
	const gate = useLeaveMessageGate(leave, 'reason');
	return (
		<>
			{gate.leaveMessage && (
				<button type="button" onClick={gate.leaveMessage}>
					leave
				</button>
			)}
			{gate.dialog}
		</>
	);
};

const renderGate = (userData: any) => {
	const leave = vi.fn();
	render(
		<UserDataContext.Provider
			value={{
				userData,
				setUserData: vi.fn(),
				reloadUserData: vi.fn().mockResolvedValue(undefined)
			}}
		>
			<GateProbe leave={leave} />
		</UserDataContext.Provider>
	);
	return leave;
};

describe('useLeaveMessageGate (B14, link and "Beitreten" alike)', () => {
	it('a person with an account writes at once', () => {
		const leave = renderGate(user({ temporaryAccount: false }));
		fireEvent.click(screen.getByRole('button', { name: 'leave' }));
		expect(leave).toHaveBeenCalledTimes(1);
	});

	it('a temporary guest keeps the account first, then writes', () => {
		const leave = renderGate(user());
		fireEvent.click(screen.getByRole('button', { name: 'leave' }));
		expect(leave).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('button', { name: 'kept' }));
		fireEvent.click(screen.getByRole('button', { name: 'close' }));
		expect(leave).toHaveBeenCalledTimes(1);
	});

	it('a temporary guest who may not keep the account is not offered the message', () => {
		renderGate(user({ temporaryAccountKeepAllowed: false }));
		expect(screen.queryByRole('button', { name: 'leave' })).toBeNull();
	});

	it('while the profile is still loading, no message is offered yet: fail closed (CodeRabbit review)', () => {
		renderGate(null);
		expect(screen.queryByRole('button', { name: 'leave' })).toBeNull();
	});
});
