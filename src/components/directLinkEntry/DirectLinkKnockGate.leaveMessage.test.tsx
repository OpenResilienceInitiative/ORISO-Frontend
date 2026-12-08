// @vitest-environment oriso-jsdom
import * as React from 'react';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { NotificationsContext } from '../../globalState';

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
	leaveMessage: vi.fn(),
	...over
});

const mount = () =>
	render(
		<NotificationsContext.Provider
			value={{ addNotification: vi.fn() } as unknown as never}
		>
			<DirectLinkKnock
				knock={knock}
				onDone={vi.fn()}
				onAdmitted={vi.fn()}
			/>
		</NotificationsContext.Provider>
	);

describe('B14: the knock dialog over the conversation offers "Nachricht hinterlassen"', () => {
	afterEach(() => {
		knockState.current = null;
		dialogProps.current = null;
	});

	it('hands the dialog the way to the message', () => {
		knockState.current = state({
			phase: 'declined',
			messageOffer: 'declined'
		});
		mount();
		expect(dialogProps.current.onLeaveMessage).toBe(
			knockState.current.leaveMessage
		);
	});

	it('offers it while waiting once nobody answered, or at once after a refusal', () => {
		knockState.current = state({ messageOffer: 'unanswered' });
		mount();
		expect(dialogProps.current.messageOffer).toBe('unanswered');
	});

	it('leaves the refusal to the dialog phase: no waiting offer then', () => {
		knockState.current = state({
			phase: 'declined',
			messageOffer: 'declined'
		});
		mount();
		expect(dialogProps.current.messageOffer).toBeNull();
	});
});
