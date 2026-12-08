/**
 * Validity after the appointment end (#2252, decision 6): − and + step
 * through the options, a click on the field opens all of them as a list.
 * Presentational and controlled; the shared `OptionStepper` draws it.
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { OptionStepper } from '../optionStepper/OptionStepper';
import {
	MAX_VALIDITY_MINUTES,
	VALIDITY_OPTIONS,
	stepValidity,
	validityParts
} from './invitationValidity';

const KEYS = 'directInvitation.dialog.validity';

export interface ValidityStepperProps {
	/** Minutes after the appointment end, 0–2880. */
	value: number;
	onChange: (minutes: number) => void;
	disabled?: boolean;
}

/** "Zum Ende des Termins", "30 Minuten", "24 Stunden". */
export const useValidityLabel = () => {
	const { t } = useTranslation();
	return (minutes: number) => {
		const parts = validityParts(minutes);
		return parts.unit === 'end'
			? t(`${KEYS}.end`)
			: t(`${KEYS}.${parts.unit}`, { count: parts.count });
	};
};

export const ValidityStepper = ({
	value,
	onChange,
	disabled = false
}: ValidityStepperProps) => {
	const { t } = useTranslation();
	const label = useValidityLabel();
	return (
		<OptionStepper
			label={t(`${KEYS}.label`)}
			hint={t(`${KEYS}.hint`)}
			value={value}
			options={VALIDITY_OPTIONS}
			format={label}
			step={(minutes, direction) =>
				direction === 'down' && minutes <= 0
					? minutes
					: direction === 'up' && minutes >= MAX_VALIDITY_MINUTES
						? minutes
						: stepValidity(minutes, direction)
			}
			lessLabel={t(`${KEYS}.less`)}
			moreLabel={t(`${KEYS}.more`)}
			onChange={onChange}
			disabled={disabled}
		/>
	);
};
