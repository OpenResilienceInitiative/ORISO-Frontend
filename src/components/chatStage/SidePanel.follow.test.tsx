// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { SidePanel } from './SidePanel';

/**
 * Regression for FE#2843 at the panel level: the old effect depended on the
 * `timeline` React element, so every re-render of the session (typing,
 * presence, receipts) pulled a reader within 120 px of the end back down,
 * and again 400 ms later. Fails on origin/dev's SidePanel.
 */
const VIEW = 500;
const CONTENT = 1500;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	let top = 0;
	vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(
		VIEW
	);
	vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(
		CONTENT
	);
	vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(
		() => top
	);
	vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation(
		(value: number) => {
			top = Math.max(0, Math.min(value, CONTENT - VIEW));
		}
	);
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const timelineEl = (tick: number) => (
	<div data-tick={tick}>
		<div className="messageItem" data-message-id="m1" />
	</div>
);

describe('SidePanel — a re-render never snaps the reader back', () => {
	it('stays at 920 px (80 px above the end) across re-renders and timers', async () => {
		const panel = (tick: number) => (
			<SidePanel
				label="Supervision"
				header={<h2>Supervision</h2>}
				timeline={timelineEl(tick)}
			/>
		);
		const { container, rerender } = render(panel(0));
		const node = container.querySelector<HTMLElement>(
			'[data-cy="side-panel-timeline"]'
		)!;
		expect(node.scrollTop).toBe(CONTENT - VIEW);

		act(() => {
			node.scrollTop = 920;
			node.dispatchEvent(new Event('scroll'));
		});
		rerender(panel(1));
		rerender(panel(2));
		await act(async () => {});
		act(() => {
			vi.runAllTimers();
		});

		expect(node.scrollTop).toBe(920);
	});
});
