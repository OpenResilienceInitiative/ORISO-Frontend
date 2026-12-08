import * as React from 'react';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import type { RegistrationSelectionChip } from './RegistrationSelectionChips';

export interface RegistrationSelectionChipInput {
	topicLabel?: string;
	topicIcon?: string;
	hideTopicIcon?: boolean;
	agencyName?: string;
	/** Only a valid postcode becomes a chip. */
	zipcode?: string;
	isValidZipcode: (zipcode?: string) => boolean;
	onClearTopic: () => void;
	onClearZipcode: () => void;
	/**
	 * Usually absent: the consulting centre is changed with its radio on the
	 * agency step, and a single result is re-selected automatically, so an ×
	 * there would only bounce back (review of #2834).
	 */
	onClearAgency?: () => void;
	deleteAriaLabel: (label: string) => string;
}

/**
 * Every pick made so far, in flow order: topic, postcode, consulting centre
 * (#2833). Without a topic (agency deep link) the consulting centre takes the
 * first chip and clears the selection like the topic chip does.
 */
export const buildRegistrationSelectionChips = ({
	topicLabel,
	topicIcon,
	hideTopicIcon = false,
	agencyName,
	zipcode,
	isValidZipcode,
	onClearTopic,
	onClearZipcode,
	onClearAgency,
	deleteAriaLabel
}: RegistrationSelectionChipInput): RegistrationSelectionChip[] => {
	const chips: Omit<RegistrationSelectionChip, 'deleteAriaLabel'>[] = [];

	if (topicLabel) {
		chips.push({
			key: 'topic',
			label: topicLabel,
			icon: hideTopicIcon ? undefined : topicIcon,
			onDelete: onClearTopic
		});
	} else if (agencyName) {
		chips.push({
			key: 'agency',
			label: agencyName,
			iconNode: <ApartmentRoundedIcon />,
			onDelete: onClearTopic
		});
	}

	if (zipcode && isValidZipcode(zipcode)) {
		chips.push({
			key: 'zipcode',
			label: zipcode,
			iconNode: <PlaceRoundedIcon />,
			fixed: true,
			onDelete: onClearZipcode
		});
	}

	if (topicLabel && agencyName) {
		chips.push({
			key: 'agency',
			label: agencyName,
			iconNode: <ApartmentRoundedIcon />,
			onDelete: onClearAgency
		});
	}

	return chips.map((chip) =>
		chip.onDelete
			? { ...chip, deleteAriaLabel: deleteAriaLabel(chip.label) }
			: chip
	);
};
