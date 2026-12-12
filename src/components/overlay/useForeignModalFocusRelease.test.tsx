// @vitest-environment jsdom
import * as React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import FocusTrap from 'focus-trap-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FocusTrap as FocusTrapInstance } from 'focus-trap';
import { appFocusTrapStack } from '../../utils/appFocusTrapStack';
import { useForeignModalFocusRelease } from './useForeignMuiModalOpen';

/**
 * #1326, late-mount order: a MUI modal that appears after Overlay moves focus
 * into itself before Overlay re-renders with `active={false}`. These tests use
 * the real focus-trap and never re-render between the modal mounting and the
 * focus move, so they cover exactly that window.
 */
const Harness = ({ foreignModalOpen }: { foreignModalOpen: boolean }) => {
	const { trapOptions, containerRef } =
		useForeignModalFocusRelease(foreignModalOpen);
	return (
		<FocusTrap
			active
			focusTrapOptions={{
				...trapOptions,
				allowOutsideClick: true,
				// jsdom has no layout, so tabbable's visibility check would see nothing.
				tabbableOptions: { displayCheck: 'none' }
			}}
		>
			<div
				ref={(el) => {
					containerRef.current = el;
				}}
			>
				<button>Overlay action</button>
			</div>
		</FocusTrap>
	);
};

const mountForeignModal = () => {
	const root = document.createElement('div');
	root.className = 'MuiModal-root';
	const button = document.createElement('button');
	button.textContent = 'Recovery prompt action';
	root.appendChild(button);
	document.body.appendChild(root);
	return { root, button };
};

const mountOutsideButton = () => {
	const button = document.createElement('button');
	button.textContent = 'Outside';
	document.body.appendChild(button);
	return button;
};

const renderTrapped = async () => {
	const view = render(<Harness foreignModalOpen={false} />);
	const overlayButton = screen.getByText('Overlay action');
	await waitFor(() => expect(document.activeElement).toBe(overlayButton));
	return { ...view, overlayButton };
};

describe('useForeignModalFocusRelease (#1326)', () => {
	afterEach(() => {
		cleanup();
		document.body.innerHTML = '';
	});

	it('still pulls focus back from an ordinary element outside the overlay', async () => {
		const { overlayButton } = await renderTrapped();

		mountOutsideButton().focus();

		expect(document.activeElement).toBe(overlayButton);
	});

	it('lets a late-mounted MUI modal take focus before Overlay re-renders', async () => {
		await renderTrapped();

		// Mount and focus in one synchronous step, as MUI's focus effect does.
		const { button } = mountForeignModal();
		button.focus();

		expect(document.activeElement).toBe(button);
		expect(appFocusTrapStack[appFocusTrapStack.length - 1]?.paused).toBe(
			true
		);
	});

	it('resumes trapping once the foreign modal has closed', async () => {
		const { rerender, overlayButton } = await renderTrapped();
		const { root, button } = mountForeignModal();
		button.focus();
		rerender(<Harness foreignModalOpen />);

		root.remove();
		rerender(<Harness foreignModalOpen={false} />);

		overlayButton.focus();
		mountOutsideButton().focus();
		expect(document.activeElement).toBe(overlayButton);
	});
});

describe('useForeignModalFocusRelease trap reference', () => {
	afterEach(() => {
		cleanup();
		appFocusTrapStack.length = 0;
		document.body.innerHTML = '';
	});

	const fakeTrap = () => {
		const trap = { active: true, paused: false, pause: vi.fn() };
		trap.pause.mockImplementation(() => {
			trap.paused = true;
			return trap;
		});
		return trap as unknown as FocusTrapInstance & {
			pause: ReturnType<typeof vi.fn>;
		};
	};

	it('keeps the live trap when an older deactivation finishes late', () => {
		let options: ReturnType<
			typeof useForeignModalFocusRelease
		>['trapOptions'];
		const Probe = () => {
			options = useForeignModalFocusRelease(false).trapOptions;
			return null;
		};
		render(<Probe />);

		const oldTrap = fakeTrap();
		appFocusTrapStack.push(oldTrap);
		options!.onPostActivate();
		// The old trap leaves the stack; its post-deactivation is deferred.
		appFocusTrapStack.length = 0;
		const liveTrap = fakeTrap();
		appFocusTrapStack.push(liveTrap);
		options!.onPostActivate();
		// The deferred callback of the old trap arrives after the new activation.
		options!.onPostDeactivate();

		mountForeignModal().button.focus();

		expect(liveTrap.pause).toHaveBeenCalledTimes(1);
		expect(oldTrap.pause).not.toHaveBeenCalled();
	});
});
