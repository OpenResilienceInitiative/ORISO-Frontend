// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { SessionsListWrapper } from './SessionsListWrapper';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { STAGE_LAYOUT } from '../chatStage/stageLayout';
import {
	ChatStagePanelProvider,
	useReportChatStagePanel,
	type ChatStageOpenPanel
} from '../chatStage/ChatStagePanelContext';

/**
 * P0 (Frank, 01.12.2026): clicking a conversation in the list collapsed the
 * whole list to the icon rail whenever that conversation opened with its
 * supervision pane — and the next click on a card without one expanded it
 * again. Only a pane the reader opens inside the current conversation may
 * snap the list (D10); switching conversations keeps the reader's width.
 */
vi.mock('./SessionsList', () => ({
	SessionsList: () => <div data-testid="list" />
}));
vi.mock('./ResizableHandle', () => ({
	ResizableHandle: () => <div data-testid="handle" />
}));
vi.mock('../../hooks/useResponsive', () => ({
	useResponsive: () => ({ fromL: true })
}));
vi.mock('../chatStage/useViewportWidth', () => ({
	// 1440 − 420 − 36 < 2 × 520: an open pane would offer the rail snap.
	useViewportWidth: () => 1440
}));
vi.mock('./sessionsList.styles', () => ({}));
vi.mock('lottie-react', () => ({ default: () => null }));

const LIST_WIDTH = 420;
const BASE = '/sessions/consultant/sessionView';

let navigate: ReturnType<typeof useNavigate> | undefined;
let reportPanel: ((panel: ChatStageOpenPanel) => void) | undefined;

const Probe = () => {
	navigate = useNavigate();
	reportPanel = useReportChatStagePanel();
	return null;
};

const renderStage = (entry: string) => {
	localStorage.setItem('sessionsList_width', String(LIST_WIDTH));
	const utils = render(
		<MemoryRouter initialEntries={[entry]}>
			<UserDataContext.Provider
				value={{
					userData: { userRoles: ['consultant'] } as any,
					setUserData: () => undefined
				}}
			>
				<ChatStagePanelProvider>
					<Probe />
					<SessionsListWrapper sessionTypes={[] as any} />
				</ChatStagePanelProvider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
	return () =>
		utils.container.querySelector<HTMLElement>('.sessionsList__wrapper')!
			.style.width;
};

/** A list click: the route moves to the other conversation (PUSH). */
const clickConversation = (path: string) =>
	act(() => {
		navigate!(path);
	});
/** The card reports what it resolved (`useReportChatStagePanel`). */
const paneResolves = (panel: ChatStageOpenPanel) =>
	act(() => {
		reportPanel!(panel);
	});

afterEach(() => {
	cleanup();
	localStorage.clear();
	navigate = undefined;
	reportPanel = undefined;
});

describe('SessionsListWrapper: selecting a conversation keeps the list (P0)', () => {
	it('stays expanded when the selected conversation opens its supervision pane by itself', () => {
		const width = renderStage(`${BASE}/1/274`);
		expect(width()).toBe(`${LIST_WIDTH}px`);

		clickConversation(`${BASE}/1/260`);
		// Auto-open on arrival replaces the URL with the remembered channel.
		act(() => {
			navigate!(`${BASE}/1/260?channel=supervision`, { replace: true });
		});
		paneResolves('supervision');

		expect(width()).toBe(`${LIST_WIDTH}px`);
	});

	it('stays expanded when the list link already carries the channel', () => {
		const width = renderStage(`${BASE}/1/274`);
		clickConversation(`${BASE}/1/260?channel=supervision`);
		paneResolves('supervision');
		expect(width()).toBe(`${LIST_WIDTH}px`);
	});

	it('stays expanded moving from one conversation with a pane to the next', () => {
		const width = renderStage(`${BASE}/1/260?channel=supervision`);
		paneResolves('supervision');
		clickConversation(`${BASE}/1/261?channel=supervision`);
		paneResolves('supervision');
		expect(width()).toBe(`${LIST_WIDTH}px`);
	});

	it('still snaps when the reader opens a pane inside the current conversation (D10)', () => {
		const width = renderStage(`${BASE}/1/274`);
		act(() => {
			navigate!(`${BASE}/1/274?channel=supervision`);
		});
		paneResolves('supervision');
		expect(width()).toBe(`${STAGE_LAYOUT.RAIL_WIDTH}px`);
	});

	it('gives the list back its width when the reader then picks another conversation', () => {
		const width = renderStage(`${BASE}/1/274`);
		act(() => {
			navigate!(`${BASE}/1/274?channel=supervision`);
		});
		paneResolves('supervision');
		expect(width()).toBe(`${STAGE_LAYOUT.RAIL_WIDTH}px`);

		clickConversation(`${BASE}/1/260?channel=supervision`);
		paneResolves('supervision');
		expect(width()).toBe(`${LIST_WIDTH}px`);
	});
});
