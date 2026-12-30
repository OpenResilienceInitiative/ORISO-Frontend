import * as React from 'react';
import { ReactComponent as PlusSvg } from '../../resources/img/icons/plus.svg';
import { ReactComponent as CloseSvg } from '../../resources/img/icons/close.svg';
import { ReactComponent as CheckSvg } from '../../resources/img/icons/check.svg';
import { ReactComponent as ChevronLeftSvg } from '../../resources/img/icons/keyboard_arrow_left.svg';
import { ReactComponent as ChevronRightSvg } from '../../resources/img/icons/keyboard_arrow_right.svg';
import { ReactComponent as ChevronDownSvg } from '../../resources/img/icons/keyboard_arrow_down.svg';
import { ReactComponent as MaximizeSvg } from '../../resources/img/icons/maximize-content.svg';
import { ReactComponent as MinimizeSvg } from '../../resources/img/icons/minimize-content.svg';
import { ReactComponent as MoreSvg } from '../../resources/img/icons/stack-vertical.svg';
import { ReactComponent as ChatSvg } from '../../resources/img/icons/modality-chat.svg';
import { ReactComponent as CalendarSvg } from '../../resources/img/icons/calendar_outline.svg';
import { ReactComponent as TimeSvg } from '../../resources/img/icons/timeline-schedule.svg';
import { ReactComponent as CalendarCancelSvg } from '../../resources/img/icons/timeline-event-busy.svg';
import { ReactComponent as SyncSvg } from '../../resources/img/icons/schedule-repeat.svg';
import { ReactComponent as LinkSvg } from '../../resources/img/icons/url.svg';
import { ReactComponent as GroupsSvg } from '../../resources/img/icons/groups.svg';
import { ReactComponent as AlarmSvg } from '../../resources/img/icons/notification_audio.svg';
import { ReactComponent as JoinSvg } from '../../resources/img/icons/in.svg';
import { ReactComponent as DeleteSvg } from '../../resources/img/icons/trash.svg';
import { ReactComponent as EditSvg } from '../../resources/img/icons/pen-paper.svg';
import { ReactComponent as CopySvg } from '../../resources/img/icons/documents.svg';
import { ReactComponent as PersonSvg } from '../../resources/img/icons/profil_outline_400_24px.svg';
import { ReactComponent as PlaceSvg } from '../../resources/img/icons/timeline-pin-drop.svg';
import { ReactComponent as DurationSvg } from '../../resources/img/icons/schedule-duration.svg';
import './calendarIcons.scss';

/**
 * The calendar's glyphs from the ORISO icon catalogue (FE#2926), drawn in
 * currentColor. Same box as the Material icons they replace: 1em on a
 * 24 px font size, 20 px for `fontSize="small"`, decorative unless a caller
 * says otherwise. `calendarIcons.test.ts` lists the few Material icons left.
 */
export interface CalendarIconProps {
	'fontSize'?: 'small' | 'medium' | 'inherit';
	'className'?: string;
	'aria-hidden'?: boolean | 'true' | 'false';
	'focusable'?: boolean | 'true' | 'false';
}

type Svg = React.FunctionComponent<React.SVGProps<SVGSVGElement>>;

const catalogueIcon = (Glyph: Svg, iconId: string) => {
	const Icon = ({
		fontSize = 'medium',
		className,
		...rest
	}: CalendarIconProps) => (
		<Glyph
			className={['calIcon', `calIcon--${fontSize}`, className]
				.filter(Boolean)
				.join(' ')}
			width="1em"
			height="1em"
			fill="currentColor"
			aria-hidden
			focusable="false"
			data-icon-id={iconId}
			{...rest}
		/>
	);
	Icon.displayName = `CalendarIcon(${iconId})`;
	return Icon;
};

export const AddIcon = catalogueIcon(PlusSvg, 'ui-icon:plus:base');
export const CloseIcon = catalogueIcon(CloseSvg, 'ui-icon:close:base');
export const CheckIcon = catalogueIcon(CheckSvg, 'ui-icon:check:base');
export const ChevronLeftIcon = catalogueIcon(
	ChevronLeftSvg,
	'ui-icon:keyboard-arrow-left:base'
);
export const ChevronRightIcon = catalogueIcon(
	ChevronRightSvg,
	'ui-icon:keyboard-arrow-right:base'
);
export const ChevronDownIcon = catalogueIcon(
	ChevronDownSvg,
	'ui-icon:keyboard-arrow-down:base'
);
export const MaximizeIcon = catalogueIcon(
	MaximizeSvg,
	'ui-icon:maximize-content:base'
);
export const MinimizeIcon = catalogueIcon(
	MinimizeSvg,
	'ui-icon:minimize-content:base'
);
export const MoreIcon = catalogueIcon(MoreSvg, 'ui-icon:stack-vertical:base');
export const ChatIcon = catalogueIcon(ChatSvg, 'ui-icon:modality-chat:base');
export const CalendarIcon = catalogueIcon(
	CalendarSvg,
	'ui-icon:calendar:outline'
);
export const TimeIcon = catalogueIcon(
	TimeSvg,
	'ui-icon:timeline-schedule:base'
);
export const CalendarCancelIcon = catalogueIcon(
	CalendarCancelSvg,
	'ui-icon:timeline-event-busy:base'
);
export const SyncIcon = catalogueIcon(SyncSvg, 'ui-icon:schedule-repeat:base');
export const LinkIcon = catalogueIcon(LinkSvg, 'ui-icon:url:base');
export const GroupsIcon = catalogueIcon(GroupsSvg, 'ui-icon:groups:base');
export const AlarmIcon = catalogueIcon(
	AlarmSvg,
	'ui-icon:notification-audio:base'
);
export const JoinIcon = catalogueIcon(JoinSvg, 'ui-icon:in:base');
export const DeleteIcon = catalogueIcon(DeleteSvg, 'ui-icon:trash:base');
export const EditIcon = catalogueIcon(EditSvg, 'ui-icon:pen-paper:base');
export const CopyIcon = catalogueIcon(CopySvg, 'ui-icon:documents:base');
export const PersonIcon = catalogueIcon(PersonSvg, 'ui-icon:profil:400');
export const PlaceIcon = catalogueIcon(
	PlaceSvg,
	'ui-icon:timeline-pin-drop:base'
);
export const DurationIcon = catalogueIcon(
	DurationSvg,
	'ui-icon:schedule-duration:base'
);
