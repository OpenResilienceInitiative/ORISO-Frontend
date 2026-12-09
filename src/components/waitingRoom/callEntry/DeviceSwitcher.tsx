import * as React from 'react';
import { useEffect, useRef } from 'react';
import { Box, ButtonBase } from '@mui/material';
import VideocamRoundedIcon from '@mui/icons-material/VideocamRounded';
import VideocamOffRoundedIcon from '@mui/icons-material/VideocamOffRounded';
import MicRoundedIcon from '@mui/icons-material/MicRounded';
import MicOffRoundedIcon from '@mui/icons-material/MicOffRounded';
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import {
	registrationMd3,
	registrationMotion
} from '../../registration/registrationDesign/registrationDesign';
import { DevicePicker } from './DevicePicker';
import {
	CallDeviceKind,
	CallDevices,
	CallDeviceSelection
} from './callEntryTypes';

const ICON_ON: Record<CallDeviceKind, React.ReactNode> = {
	camera: <VideocamRoundedIcon />,
	microphone: <MicRoundedIcon />,
	speaker: <VolumeUpRoundedIcon />
};
const ICON_OFF: Partial<Record<CallDeviceKind, React.ReactNode>> = {
	camera: <VideocamOffRoundedIcon />,
	microphone: <MicOffRoundedIcon />
};

/** The closed kinds' size: a round tap target. */
const CLOSED = 44;

export interface DeviceSwitcherProps {
	kinds: CallDeviceKind[];
	/** Already translated, e.g. "Mikrofon". */
	kindLabels: Record<CallDeviceKind, string>;
	devices: CallDevices;
	selection: CallDeviceSelection;
	onSelect: (kind: CallDeviceKind, id: string) => void;
	/** The kind that is open: icon, device name and its list. */
	active: CallDeviceKind;
	onActiveChange: (kind: CallDeviceKind) => void;
	/** Switched off at the preview (camera, microphone): crossed icon. */
	off?: Partial<Record<CallDeviceKind, boolean>>;
	/**
	 * Checked and working (the microphone was heard, the test tone was
	 * heard): a small check on the kind's button, so no card has to say it
	 * again (Frank, 2026-12-07).
	 */
	done?: Partial<Record<CallDeviceKind, boolean>>;
	/** Under the row while `active` is open, e.g. the speaker's test tone. */
	extra?: Partial<Record<CallDeviceKind, React.ReactNode>>;
	/** Names the group for screen readers, e.g. "Geräte". */
	label: string;
}

/**
 * Camera, microphone and speaker in one row (Frank, 2026-12-05): one kind is
 * open and shows its device with the list a tap away, the others are round
 * icons. A tap on an icon opens that kind instead. The speaker's test tone
 * appears only while the speaker is open, so it needs no row of its own.
 */
export const DeviceSwitcher = ({
	kinds,
	kindLabels,
	devices,
	selection,
	onSelect,
	active,
	onActiveChange,
	off = {},
	done = {},
	extra = {},
	label
}: DeviceSwitcherProps) => {
	const openKind = kinds.includes(active) ? active : kinds[0];
	/* The pressed switch is replaced by the picker, which would drop a
	   keyboard user's focus to the page (#2842 review). Hand it to the
	   picker, or to the open kind when a single device leaves nothing to
	   choose. */
	const rowRef = useRef<HTMLFieldSetElement>(null);
	/* The kind a switch press asked for: focus moves only when that kind is
	   the one that opened, never on a later, unrelated change. */
	const focusOpened = useRef<CallDeviceKind | null>(null);
	useEffect(() => {
		const pressed = focusOpened.current;
		focusOpened.current = null;
		if (pressed !== openKind) return;
		const opened = rowRef.current?.querySelector<HTMLElement>(
			`[data-kind="${openKind}"]`
		);
		const target =
			opened?.querySelector<HTMLElement>('button:not([disabled])') ??
			opened;
		target?.focus();
	}, [openKind]);
	return (
		<Box data-testid="call-entry-device-switcher" data-active={openKind}>
			<Box
				component="fieldset"
				ref={rowRef}
				aria-label={label}
				data-testid="call-entry-device-pickers"
				sx={{
					display: 'flex',
					alignItems: 'center',
					gap: 1,
					m: 0,
					p: 0,
					border: 0,
					minWidth: 0
				}}
			>
				{kinds.map((kind) => {
					const open = kind === openKind;
					const list = devices[kind];
					const selected =
						list.find((device) => device.id === selection[kind]) ??
						list[0];
					return (
						<Box
							key={kind}
							data-kind={kind}
							data-open={open || undefined}
							{...(open && list.length < 2
								? {
										'role': 'group',
										'aria-label': `${kindLabels[kind]}: ${
											selected?.label ?? kindLabels[kind]
										}`,
										'tabIndex': -1
									}
								: {})}
							data-done={done[kind] || undefined}
							sx={{
								'position': 'relative',
								'&:focus-visible': {
									outline: `3px solid ${registrationMd3.outline}`,
									outlineOffset: 2,
									borderRadius: '22px'
								},
								'display': 'flex',
								'minWidth': 0,
								'flex': open ? '1 1 0' : `0 0 ${CLOSED}px`,
								'transition': `flex ${registrationMotion.standard} ${registrationMotion.easeOut}`,
								'@media (prefers-reduced-motion: reduce)': {
									transition: 'none'
								}
							}}
						>
							{open ? (
								<DevicePicker
									kind={kind}
									kindLabel={kindLabels[kind]}
									devices={list}
									selectedId={selection[kind]}
									onSelect={(id) => onSelect(kind, id)}
									icon={
										off[kind] ? ICON_OFF[kind] : undefined
									}
									open
								/>
							) : (
								<ButtonBase
									aria-label={`${kindLabels[kind]}: ${
										selected?.label ?? kindLabels[kind]
									}`}
									aria-expanded={false}
									onClick={() => {
										focusOpened.current = kind;
										onActiveChange(kind);
									}}
									data-testid={`device-switch-${kind}`}
									sx={{
										'width': CLOSED,
										'height': CLOSED,
										'flexShrink': 0,
										'borderRadius': '50%',
										'border': `1px solid ${registrationMd3.outline}`,
										'color': off[kind]
											? registrationMd3.onSurfaceVariant
											: registrationMd3.primaryText,
										'& svg': { fontSize: 20 },
										'&:hover': {
											backgroundColor:
												registrationMd3.surfaceContainerHigh
										},
										'&:focus-visible': {
											outline: `3px solid ${registrationMd3.outline}`,
											outlineOffset: 2
										}
									}}
								>
									{(off[kind] && ICON_OFF[kind]) ||
										ICON_ON[kind]}
								</ButtonBase>
							)}
							{done[kind] && !off[kind] && (
								<Box
									aria-hidden
									data-testid={`device-done-${kind}`}
									sx={{
										'position': 'absolute',
										'top': -4,
										'left': open ? 30 : 28,
										'width': 18,
										'height': 18,
										'borderRadius': '50%',
										'display': 'flex',
										'alignItems': 'center',
										'justifyContent': 'center',
										'bgcolor': registrationMd3.primary,
										'color': registrationMd3.onPrimary,
										'boxShadow': `0 0 0 2px ${registrationMd3.surface}`,
										'pointerEvents': 'none',
										'& svg': { fontSize: 13 }
									}}
								>
									<CheckRoundedIcon />
								</Box>
							)}
						</Box>
					);
				})}
			</Box>
			{extra[openKind]}
		</Box>
	);
};
