import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { MenuPortal, useAnchoredMenuLayout } from './anchoredMenu';
import { resolveListboxKey } from './listboxKeyboard';

/**
 * Option list attached to a settings row (Figma 8482-30552, "Interval
 * konfigurieren"). Shares the anchored-menu layer with the person and topic
 * menus, so it floats above the card instead of being clipped by it.
 */

export interface RowMenuOption {
	value: string;
	label: string;
}

interface RowMenuProps {
	options: RowMenuOption[];
	value: string;
	onSelect: (value: string) => void;
	anchorRef: React.RefObject<HTMLElement>;
	onClose: () => void;
	labelledBy?: string;
	/** Accessible name when no element labels the menu (#1338). */
	label?: string;
	/** Free-form content instead of an option list (e.g. the calendar). */
	children?: React.ReactNode;
	preferredHeight?: number;
	/** Portal target inside a modal surface; default the body. */
	container?: Element | null;
}

const DEFAULT_MENU_HEIGHT = 320;
const FOCUSABLE =
	'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/*
 * The menu moves focus into itself by script, and browsers may draw a focus
 * ring for that even after a tap. Remember how the author last interacted,
 * so the ring only appears for keyboard use.
 */
let lastInputWasKeyboard = false;
if (typeof document !== 'undefined') {
	document.addEventListener(
		'keydown',
		() => {
			lastInputWasKeyboard = true;
		},
		true
	);
	document.addEventListener(
		'pointerdown',
		() => {
			lastInputWasKeyboard = false;
		},
		true
	);
}

export const RowMenu = ({
	options,
	value,
	onSelect,
	anchorRef,
	onClose,
	labelledBy,
	label,
	children,
	preferredHeight = DEFAULT_MENU_HEIGHT,
	container
}: RowMenuProps) => {
	const menuRef = useRef<HTMLDivElement | null>(null);
	const [keyboardUse, setKeyboardUse] = useState(lastInputWasKeyboard);
	const { direction, style } = useAnchoredMenuLayout(
		anchorRef,
		preferredHeight,
		options.length
	);

	useEffect(() => {
		const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
			const target = event.target as Node | null;
			if (
				target &&
				!menuRef.current?.contains(target) &&
				!anchorRef.current?.contains(target)
			) {
				onClose();
			}
		};
		document.addEventListener('mousedown', handleOutsidePointer);
		document.addEventListener('touchstart', handleOutsidePointer);
		return () => {
			document.removeEventListener('mousedown', handleOutsidePointer);
			document.removeEventListener('touchstart', handleOutsidePointer);
		};
	}, [anchorRef, onClose]);

	const optionButtons = () =>
		Array.from(
			menuRef.current?.querySelectorAll<HTMLButtonElement>(
				'button[role="option"]'
			) ?? []
		);

	/*
	 * The menu mounts hidden until it is measured, and a hidden button cannot
	 * take focus; so focus the chosen option (else the first) once the menu is
	 * visible.
	 */
	const focusedRef = useRef(false);
	useEffect(() => {
		if (focusedRef.current || style.visibility === 'hidden') {
			return;
		}
		const buttons = optionButtons();
		const target =
			buttons.find(
				(button) => button.getAttribute('aria-selected') === 'true'
			) ??
			buttons[0] ??
			// Free-form content (the calendar): its chosen day, else the
			// first control, so the keyboard works inside and Escape closes
			// only this menu (review on #2612).
			menuRef.current?.querySelector<HTMLElement>(
				'[aria-selected="true"]:not(:disabled)'
			) ??
			menuRef.current?.querySelector<HTMLElement>(FOCUSABLE);
		if (target) {
			target.focus();
			focusedRef.current = true;
		}
	}, [style]);

	/* Focus that was inside the menu goes back to the trigger when the menu
	   closes (a day picked, a click outside), not to the page. */
	useEffect(() => {
		const menu = menuRef.current;
		const anchor = anchorRef.current;
		return () => {
			const active = document.activeElement;
			if (
				menu &&
				(menu.contains(active) || active === document.body) &&
				focusedRef.current
			) {
				anchor?.querySelector<HTMLButtonElement>('button')?.focus();
			}
		};
	}, [anchorRef]);

	const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		setKeyboardUse(true);
		const buttons = optionButtons();
		const currentIndex = buttons.findIndex(
			(button) => button === document.activeElement
		);
		const result = resolveListboxKey(
			event.key,
			currentIndex,
			buttons.length
		);
		if (result === null) {
			return;
		}
		event.preventDefault();
		if (result === 'close') {
			// Escape closes only the menu, not a dialog or popover around it.
			event.stopPropagation();
			onClose();
			(
				anchorRef.current?.querySelector('button') as HTMLButtonElement
			)?.focus();
			return;
		}
		buttons[result]?.focus();
	};

	return (
		<MenuPortal container={container}>
			<div
				ref={menuRef}
				className={`rowMenu rowMenu--${direction}${
					keyboardUse ? ' rowMenu--keyboard' : ''
				}`}
				style={style}
				role={children ? 'dialog' : 'listbox'}
				aria-labelledby={labelledBy}
				aria-label={labelledBy ? undefined : label}
				onKeyDown={handleKeyDown}
			>
				{children ??
					options.map((option) => (
						<button
							key={option.value}
							type="button"
							role="option"
							aria-selected={option.value === value}
							className="rowMenu__option"
							onClick={() => onSelect(option.value)}
						>
							{option.label}
						</button>
					))}
			</div>
		</MenuPortal>
	);
};
