import * as React from 'react';
import { Button } from '@mui/material';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { useTranslation } from 'react-i18next';
import './profileValueRow.styles.scss';

export interface ProfileValueRowProps {
	/** Field name above the value ("Anzeigename", "E-Mail-Adresse"). */
	label: string;
	/** Quieter second part of the label, e.g. the agency of a conversation. */
	labelDetail?: string;
	/** Current value; empty shows `emptyText` in a quieter colour. */
	value?: string | null;
	/** Shown when there is no value yet. */
	emptyText?: string;
	/** Opens the edit state. Without it the row is read-only (no button). */
	onEdit?: () => void;
	/** Button text; default "Ändern", or "Festlegen" while empty. */
	actionLabel?: string;
	/** Accessible name of the button with a value, e.g. "Anzeigename ändern". */
	actionAriaLabel?: string;
	/** Accessible name while empty, e.g. "Anzeigename festlegen". */
	emptyActionAriaLabel?: string;
	/** Disables the button, e.g. while a save is in flight. */
	disabled?: boolean;
	testId?: string;
}

/**
 * ORISO-Frontend#2558 B3 ("Karten v2", approved 2026-09-23): one value in a
 * profile card as a calm row: label, value and a text button "Ändern" next to
 * it. Replaces the pencil icon in the card corner. The edit state itself stays
 * with the card (input plus Abbrechen/Speichern), so validation and the 2FA
 * e-mail overlay keep working unchanged.
 */
export const ProfileValueRow = ({
	label,
	labelDetail,
	value,
	emptyText,
	onEdit,
	actionLabel,
	actionAriaLabel,
	emptyActionAriaLabel,
	disabled,
	testId
}: ProfileValueRowProps) => {
	const { t: translate } = useTranslation();
	const hasValue = !!value && value.trim().length > 0;
	const buttonLabel =
		actionLabel ??
		translate(
			hasValue
				? 'profile.data.edit.button.change'
				: 'profile.data.edit.button.set'
		);
	/* WCAG 2.5.3 Label in Name: the accessible name carries the visible
	   action ("festlegen" while empty, "ändern" otherwise), so speech input
	   can name the button by what it shows (#2558 review). */
	const accessibleName =
		(hasValue ? actionAriaLabel : emptyActionAriaLabel) ??
		translate(
			hasValue
				? 'profile.data.edit.button.changeField'
				: 'profile.data.edit.button.setField',
			{ field: label }
		);

	return (
		<div className="profileValueRow" data-testid={testId}>
			<div className="profileValueRow__text">
				<span className="profileValueRow__label">
					{label}
					{labelDetail && (
						<span className="profileValueRow__labelDetail">
							{labelDetail}
						</span>
					)}
				</span>
				<span
					className={
						hasValue
							? 'profileValueRow__value'
							: 'profileValueRow__value profileValueRow__value--empty'
					}
				>
					{hasValue
						? value
						: (emptyText ?? translate('profile.noContent'))}
				</span>
			</div>
			{onEdit && (
				<Button
					variant="text"
					className="profileValueRow__action"
					startIcon={<EditOutlinedIcon aria-hidden="true" />}
					onClick={onEdit}
					disabled={disabled}
					aria-label={accessibleName}
				>
					{buttonLabel}
				</Button>
			)}
		</div>
	);
};
