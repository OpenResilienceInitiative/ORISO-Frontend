/**
 * − and + step through a list of options; a click on the field opens all of
 * them as a list (#2252, the direct invitation's validity). Shared since
 * B14, where the counsellor picks how long to "Störungen verhindern"
 * (Frank, 8 Dec 2026: "Plus und Minus und dazwischen eine Liste").
 * Presentational and controlled.
 *
 * With `custom`, the list ends in a number field: what is typed there is
 * taken as a value of its own ("was da eine Zahl ist, sind Minuten").
 */
import * as React from 'react';
import { useId, useRef, useState } from 'react';
import { Button, IconButton, MenuItem, MenuList, Popover } from '@mui/material';
import { OrisoTextField } from '../form/OrisoTextField';
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import './optionStepper.styles.scss';

export interface OptionStepperProps<T> {
	label: string;
	hint?: string;
	value: T;
	options: readonly T[];
	format: (option: T) => string;
	/** The neighbouring value in `direction`, or `value` at an end. */
	step: (value: T, direction: 'up' | 'down') => T;
	lessLabel: string;
	moreLabel: string;
	onChange: (value: T) => void;
	disabled?: boolean;
	/** A typed entry at the end of the list. */
	custom?: { label: string; parse: (text: string) => T | null };
	/** The list opens over a ringing call, which lies above every dialog. */
	aboveCalls?: boolean;
	/** For a test or story to find the field. */
	fieldTestId?: string;
}

export const OptionStepper = <T,>({
	label,
	hint,
	value,
	options,
	format,
	step,
	lessLabel,
	moreLabel,
	onChange,
	disabled = false,
	custom,
	aboveCalls = false,
	fieldTestId
}: OptionStepperProps<T>) => {
	const id = useId();
	const fieldRef = useRef<HTMLButtonElement>(null);
	const listRef = useRef<HTMLUListElement>(null);
	const customRef = useRef<HTMLInputElement>(null);
	const rootRef = useRef<HTMLDivElement>(null);
	const cancelled = useRef(false);
	const backToList = useRef(false);
	const [open, setOpen] = useState(false);
	const [typed, setTyped] = useState('');
	const lower = step(value, 'down');
	const higher = step(value, 'up');
	/* A valid typed value is taken; an empty or invalid one is ignored. */
	const commitTyped = () => {
		const parsed = custom && typed ? custom.parse(typed) : null;
		if (parsed !== null) take(parsed);
	};
	const take = (next: T) => {
		onChange(next);
		setTyped('');
		setOpen(false);
	};

	return (
		<div className="optionStepper" ref={rootRef}>
			<span id={`${id}-label`} className="optionStepper__label">
				{label}
			</span>
			<div className="optionStepper__row">
				<IconButton
					className="optionStepper__step"
					aria-label={lessLabel}
					disabled={disabled || lower === value}
					onClick={() => onChange(lower)}
				>
					<RemoveIcon aria-hidden />
				</IconButton>
				<Button
					ref={fieldRef}
					variant="outlined"
					color="inherit"
					className="optionStepper__field"
					/* A list and a text field: a small dialog, not a bare listbox. */
					aria-haspopup="dialog"
					aria-expanded={open}
					aria-labelledby={`${id}-label ${id}-value`}
					disabled={disabled}
					onClick={() => {
						// A fresh popup: no dismissal from last time is pending.
						cancelled.current = false;
						backToList.current = false;
						setOpen(true);
					}}
					endIcon={<ExpandMoreIcon aria-hidden fontSize="small" />}
				>
					<span id={`${id}-value`} data-testid={fieldTestId}>
						{format(value)}
					</span>
				</Button>
				<IconButton
					className="optionStepper__step"
					aria-label={moreLabel}
					disabled={disabled || higher === value}
					onClick={() => onChange(higher)}
				>
					<AddIcon aria-hidden />
				</IconButton>
			</div>
			{hint && <span className="optionStepper__hint">{hint}</span>}
			{/* The list and, under it, the typed entry: a text field is no
			    option, so it sits outside the listbox (a11y). */}
			<Popover
				open={open}
				anchorEl={fieldRef.current}
				/* One above `--call-incoming-z` (callStates.scss). */
				sx={aboveCalls ? { zIndex: 2147483001 } : undefined}
				/* Dismissed (backdrop, Escape on the list): typed minutes go
				   too, so they cannot come back on the next open (CodeRabbit). */
				onClose={() => {
					cancelled.current = true;
					setTyped('');
					setOpen(false);
				}}
				/* Tab from the list goes to the typed minutes when there are
				   any; otherwise, as in the old Menu, the popup closes and the
				   focus is back on the field (Codex review, 9 Dec 2026). */
				onKeyDown={(event) => {
					if (event.key !== 'Tab') return;
					event.preventDefault();
					if (!event.shiftKey && customRef.current) {
						customRef.current.focus();
						return;
					}
					// Leaving the popup: typed minutes go, as on Escape.
					setTyped('');
					setOpen(false);
				}}
				anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
				slotProps={{
					paper: {
						'className': 'optionStepper__menu',
						// aria-haspopup="dialog" on the field: a named dialog.
						'role': 'dialog',
						'aria-labelledby': `${id}-label`
					}
				}}
			>
				{/* A styled listbox with a typed entry beside it: a native
				    select cannot do that (same pattern as ComposerFormatMenus). */}
				<MenuList
					ref={listRef}
					// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
					role="listbox"
					aria-labelledby={`${id}-label`}
					autoFocusItem={open}
				>
					{options.map((option) => (
						<MenuItem
							key={String(option)}
							role="option"
							aria-selected={option === value}
							selected={option === value}
							onClick={() => take(option)}
						>
							{format(option)}
						</MenuItem>
					))}
				</MenuList>
				{custom && (
					<div className="optionStepper__custom">
						<OrisoTextField
							size="small"
							type="number"
							label={custom.label}
							value={typed}
							inputRef={customRef}
							inputProps={{
								'min': 1,
								'aria-label': custom.label
							}}
							onChange={(event) => setTyped(event.target.value)}
							/* The list must not take the keys as a search. */
							onKeyDown={(event) => {
								/* Escape cancels what was typed and closes. */
								if (event.key === 'Escape') {
									cancelled.current = true;
									setTyped('');
									setOpen(false);
									return;
								}
								event.stopPropagation();
								if (event.key === 'Tab') {
									event.preventDefault();
									if (event.shiftKey) {
										/* Back to the list, on the chosen value —
										   or the first one when the value was
										   typed — without taking the typed
										   minutes (review, 9 Dec 2026). */
										backToList.current = true;
										(
											listRef.current?.querySelector<HTMLElement>(
												'[aria-selected="true"]'
											) ??
											listRef.current?.querySelector<HTMLElement>(
												'[role="option"]'
											)
										)?.focus();
										return;
									}
									commitTyped();
									setOpen(false);
									return;
								}
								if (event.key === 'Enter') {
									/* Else the same Enter clicks the field button
									   the focus returns to, and the popup opens
									   again. */
									event.preventDefault();
									commitTyped();
								}
							}}
							/* A typed value counts when focus moves on inside the
							   popup or the stepper — not when the popup is
							   dismissed (backdrop, Escape). */
							onBlur={(event) => {
								if (cancelled.current || backToList.current) {
									cancelled.current = false;
									backToList.current = false;
									return;
								}
								// The element taking the focus; `null` for a backdrop.
								const next = event.relatedTarget;
								const inside =
									next !== null &&
									(rootRef.current?.contains(next) === true ||
										event.currentTarget
											.closest('.optionStepper__menu')
											?.contains(next) === true);
								if (inside) commitTyped();
							}}
						/>
					</div>
				)}
			</Popover>
		</div>
	);
};
