import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ReactComponent as AgencyIcon } from '../../../resources/img/icons/agency.svg';
import { SplitButton } from '../../splitButton/SplitButton';
import { RowMenu, RowMenuOption } from '../RowMenu';

interface CircleAgencyPickerProps {
	agencyOptions: RowMenuOption[];
	selectedAgency: number | null;
	onAgencyChange: (agencyId: number) => void;
	id?: string;
	container?: Element | null;
	onOpen?: () => void;
}

export const CircleAgencyPicker = ({
	agencyOptions,
	selectedAgency,
	onAgencyChange,
	id = 'circleAgency',
	container,
	onOpen
}: CircleAgencyPickerProps) => {
	const { t } = useTranslation();
	const anchorRef = React.useRef<HTMLDivElement>(null);
	const [open, setOpen] = React.useState(false);
	if (agencyOptions.length < 2) return null;
	const selected = agencyOptions.find(
		({ value }) => value === selectedAgency?.toString()
	);
	const label = t('groupChat.create.agencySelect.label');
	const toggle = () => {
		if (!open) onOpen?.();
		setOpen(!open);
	};
	return (
		<>
			<SplitButton
				ref={anchorRef}
				id={id}
				fullWidth
				icon={<AgencyIcon />}
				label={selected?.label || label}
				variant={open ? 'elevated' : selected ? 'tonal' : 'outlined'}
				open={open}
				onClick={toggle}
				onToggleMenu={toggle}
				menuLabel={`${label} – ${t(open ? 'form.personSelect.close' : 'form.personSelect.open')}`}
			/>
			{open && (
				<RowMenu
					options={agencyOptions}
					value={selected?.value || ''}
					onSelect={(value) => {
						onAgencyChange(Number(value));
						setOpen(false);
						anchorRef.current?.querySelector('button')?.focus();
					}}
					anchorRef={anchorRef}
					container={container}
					onClose={() => setOpen(false)}
					labelledBy={id}
				/>
			)}
		</>
	);
};
