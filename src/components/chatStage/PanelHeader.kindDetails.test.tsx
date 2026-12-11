// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { PanelHeader } from './PanelHeader';

afterEach(cleanup);

const reason = {
	title: 'Grund',
	text: 'Standard-Supervision (von der Beratungsstelle eingerichtet)'
};

const pennant = (container: HTMLElement) =>
	container.querySelector<HTMLButtonElement>(
		'[data-cy="panel-header-channel-options"]'
	)!;

describe('PanelHeader — supervision reason in the pennant details', () => {
	it('the pennant opens the reason even when there is no other channel', () => {
		const { container } = render(
			<PanelHeader
				kind="supervision"
				title="Supervision"
				kindDetails={reason}
			/>
		);

		expect(pennant(container).disabled).toBe(false);
		// A disclosure, not a popup: no dialog is announced.
		expect(pennant(container).hasAttribute('aria-haspopup')).toBe(false);
		expect(
			container.querySelector('[data-cy="panel-header-kind-details"]')
		).toBeNull();

		fireEvent.click(pennant(container));

		const details = container.querySelector(
			'[data-cy="panel-header-kind-details"]'
		);
		expect(details?.textContent).toContain('Grund');
		expect(details?.textContent).toContain(reason.text);
		expect(container.querySelector('[role="menu"]')).toBeNull();
	});

	it('shows the reason above the channel list when there are channels', () => {
		const { container } = render(
			<PanelHeader
				kind="supervision"
				title="Supervision"
				kindDetails={reason}
				activeChannelId="supervision"
				channels={[
					{
						id: 'supervision',
						kind: 'supervision',
						label: 'Supervision'
					},
					{ id: '$t1', kind: 'thread', label: 'Thread', createdTs: 1 }
				]}
			/>
		);

		fireEvent.click(pennant(container));

		expect(
			container.querySelector('[data-cy="panel-header-kind-details"]')
				?.textContent
		).toContain(reason.text);
		const details = container.querySelector(
			'[data-cy="panel-header-kind-details"]'
		)!;
		// Focus moves into the menu: the menu itself names the reason.
		expect(screen.getByRole('menu').getAttribute('aria-describedby')).toBe(
			details.id
		);
	});

	it('keyboard focus can move into a long reason to scroll it; the menu does not pull it back', () => {
		vi.useFakeTimers();
		const { container } = render(
			<PanelHeader
				kind="supervision"
				title="Supervision"
				kindDetails={{ ...reason, text: reason.text.repeat(20) }}
				activeChannelId="supervision"
				channels={[
					{
						id: 'supervision',
						kind: 'supervision',
						label: 'Supervision'
					},
					{ id: '$t1', kind: 'thread', label: 'Thread', createdTs: 1 }
				]}
			/>
		);
		fireEvent.click(pennant(container));
		const details = container.querySelector<HTMLElement>(
			'[data-cy="panel-header-kind-details"]'
		)!;
		const row = screen.getAllByRole('menuitem')[0] ?? null;

		expect(details.tabIndex).toBe(0);
		act(() => {
			row?.focus();
			details.focus();
			vi.runAllTimers();
		});

		expect(document.activeElement).toBe(details);
		vi.useRealTimers();
	});

	it('without details and without channels the pennant stays disabled', () => {
		const { container } = render(
			<PanelHeader kind="supervision" title="Supervision" />
		);
		expect(pennant(container).disabled).toBe(true);
	});
});

describe('PanelHeader — a late reason does not steal focus (code review, PR #2847)', () => {
	it('focuses the header on open, then leaves a composer alone when the reason arrives', () => {
		const { container, rerender } = render(
			<>
				<PanelHeader
					kind="supervision"
					title="Supervision"
					autoFocusChannelButton
				/>
				<textarea data-cy="composer" />
			</>
		);
		const header = container.querySelector<HTMLElement>('.panelHeader');
		expect(header?.contains(document.activeElement)).toBe(true);

		const composer = container.querySelector<HTMLTextAreaElement>(
			'[data-cy="composer"]'
		)!;
		act(() => composer.focus());

		rerender(
			<>
				<PanelHeader
					kind="supervision"
					title="Supervision"
					autoFocusChannelButton
					kindDetails={reason}
				/>
				<textarea data-cy="composer" />
			</>
		);

		expect(document.activeElement).toBe(composer);
	});

	it('moves focus on to the pennant when it still rests on the header', () => {
		const { container, rerender } = render(
			<PanelHeader
				kind="supervision"
				title="Supervision"
				autoFocusChannelButton
			/>
		);
		rerender(
			<PanelHeader
				kind="supervision"
				title="Supervision"
				autoFocusChannelButton
				kindDetails={reason}
			/>
		);

		expect(document.activeElement).toBe(pennant(container));
	});
});
