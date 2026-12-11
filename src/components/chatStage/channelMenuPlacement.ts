/**
 * Where the channel card opens and how tall it may be (review v6, T20).
 *
 * The card sits next to an anchor — below the panel header, above the FAB
 * — inside some bounds: the chat card / panel for an absolute FAB, the
 * viewport for a fixed one, the space above the docked composer for the
 * header. It takes the room on its preferred side; when that room is too
 * small it flips to the other side if that one is larger (FAB only — the
 * header card never opens over the title) and otherwise clamps, so the
 * row list scrolls inside instead of the card being cut or sliding
 * behind the composer. Pure numbers in one coordinate space; the hook
 * `useChannelMenuPlacement` measures the DOM and feeds it.
 *
 * T33: horizontally the card opens left-aligned with its trigger (the
 * "Supervision ⌄" tag under the hairline) and slides left only as far as
 * needed to end inside the bounds; wider than the bounds it starts at
 * their left edge. Hosts without a horizontal anchor (the FAB) get no
 * `left` and keep their CSS position.
 */
export type ChannelMenuSide = 'up' | 'down';

export interface ChannelMenuSpace {
	anchorTop: number;
	anchorBottom: number;
	boundsTop: number;
	boundsBottom: number;
	/** Natural (unclamped) height of the card. */
	needed: number;
	/** Space kept between anchor and card. Default 4 px. */
	gap?: number;
	prefer: ChannelMenuSide;
	/** May the card change side? Default true. */
	flip?: boolean;
	/** T33: left edge of the trigger the card aligns with. */
	anchorLeft?: number;
	boundsLeft?: number;
	boundsRight?: number;
	/** Natural width of the card. */
	neededWidth?: number;
}

export interface ChannelMenuPlacement {
	side: ChannelMenuSide;
	maxHeight: number;
	/** T33: the card's left edge (same space as the input); unset = CSS. */
	left?: number;
}

/** Header + separator + one and a half rows — below that the card is useless. */
export const CHANNEL_MENU_MIN_HEIGHT = 192;

export const CHANNEL_MENU_GAP = 4;

export const placeChannelMenu = ({
	anchorTop,
	anchorBottom,
	boundsTop,
	boundsBottom,
	needed,
	gap = CHANNEL_MENU_GAP,
	prefer,
	flip = true,
	anchorLeft,
	boundsLeft,
	boundsRight,
	neededWidth
}: ChannelMenuSpace): ChannelMenuPlacement => {
	const room: Record<ChannelMenuSide, number> = {
		up: Math.floor(anchorTop - boundsTop - gap),
		down: Math.floor(boundsBottom - anchorBottom - gap)
	};
	const other: ChannelMenuSide = prefer === 'up' ? 'down' : 'up';
	const side =
		flip && room[prefer] < needed && room[other] > room[prefer]
			? other
			: prefer;
	const placement: ChannelMenuPlacement = {
		side,
		maxHeight: Math.max(0, room[side])
	};
	if (
		anchorLeft !== undefined &&
		boundsLeft !== undefined &&
		boundsRight !== undefined &&
		neededWidth !== undefined
	) {
		placement.left = Math.max(
			boundsLeft,
			Math.min(anchorLeft, boundsRight - neededWidth)
		);
	}
	return placement;
};

/** Space between the room's details card and the channel list (SCSS twin). */
export const KIND_DETAILS_GAP = 8;

/**
 * The channel card always keeps room for its chrome and about two rows,
 * however long the reason above it wraps: the reason card gives way and
 * scrolls instead (CodeRabbit, PR #2847). `maxHeight` caps the whole card,
 * so the reservation counts its padding (14 + 22), header (20 + 22 + 12)
 * and divider (1 + 8) — 99 px, `chatMenuDropdown.styles.scss` — plus two
 * 48 px rows.
 */
const CHANNEL_MENU_CHROME_HEIGHT = 99;
const CHANNEL_MENU_ROW_HEIGHT = 48;
export const MIN_CHANNEL_LIST_HEIGHT =
	CHANNEL_MENU_CHROME_HEIGHT + 2 * CHANNEL_MENU_ROW_HEIGHT;

const reservedListHeight = (maxHeight: number): number =>
	Math.min(maxHeight, MIN_CHANNEL_LIST_HEIGHT);

/**
 * The header card stacks the room's details (supervision reason) above the
 * channel list: the list gets what is left of the room below the header,
 * so the whole stack still ends above the composer. Without details the
 * list keeps the full room.
 */
export const channelListMaxHeight = (
	maxHeight: number | undefined,
	detailsHeight: number
): number | undefined =>
	maxHeight === undefined || detailsHeight <= 0
		? maxHeight
		: Math.max(
				reservedListHeight(maxHeight),
				maxHeight - detailsHeight - KIND_DETAILS_GAP
			);

/**
 * The most the reason card may take: the room minus the list's reserved
 * rows and the gap when channels follow, else the whole room.
 */
export const kindDetailsMaxHeight = (
	maxHeight: number | undefined,
	hasChannelList: boolean
): number | undefined =>
	maxHeight === undefined
		? undefined
		: Math.max(
				0,
				hasChannelList
					? maxHeight -
							reservedListHeight(maxHeight) -
							KIND_DETAILS_GAP
					: maxHeight
			);

/**
 * The reason card's smallest readable height: its padding (12 + 12,
 * `sidePanel.styles.scss` `&__kindDetails`) and one 20 px line. Its
 * `border-box` height never drops below the padding, so a smaller budget
 * would push the stack behind the composer with the text cut away (code
 * review, PR #2847).
 */
export const KIND_DETAILS_MIN_HEIGHT = 12 + 12 + 20;

/**
 * Whether the reason card fits beside the channel list at all. On a very
 * short pane (phone, keyboard open) the list keeps its reserved rows and
 * the card steps aside until there is room for one line again.
 */
export const showsKindDetails = (
	maxHeight: number | undefined,
	hasChannelList: boolean
): boolean => {
	// Without channels the card is all the pennant opens: it always shows.
	if (!hasChannelList) {
		return true;
	}
	const budget = kindDetailsMaxHeight(maxHeight, hasChannelList);
	return budget === undefined || budget >= KIND_DETAILS_MIN_HEIGHT;
};
