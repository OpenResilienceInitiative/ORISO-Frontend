// @vitest-environment oriso-jsdom
import * as React from 'react';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { NotificationsContext, UserDataContext } from '../../globalState';
import { act } from '@testing-library/react';

const knockState = vi.hoisted(() => ({ current: null as any }));
const dialogProps = vi.hoisted(() => ({ current: null as any }));
vi.mock('./useDirectLinkKnock', () => ({
	useDirectLinkKnock: () => knockState.current
}));
vi.mock('../knockWaitDialog/KnockWaitDialog', () => ({
	KnockWaitDialog: (props: unknown) => {
		dialogProps.current = props;
		return <div data-testid="knock-dialog" />;
	}
}));
vi.mock('../waitingRoom/callEntry/useLiveCallDevices', () => ({
	useLiveCallDevices: () => ({
		devices: [],
		stream: null,
		micLevel: 0,
		cameraMissing: false
	})
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
const keepProps = vi.hoisted(() => ({ current: null as any }));
vi.mock('../temporaryAccount/KeepAccountDialog', () => ({
	KeepAccountDialog: (props: unknown) => {
		keepProps.current = props;
		return <div data-testid="keep-dialog" />;
	}
}));

const { DirectLinkKnock } = await import('./DirectLinkKnockGate');

const knock = {
	token: 'tok',
	knockId: 21,
	sessionId: 9,
	matrixRoomId: '!room:oriso',
	medium: 'VIDEO' as const,
	status: 'PENDING' as const
};

const state = (over: object) => ({
	phase: 'waiting',
	gone: false,
	inactive: false,
	paused: false,
	cancel: vi.fn(),
	knockAgain: vi.fn(),
	close: vi.fn(),
	messageOffer: null,
	blockedUntilMs: null,
	leaveMessage: vi.fn(),
	...over
});

const reloadUserData = vi.fn();
const mount = (userData: object | null = null) =>
	render(
		<UserDataContext.Provider
			value={{ userData, reloadUserData } as unknown as never}
		>
			<NotificationsContext.Provider
				value={{ addNotification: vi.fn() } as unknown as never}
			>
				<DirectLinkKnock
					knock={knock}
					onDone={vi.fn()}
					onAdmitted={vi.fn()}
				/>
			</NotificationsContext.Provider>
		</UserDataContext.Provider>
	);

const guest = (keepAllowed: boolean) => ({
	userName: 'eule_mika_4821',
	temporaryAccount: true,
	temporaryAccountKeepAllowed: keepAllowed,
	userRoles: ['user'],
	grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
});

describe('B14: the knock dialog over the conversation offers "Nachricht hinterlassen"', () => {
	afterEach(() => {
		knockState.current = null;
		dialogProps.current = null;
		keepProps.current = null;
	});

	it('hands the dialog the way to the message', () => {
		knockState.current = state({
			phase: 'declined',
			messageOffer: 'declined'
		});
		// A signed-in person with a profile of their own.
		mount({ userName: 'eule_mika_4821', temporaryAccount: false });
		expect(dialogProps.current.onLeaveMessage).toBe(
			knockState.current.leaveMessage
		);
	});

	it('offers it while waiting, from the first second', () => {
		knockState.current = state({ messageOffer: 'waiting' });
		mount();
		expect(dialogProps.current.messageOffer).toBe('waiting');
	});

	it('leaves a plain refusal to the dialog phase, and lets the person knock again', () => {
		knockState.current = state({
			phase: 'declined',
			messageOffer: 'declined'
		});
		mount();
		expect(dialogProps.current.messageOffer).toBeNull();
		expect(dialogProps.current.blockedUntil).toBeUndefined();
		expect(dialogProps.current.onKnockAgain).toBe(
			knockState.current.knockAgain
		);
	});

	it('while blocked, says until when and offers no knocking again', () => {
		const until = new Date(2026, 11, 8, 14, 30).getTime();
		knockState.current = state({
			phase: 'declined',
			messageOffer: 'blocked',
			blockedUntilMs: until
		});
		mount();
		expect(dialogProps.current.blockedUntil).toBe('14:30');
		expect(dialogProps.current.onKnockAgain).toBeUndefined();
	});

	it('a temporary guest first keeps the account (Frank: only with an account), then leaves the message', () => {
		knockState.current = state({
			phase: 'declined',
			messageOffer: 'declined'
		});
		mount(guest(true));

		act(() => dialogProps.current.onLeaveMessage());
		expect(knockState.current.leaveMessage).not.toHaveBeenCalled();
		expect(keepProps.current.reason).toBe('knockWait.keepAccountReason');

		act(() => keepProps.current.onKept());
		act(() => keepProps.current.onClose());
		expect(knockState.current.leaveMessage).toHaveBeenCalledTimes(1);
	});

	it('closing "Konto behalten" without keeping leaves the knock as it was', () => {
		knockState.current = state({ messageOffer: 'waiting' });
		mount(guest(true));
		act(() => dialogProps.current.onLeaveMessage());
		act(() => keepProps.current.onClose());
		expect(knockState.current.leaveMessage).not.toHaveBeenCalled();
	});

	it('a temporary guest who may not keep the account gets no message offer', () => {
		knockState.current = state({ messageOffer: 'waiting' });
		mount(guest(false));
		expect(dialogProps.current.onLeaveMessage).toBeUndefined();
	});

	it('offers nothing while the profile is still loading: fail closed (CodeRabbit review)', () => {
		knockState.current = state({
			phase: 'declined',
			messageOffer: 'declined'
		});
		mount(null);
		expect(dialogProps.current.onLeaveMessage).toBeUndefined();
	});
});
