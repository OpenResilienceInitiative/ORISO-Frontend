// @vitest-environment jsdom
import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
	mutationsMayAffectForeignModal,
	shouldActivateOverlayFocusTrap,
	useForeignMuiModalOpen
} from './useForeignMuiModalOpen';

/**
 * #1326: a MUI `Dialog` (e.g. the key-backup recovery prompt) and Overlay
 * can both be mounted at once, each running its own focus trap. These
 * helpers are what Overlay.tsx uses to release `focus-trap-react` while a
 * foreign modal is open. The test stays on the helpers so jsdom never
 * loads Overlay's Button / globalState / lottie graph.
 */
// Every value Overlay would have passed to FocusTrap's `active`, in render order.
let renderedTrapStates: boolean[] = [];

const Probe = () => {
	const foreignModalOpen = useForeignMuiModalOpen();
	renderedTrapStates.push(
		shouldActivateOverlayFocusTrap(true, foreignModalOpen)
	);
	return (
		<div data-testid="trap-active">
			{String(shouldActivateOverlayFocusTrap(true, foreignModalOpen))}
		</div>
	);
};

describe('Overlay focus trap vs. a foreign MUI modal (#1326)', () => {
	afterEach(() => {
		renderedTrapStates = [];
		cleanup();
		document
			.querySelectorAll('.MuiModal-root')
			.forEach((el) => el.remove());
	});

	it('keeps the trap active when no foreign modal is present', async () => {
		render(<Probe />);

		expect((await screen.findByTestId('trap-active')).textContent).toBe(
			'true'
		);
	});

	it('releases the trap while a MUI modal (e.g. the key-backup prompt) is open', async () => {
		const muiModal = document.createElement('div');
		muiModal.className = 'MuiModal-root';
		document.body.appendChild(muiModal);

		render(<Probe />);

		expect((await screen.findByTestId('trap-active')).textContent).toBe(
			'false'
		);
		// Not even the first render may activate the trap, or both traps run
		// for one commit before the effect corrects it.
		expect(renderedTrapStates.length).toBeGreaterThan(0);
		expect(renderedTrapStates).not.toContain(true);
	});

	it('keeps the trap while a closed keepMounted MUI modal stays in the DOM', async () => {
		const closedDrawer = document.createElement('div');
		closedDrawer.className = 'MuiModal-root MuiModal-hidden';
		document.body.appendChild(closedDrawer);

		render(<Probe />);

		expect((await screen.findByTestId('trap-active')).textContent).toBe(
			'true'
		);
	});

	it('follows a keepMounted MUI modal as it opens and closes', async () => {
		const drawer = document.createElement('div');
		drawer.className = 'MuiModal-root MuiModal-hidden';
		document.body.appendChild(drawer);
		render(<Probe />);
		expect((await screen.findByTestId('trap-active')).textContent).toBe(
			'true'
		);

		act(() => {
			drawer.classList.remove('MuiModal-hidden');
		});
		await waitFor(() =>
			expect(screen.getByTestId('trap-active').textContent).toBe('false')
		);

		act(() => {
			drawer.classList.add('MuiModal-hidden');
		});
		await waitFor(() =>
			expect(screen.getByTestId('trap-active').textContent).toBe('true')
		);
	});

	it('releases the trap when a MUI modal mounts after the overlay has rendered', async () => {
		render(<Probe />);
		expect((await screen.findByTestId('trap-active')).textContent).toBe(
			'true'
		);

		act(() => {
			const muiModal = document.createElement('div');
			muiModal.className = 'MuiModal-root';
			document.body.appendChild(muiModal);
		});

		await waitFor(() =>
			expect(screen.getByTestId('trap-active').textContent).toBe('false')
		);
	});

	it('re-traps focus once the foreign MUI modal closes', async () => {
		const muiModal = document.createElement('div');
		muiModal.className = 'MuiModal-root';
		document.body.appendChild(muiModal);

		render(<Probe />);
		expect((await screen.findByTestId('trap-active')).textContent).toBe(
			'false'
		);

		act(() => {
			muiModal.remove();
		});

		await waitFor(() =>
			expect(screen.getByTestId('trap-active').textContent).toBe('true')
		);
	});

	it('activates the trap only when Overlay wants one and no foreign modal is open', () => {
		expect(shouldActivateOverlayFocusTrap(true, false)).toBe(true);
		expect(shouldActivateOverlayFocusTrap(true, true)).toBe(false);
		expect(shouldActivateOverlayFocusTrap(false, false)).toBe(false);
	});
});

describe('mutationsMayAffectForeignModal (#1326)', () => {
	const childList = (added: Node[], removed: Node[] = []) =>
		({
			type: 'childList',
			target: document.body,
			addedNodes: added,
			removedNodes: removed
		}) as unknown as MutationRecord;

	it('ignores DOM changes that cannot open or close a MUI modal', () => {
		const message = document.createElement('div');
		message.className = 'messageItem';
		const classChange = {
			type: 'attributes',
			target: message
		} as unknown as MutationRecord;

		expect(
			mutationsMayAffectForeignModal([
				childList([message, document.createTextNode('hi')]),
				classChange
			])
		).toBe(false);
	});

	it('reacts to a modal root being added, removed or re-classed', () => {
		const root = document.createElement('div');
		root.className = 'MuiModal-root';
		const portal = document.createElement('div');
		portal.appendChild(root.cloneNode());

		expect(mutationsMayAffectForeignModal([childList([root])])).toBe(true);
		expect(mutationsMayAffectForeignModal([childList([], [root])])).toBe(
			true
		);
		expect(mutationsMayAffectForeignModal([childList([portal])])).toBe(
			true
		);
		expect(
			mutationsMayAffectForeignModal([
				{
					type: 'attributes',
					target: root
				} as unknown as MutationRecord
			])
		).toBe(true);
	});
});
