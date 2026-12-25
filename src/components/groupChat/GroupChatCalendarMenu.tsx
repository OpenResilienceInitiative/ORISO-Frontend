import '../../features/menu-effects/menuEffects.scss';
import { useMenuEffects } from '../../features/menu-effects/useMenuEffects';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
	Alert,
	Box,
	Button,
	Popover,
	Fade,
	IconButton,
	Tooltip,
	TextField,
	Typography
} from '@mui/material';
import {
	ChatMenuDropdownItem,
	ChatMenuDropdownDivider
} from '../chatMenuDropdown/ChatMenuDropdown';
import { useChatMenuPosition } from '../chatMenuDropdown/useChatMenuPosition';
import { CopyIcon } from '../../resources/img/icons';
import googleCalendarIcon from '../../resources/img/icons/googlecalendar.svg';
import outlookCalendarIcon from '../../resources/img/icons/outlook-calendar.svg';
import icsIcon from '../../resources/img/icons/download.svg';
import { useTranslation } from 'react-i18next';
import {
	buildNeutralGroupChatCalendar,
	downloadNeutralGroupChatIcs,
	openNeutralIcs,
	type GroupChatSeries
} from './groupChatCalendar';

interface GroupChatCalendarMenuProps {
	start: Date;
	durationMinutes: number;
	eventId: string | number;
	/** The dates left of the series from `start` on, instead of this one. */
	series?: GroupChatSeries;
}

interface GroupChatCalendarPopoverProps extends GroupChatCalendarMenuProps {
	/**
	 * #2733: a 1:1 appointment is for the person's own calendar, not for a
	 * website: its own hint, and the download named for Apple's calendar.
	 */
	variant?: 'group' | 'appointment';
	anchorEl: HTMLElement | null;
	onClose: () => void;
	triggerId?: string;
	id?: string;
}

export const GroupChatCalendarPopover = ({
	start,
	durationMinutes,
	eventId,
	series,
	variant = 'group',
	anchorEl: anchor,
	onClose: closeMenu,
	triggerId,
	id: menuId
}: GroupChatCalendarPopoverProps) => {
	const { enabled, motionEnabled } = useMenuEffects();
	const { t: translate } = useTranslation();
	const anchorRef = useRef<HTMLElement | null>(anchor);
	anchorRef.current = anchor;
	const menuRef = useRef<HTMLDivElement>(null);
	const titleInputRef = useRef<HTMLInputElement>(null);
	const menuStyle = useChatMenuPosition({
		open: Boolean(anchor),
		anchorRef,
		menuRef,
		width: 360
	});
	useEffect(() => {
		// The portalled paper is hidden until its anchor has been measured.
		if (anchor && menuStyle.visibility === 'visible')
			titleInputRef.current?.focus();
	}, [anchor, menuStyle.visibility]);

	const [copyState, setCopyState] = useState<
		'pending' | 'success' | 'error' | null
	>(null);
	// A title edit or reopening makes a pending copy stale; its result is dropped.
	const copyAction = useRef(0);
	const resetCopy = () => {
		copyAction.current += 1;
		setCopyState(null);
	};
	useEffect(resetCopy, [anchor]);
	const copyLink = async (url: string) => {
		const action = ++copyAction.current;
		setCopyState('pending');
		let result: 'success' | 'error' = 'success';
		try {
			await navigator.clipboard.writeText(url);
		} catch {
			result = 'error';
		}
		if (action === copyAction.current) setCopyState(result);
	};
	const defaultTitle = translate('groupChat.calendar.defaultTitle');
	const [title, setTitle] = useState(() => defaultTitle);
	const titleEdited = useRef(false);
	useEffect(() => {
		if (!titleEdited.current) {
			setTitle(defaultTitle);
		}
	}, [defaultTitle]);
	const calendar = useMemo(
		() =>
			buildNeutralGroupChatCalendar({
				start,
				durationMinutes,
				title,
				defaultTitle,
				eventId,
				series
			}),
		[defaultTitle, durationMinutes, eventId, series, start, title]
	);

	return (
		<>
			<Popover
				anchorReference="none"
				TransitionComponent={Fade}
				transitionDuration={motionEnabled ? 160 : 0}
				BackdropProps={{
					invisible: !enabled,
					className: enabled ? 'orisoMenuBackdrop' : undefined
				}}
				PaperProps={{
					'ref': menuRef,
					'id': menuId,
					'role': 'dialog',
					'aria-labelledby': triggerId,
					// GroupWaitingRoom opens the popover without a trigger id.
					'aria-label': triggerId
						? undefined
						: translate('groupChat.calendar.add'),
					'className': 'chatMenuDropdown',
					'style': menuStyle,
					'sx': { width: 360 }
				}}
				anchorEl={anchor}
				open={Boolean(anchor)}
				onClose={closeMenu}
			>
				<Box sx={{ padding: 1 }}>
					<TextField
						inputRef={titleInputRef}
						label={translate('groupChat.calendar.titleLabel')}
						value={title}
						onChange={(event) => {
							titleEdited.current = true;
							setTitle(event.target.value);
							resetCopy();
						}}
						onKeyDown={(event) => {
							if (event.key !== 'Escape') {
								event.stopPropagation();
							}
						}}
						size="small"
						fullWidth
					/>
				</Box>
				<ChatMenuDropdownItem
					icon={<img src={icsIcon} alt="" width={20} height={20} />}
					title={translate(
						variant === 'appointment'
							? 'groupChat.calendar.downloadApple'
							: 'groupChat.calendar.download'
					)}
					onClick={() => {
						if (variant === 'appointment') {
							openNeutralIcs(calendar.ics);
						} else {
							downloadNeutralGroupChatIcs(calendar.ics);
						}
						closeMenu();
					}}
				/>
				<ChatMenuDropdownDivider />
				<Box sx={{ px: 1, pb: 1 }}>
					<Typography variant="body2" color="text.secondary">
						{translate(
							variant === 'appointment'
								? 'groupChat.calendar.privateHint'
								: series
									? 'groupChat.calendar.shareHintSeries'
									: 'groupChat.calendar.shareHint'
						)}
					</Typography>
				</Box>
				{(
					[
						[
							'google',
							googleCalendarIcon,
							calendar.googleUrl,
							'copyGoogle'
						],
						[
							'outlook',
							outlookCalendarIcon,
							calendar.outlookUrl,
							'copyOutlook'
						]
					] as const
				)
					// A series has no Outlook web link (see the builder).
					.flatMap(([provider, icon, url, copyLabel]) =>
						url ? [[provider, icon, url, copyLabel] as const] : []
					)
					.map(([provider, icon, url, copyLabel]) => (
						<Box
							key={provider}
							sx={{
								'display': 'flex',
								'alignItems': 'center',
								'gap': 0.5,
								/* The shared menu row is full width and never
								   shrinks; beside the copy button it must, or
								   the copy button is pushed out of the menu
								   (Frank, 2026-11-12: icons cut off). */
								'& > .chatMenuDropdown__item': {
									flex: '1 1 auto',
									minWidth: 0,
									width: 'auto'
								}
							}}
						>
							<ChatMenuDropdownItem
								as="a"
								href={url}
								target="_blank"
								rel="noreferrer"
								onClick={closeMenu}
								icon={
									<img
										src={icon}
										alt=""
										width={20}
										height={20}
									/>
								}
								title={translate(
									`groupChat.calendar.${provider}`
								)}
							/>
							<Tooltip
								title={translate(
									`groupChat.calendar.${copyLabel}`
								)}
							>
								<span>
									<IconButton
										aria-label={translate(
											`groupChat.calendar.${copyLabel}`
										)}
										disabled={copyState === 'pending'}
										onClick={() => void copyLink(url)}
										sx={{
											'width': 44,
											'height': 44,
											'& svg': { width: 20, height: 20 }
										}}
									>
										<CopyIcon />
									</IconButton>
								</span>
							</Tooltip>
						</Box>
					))}
				{(copyState === 'success' || copyState === 'error') && (
					<Box sx={{ px: 1, py: 1 }}>
						<Alert
							severity={
								copyState === 'success' ? 'success' : 'error'
							}
							role={copyState === 'success' ? 'status' : 'alert'}
						>
							{translate(
								copyState === 'success'
									? 'groupChat.calendar.linkCopied'
									: 'groupChat.calendar.copyError'
							)}
						</Alert>
					</Box>
				)}
			</Popover>
		</>
	);
};

export const GroupChatCalendarMenu = (props: GroupChatCalendarMenuProps) => {
	const { t: translate } = useTranslation();
	const instanceId = useId().replace(/:/g, '');
	const triggerId = `${instanceId}-group-chat-calendar-trigger`;
	const menuId = `${instanceId}-group-chat-calendar-menu`;
	const [anchor, setAnchor] = useState<HTMLElement | null>(null);
	return (
		<>
			<Button
				id={triggerId}
				variant="outlined"
				onClick={(event) => {
					setAnchor(event.currentTarget);
				}}
				sx={{ minHeight: 44, textTransform: 'none' }}
				aria-haspopup="dialog"
				aria-expanded={Boolean(anchor)}
				aria-controls={anchor ? menuId : undefined}
			>
				{translate('groupChat.calendar.add')}
			</Button>

			<GroupChatCalendarPopover
				{...props}
				id={menuId}
				triggerId={triggerId}
				anchorEl={anchor}
				onClose={() => setAnchor(null)}
			/>
		</>
	);
};
