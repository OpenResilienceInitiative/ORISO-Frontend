import * as React from 'react';
import clsx from 'clsx';
import { ConsultantSearchLoader } from './ConsultantSearchLoader';
import addIcon from '../../resources/img/icons/chatroom/add_icon.svg';
import internalConversationIcon from '../../resources/img/icons/chatroom/internal_conversation_200.svg';
import liveConversationIcon from '../../resources/img/icons/chatroom/live_conv_type_200.svg';
import mailConversationIcon from '../../resources/img/icons/chatroom/mail_conv_type_200.svg';

export type ChatroomConversationIconType =
	| 'internal'
	| 'live'
	| 'nearby'
	| 'waiting'
	| 'inquiry';

interface ChatroomMainInteractionIconProps {
	addLabel?: string;
	/** The disabled "+" also shows `addLabel` on hover; false names it for screen readers only. */
	addTooltip?: boolean;
	/**
	 * The answer whether "+" can act is still loading: keep the active look
	 * (no grey flash on every conversation switch) but do nothing yet.
	 */
	addPending?: boolean;
	className?: string;
	onAddClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
	/** The "+" opens a menu: its open state for `aria-expanded`. */
	addExpanded?: boolean;
	/** The desktop "+" menu includes the case handover action. */
	handoverAvailable?: boolean;
	showAddIcon?: boolean;
	type: ChatroomConversationIconType;
	/**
	 * FE#1115: no counsellor has accepted yet, so the magnet sweeps. Same drawing
	 * either way, so nothing in the row moves when the search ends.
	 */
	isSearching?: boolean;
	/** Read out while `isSearching`; the glyph itself is decoration. */
	searchingLabel?: string;
}

const conversationIconSources: Partial<
	Record<ChatroomConversationIconType, string>
> = {
	internal: internalConversationIcon,
	live: liveConversationIcon,
	nearby: mailConversationIcon
};

export const ChatroomMainInteractionIcon = ({
	addLabel,
	addTooltip = true,
	addPending = false,
	addExpanded,
	handoverAvailable = false,
	className,
	onAddClick,
	showAddIcon = false,
	type,
	isSearching = false,
	searchingLabel
}: ChatroomMainInteractionIconProps) => {
	const addContent = (
		<span
			className="chatroomMainInteractionIcon__addContent"
			data-tour-target={
				handoverAvailable && !addPending && onAddClick
					? 'case-handover-offer-trigger'
					: undefined
			}
		>
			{/* A mask, not an <img>: the glyph takes the fill's `on-` ink, so
			    it stays dark on the light dark-mode fill (FE#1134). */}
			<span
				className="chatroomMainInteractionIcon__addImage"
				aria-hidden="true"
				style={
					// SAFETY: React's style type has no slot for custom properties;
					// the variable only carries the bundled icon's URL to the mask.
					{
						'--chatroom-add-icon-url': `url("${addIcon}")`
					} as React.CSSProperties
				}
			/>
		</span>
	);
	const iconSource = conversationIconSources[type];

	return (
		<span
			className={clsx(
				'chatroomMainInteractionIcon',
				`chatroomMainInteractionIcon--${type}`,
				showAddIcon && 'chatroomMainInteractionIcon--withAdd',
				isSearching && 'chatroomMainInteractionIcon--searching',
				// Hovering the capsule replays the magnet's search gesture.
				isSearching && 'consultantSearchLoaderHost',
				className
			)}
		>
			{showAddIcon &&
				(addPending ? (
					<button
						type="button"
						className="chatroomMainInteractionIcon__add chatroomMainInteractionIcon__add--pending"
						aria-label={addLabel}
						aria-disabled="true"
						aria-busy="true"
					>
						{addContent}
					</button>
				) : onAddClick ? (
					<button
						type="button"
						className="chatroomMainInteractionIcon__add chatroomMainInteractionIcon__add--interactive"
						aria-label={addLabel}
						data-tour-target="session-supervisor-add"
						aria-haspopup={
							addExpanded === undefined ? undefined : 'menu'
						}
						aria-expanded={addExpanded}
						onClick={onAddClick}
					>
						{addContent}
					</button>
				) : (
					/* FE#513: never a dead decorative element — a real
					   disabled button with an honest tooltip. */
					<button
						type="button"
						className="chatroomMainInteractionIcon__add chatroomMainInteractionIcon__add--disabled"
						aria-label={addLabel}
						title={addTooltip ? addLabel : undefined}
						disabled
					>
						{addContent}
					</button>
				))}
			{isSearching && searchingLabel && (
				<span role="status" className="sr-only">
					{searchingLabel}
				</span>
			)}
			<span
				className="chatroomMainInteractionIcon__type"
				aria-hidden="true"
			>
				{iconSource && (
					<span
						className="chatroomMainInteractionIcon__typeMask"
						style={
							// SAFETY: React's style type has no slot for custom properties;
							// the variable only carries the type icon's URL to the mask.
							{
								'--chatroom-main-icon-url': `url("${iconSource}")`
							} as React.CSSProperties
						}
					/>
				)}
				{/* The enquiry glyph is the magnet itself, so the capsule never
				    holds two versions of one object. */}
				{!iconSource && type === 'inquiry' && (
					<ConsultantSearchLoader animated={isSearching} />
				)}
				{!iconSource && type !== 'inquiry' && (
					<span className="chatroomMainInteractionIcon__typeGenerated" />
				)}
			</span>
		</span>
	);
};
