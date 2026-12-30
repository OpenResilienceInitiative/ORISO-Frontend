// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { SessionsListWrapper } from './SessionsListWrapper';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import {
	ChatStagePanelProvider,
	useReportChatStagePanel,
	type ChatStageOpenPanel
} from '../chatStage/ChatStagePanelContext';
import { PERSONAL_TEXT_SCALE_PROPERTY } from '../../hooks/usePersonalTextScale';
import { useSessionListRailWiden } from './SessionListRailContext';

// #2933 (Frank, 9 Dec 2026, option A): the real wrapper and handle at a
// larger personal text size; only the list's chat data and the viewport are
// replaced.
vi.mock('./SessionsList', () => ({
	// The rail's search button, as `SessionsList` wires it.
	SessionsList: () => {
		const widen = useSessionListRailWiden();
		return (
			<button type="button" data-testid="rail-search" onClick={widen}>
				search
			</button>
		);
	}
}));
vi.mock('../../hooks/useResponsive', () => ({
	useResponsive: () => ({ fromL: true })
}));
const viewport = vi.hoisted(() => ({ width: 1440 }));
vi.mock('../chatStage/useViewportWidth', () => ({
	useViewportWidth: () => viewport.width
}));
vi.mock('./sessionsList.styles', () => ({}));
vi.mock('lottie-react', () => ({ default: () => null }));

const PATH = '/sessions/consultant/sessionView/1/2';
let navigate: ReturnType<typeof useNavigate> | undefined;
let reportPanel: ((panel: ChatStageOpenPanel) => void) | undefined;
const Probe = () => {
	navigate = useNavigate();
	reportPanel = useReportChatStagePanel();
	return null;
};

const renderList = ({
	scale,
	saved,
	panel = null
}: {
	scale: number;
	saved?: number;
	panel?: 'thread' | null;
}) => {
	if (scale !== 1)
		document.documentElement.style.setProperty(
			PERSONAL_TEXT_SCALE_PROPERTY,
			String(scale)
		);
	if (saved !== undefined)
		localStorage.setItem('sessionsList_width', String(saved));
	const utils = render(
		<MemoryRouter initialEntries={[PATH]}>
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
	if (panel) {
		act(() => navigate!(`${PATH}?channel=${panel}`));
		act(() => reportPanel!(panel));
	}
	return utils.container.querySelector<HTMLElement>(
		'.sessionsList__wrapper'
	)!;
};

afterEach(() => {
	cleanup();
	localStorage.clear();
	document.documentElement.style.removeProperty(PERSONAL_TEXT_SCALE_PROPERTY);
	viewport.width = 1440;
});

describe('List width follows the personal text size (#2933)', () => {
	it('keeps 420 px at 100 % without a saved width', () => {
		expect(renderList({ scale: 1 }).style.width).toBe('420px');
	});

	it('starts at the scaled default without a saved width, and saves nothing', () => {
		// 420 × 1.5 = 630, inside the 45 % cap of 1440 px (648).
		expect(renderList({ scale: 1.5 }).style.width).toBe('630px');
		expect(localStorage.getItem('sessionsList_width')).toBeNull();
	});

	it('raises a saved 420 px to the scaled floor without saving it', () => {
		// 397 × 1.5 = 596.
		expect(renderList({ scale: 1.5, saved: 420 }).style.width).toBe(
			'596px'
		);
		expect(localStorage.getItem('sessionsList_width')).toBe('420');
	});

	it('keeps a saved icon-only column as the person chose', () => {
		expect(renderList({ scale: 2, saved: 80 }).style.width).toBe('80px');
	});

	it('lets the keys narrow the list beside an open pane at 200 %', () => {
		viewport.width = 1280;
		const wrapper = renderList({ scale: 2, saved: 500, panel: 'thread' });
		const handle = wrapper.querySelector('[role="separator"]')!;
		fireEvent.keyDown(handle, { key: 'End' });
		const widest = Number.parseInt(wrapper.style.width, 10);
		fireEvent.keyDown(handle, { key: 'ArrowLeft' });
		expect(Number.parseInt(wrapper.style.width, 10)).toBeLessThan(widest);
	});

	it('widens from the rail to the scaled default and keeps following the text', () => {
		const wrapper = renderList({ scale: 2, saved: 80 });
		expect(wrapper.style.width).toBe('80px');
		fireEvent.click(
			wrapper.querySelector<HTMLElement>('[data-testid="rail-search"]')!
		);
		// 45 % of 1440 = 648: the default at 200 %, not saved as a number.
		expect(wrapper.style.width).toBe('648px');
		expect(localStorage.getItem('sessionsList_width')).toBeNull();
	});

	it('falls back to the default for a stored width below the rail', () => {
		expect(renderList({ scale: 1, saved: 0 }).style.width).toBe('420px');
	});
});
