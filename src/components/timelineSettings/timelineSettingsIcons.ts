import HorizontalSplitOutlinedIcon from '@mui/icons-material/HorizontalSplitOutlined';
import ViewTimelineOutlinedIcon from '@mui/icons-material/ViewTimelineOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import ViewAgendaOutlinedIcon from '@mui/icons-material/ViewAgendaOutlined';
import DateRangeOutlinedIcon from '@mui/icons-material/DateRangeOutlined';
import PictureInPictureAltOutlinedIcon from '@mui/icons-material/PictureInPictureAltOutlined';
import ShortTextOutlinedIcon from '@mui/icons-material/ShortTextOutlined';
import type { SvgIconComponent } from '@mui/icons-material';
import { TIMELINE_SETTING_OPTIONS } from '../../utils/timelineSettings/model';

type SettingKey = keyof typeof TIMELINE_SETTING_OPTIONS;

/**
 * One Material Symbol per option (Frank, 2026-12-01: "Zeitleiste — da haben
 * wir ein Icon für"), so a choice reads at a glance, not only by its words.
 */
export const OPTION_ICONS: {
	[K in SettingKey]: Record<
		(typeof TIMELINE_SETTING_OPTIONS)[K][number],
		SvgIconComponent
	>;
} = {
	scrollModel: {
		panes: HorizontalSplitOutlinedIcon,
		single: ViewTimelineOutlinedIcon
	},
	reveal: {
		none: VisibilityOffOutlinedIcon,
		next: EventOutlinedIcon,
		half: ViewAgendaOutlinedIcon,
		most: DateRangeOutlinedIcon
	},
	pastDate: {
		corner: PictureInPictureAltOutlinedIcon,
		line: ShortTextOutlinedIcon,
		off: VisibilityOffOutlinedIcon
	}
};
