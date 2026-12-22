// @vitest-environment oriso-jsdom

import * as React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { NotificationsContext } from '../../globalState/provider/NotificationsProvider';
import type { PendingKnock } from './directLinkEntryFlow';
import type { DirectLinkKnockDeps } from './useDirectLinkKnock';

/* The hook is replaced: the test reads the deps the gate hands it and calls
   its `focusComposer` as "Nachricht hinterlassen" would. */
const handed = vi.hoisted(() => ({
	deps: null as null | Partial<DirectLinkKnockDeps>
}));
vi.mock('./useDirectLinkKnock', () => ({
	useDirectLinkKnock: (
		_knock: unknown,
		deps: Partial<DirectLinkKnockDeps>
	) => {
		handed.deps = deps;
		return {
			knockId: 21,
			phase: 'waiting',
			gone: false,
			inactive: false,
			paused: false,
			cancel: vi.fn(),
			knockAgain: vi.fn(),
			close: vi.fn(),
			messageOffer: 'waiting',
			blockedUntilMs: null,
			leaveMessage: vi.fn()
		};
	}
}));
vi.mock('../knockWaitDialog/KnockWaitDialog', () => ({
	KnockWaitDialog: () => null
}));
vi.mock('../waitingRoom/callEntry/useCallDeviceCheck', () => ({
	useCallDeviceCheck: () => ({
		check: { devices: { microphone: [], camera: [] } },
		controls: { micOn: false, cameraOn: true, selection: {} },
		cameraAvailable: true,
		settled: true,
		retry: vi.fn()
	})
}));

const { DirectLinkKnockGate } = await import('./DirectLinkKnockGate');
const { rememberPendingKnock } = await import('./directLinkEntryFlow');

const knock: PendingKnock = {
	token: 'tok',
	knockId: 21,
	sessionId: 9,
	matrixRoomId: '!room:oriso',
	medium: 'VIDEO',
	status: 'PENDING'
};

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;

const mount = (path: string, focusComposer: () => boolean) => {
	rememberPendingKnock(knock);
	render(
		<NotificationsContext.Provider
			value={{ addNotification: vi.fn() } as never}
		>
			<MemoryRouter initialEntries={[path]}>
				<Where />
				<DirectLinkKnockGate deps={{ focusComposer }} />
			</MemoryRouter>
		</NotificationsContext.Provider>
	);
};

describe('DirectLinkKnockGate: "Nachricht hinterlassen" writes in the knock’s conversation (review, 9 Dec 2026)', () => {
	afterEach(() => {
		cleanup();
		sessionStorage.clear();
		handed.deps = null;
	});

	it('from another conversation: opens the knock’s room first, then focuses', async () => {
		const focus = vi.fn(() => true);
		mount('/sessions/user/view/!other:oriso/12', focus);
		await waitFor(() => expect(handed.deps?.focusComposer).toBeDefined());

		let focusedNow: boolean | undefined;
		act(() => {
			focusedNow = handed.deps?.focusComposer?.();
		});
		expect(focusedNow).toBe(false);
		expect(screen.getByTestId('where').textContent).toBe(
			'/sessions/user/view/!room:oriso/9'
		);
		await waitFor(() => expect(focus).toHaveBeenCalledTimes(1));
	});

	it('in the knock’s conversation: focuses at once and passes the result on', async () => {
		const focus = vi.fn(() => false);
		mount('/sessions/user/view/!room:oriso/9', focus);
		await waitFor(() => expect(handed.deps?.focusComposer).toBeDefined());
		expect(handed.deps?.focusComposer?.()).toBe(false);
		expect(focus).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId('where').textContent).toBe(
			'/sessions/user/view/!room:oriso/9'
		);
	});
});
