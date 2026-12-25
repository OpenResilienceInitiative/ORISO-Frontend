/**
 * The symbol of one appointment: what kind it is (chat, audio, video, on site),
 * or a plain calendar while the kind is unknown. Weight 400, so it still reads
 * at the small size of a rail mark.
 */
import * as React from 'react';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import { ReactComponent as ChatIcon } from '../../../resources/img/icons/modality-chat.svg';
import CallOutlinedIcon from '@mui/icons-material/CallOutlined';
import { ReactComponent as VideoIcon } from '../../../resources/img/icons/modality-video.svg';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import type { EntryModality } from './timelineModel';

/**
 * Phone appointments show a handset, not a microphone (Frank, 2026-11-17:
 * "Telefonie braucht unbedingt einen Telefonhörer").
 */
const PhoneIcon = ({ className }: React.SVGProps<SVGSVGElement>) => (
	<CallOutlinedIcon
		className={className}
		aria-hidden="true"
		focusable="false"
	/>
);

/**
 * On site: the Material place pin at the size and colour of its three
 * siblings (Frank, 01.12.2026 *6). The old `location.svg` was a 12×14 glyph
 * painted black, which vanished in dark mode.
 */
const LocationIcon = ({ className }: React.SVGProps<SVGSVGElement>) => (
	<PlaceOutlinedIcon
		className={className}
		aria-hidden="true"
		focusable="false"
	/>
);

export const MODALITY_ICON: Record<
	EntryModality,
	React.FC<React.SVGProps<SVGSVGElement>>
> = {
	chat: ChatIcon,
	audio: PhoneIcon,
	video: VideoIcon,
	location: LocationIcon
};

export const AppointmentKindGlyph = ({
	modality
}: {
	modality?: EntryModality;
}) => {
	const Icon = modality ? MODALITY_ICON[modality] : EventOutlinedIcon;
	return <Icon aria-hidden="true" focusable="false" />;
};
