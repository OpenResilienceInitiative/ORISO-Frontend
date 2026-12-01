import * as React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { OrisoTextField } from '../form/OrisoTextField';
import { OrisoSelect, OrisoSelectOption } from '../form/OrisoSelect';
import {
	DirectLink,
	DIRECT_LINK_NAME_MAX,
	directLinkGuestAccountMode
} from '../conversationCreate/directLink/directLink';
import { GuestAccountModeSelect } from '../guestAccountMode/GuestAccountModeSelect';
import {
	GuestAccountMode,
	guestAccountModeWithin,
	offersTemporaryAccount
} from '../guestAccountMode/guestAccountMode';
import {
	toLocalInputValue,
	toScheduledAt
} from '../conversationCreate/directLink/directLinkSchedule';
import { DirectLinkMediumIcon } from '../conversationCreate/directLink/DirectLinkMediumIcon';
import { DirectLinkUpdate } from '../../api/apiDirectLinks';
import './myDirectLinksPage.styles.scss';
import { useGuestAccountModes } from '../guestAccountMode/useGuestAccountModes';

export { DIRECT_LINK_NAME_MAX };

interface DirectLinkEditDialogProps {
	link: DirectLink | null;
	/** The counsellor's topics for the link's agency; value = topic id. */
	topics: OrisoSelectOption[];
	saving?: boolean;
	failed?: boolean;
	fullScreen?: boolean;
	onClose: () => void;
	onSave: (link: DirectLink, update: DirectLinkUpdate) => void;
}

/**
 * #1894: edit name, topic and the guest account mode (UserService#1662)
 * of a direct link;
 * #2142: and its optional, informational date and time.
 * The medium is fixed after creation (UserService#1479), so it only shows.
 */
export const DirectLinkEditDialog = ({
	link,
	topics,
	saving = false,
	failed = false,
	fullScreen = false,
	onClose,
	onSave
}: DirectLinkEditDialogProps) => {
	const { t } = useTranslation();
	const id = useId();
	const [name, setName] = useState('');
	const [topicId, setTopicId] = useState('');
	const [guestAccountMode, setGuestAccountMode] =
		useState<GuestAccountMode>('PERMANENT');
	// #1560: what the Träger allows for this link's medium (fixed after creation).
	const guestAccountModesFor = useGuestAccountModes();
	const allowedModes = link ? guestAccountModesFor(link.medium) : undefined;
	const [scheduledLocal, setScheduledLocal] = useState('');
	/* A half-typed datetime-local reads as '' with `validity.badInput`;
	   that must not count as removing the date. */
	const scheduledRef = useRef<HTMLInputElement | null>(null);
	const [scheduledIncomplete, setScheduledIncomplete] = useState(false);

	useEffect(() => {
		if (!link) return;
		setName(link.name);
		setTopicId(link.topicId != null ? String(link.topicId) : '');
		setGuestAccountMode(directLinkGuestAccountMode(link));
		setScheduledLocal(toLocalInputValue(link.scheduledAt));
		setScheduledIncomplete(false);
	}, [link]);

	if (!link) return null;

	const trimmed = name.trim();
	const update: DirectLinkUpdate = {};
	if (trimmed !== link.name) update.name = trimmed;
	if (topicId && topicId !== String(link.topicId ?? ''))
		update.topicId = Number(topicId);
	/* A stored mode the Träger no longer allows already works as the allowed
	   one (the server falls back), so it shows and saves as that. */
	const shownMode = guestAccountModeWithin(guestAccountMode, allowedModes);
	if (shownMode !== directLinkGuestAccountMode(link)) {
		update.guestAccountMode = shownMode;
		// The old switch for a server from before #1662; the mode wins.
		update.temporary = offersTemporaryAccount(shownMode);
	}
	// #2142: an emptied field removes the date; an unchanged one sends nothing.
	if (scheduledLocal !== toLocalInputValue(link.scheduledAt)) {
		const scheduledAt = toScheduledAt(scheduledLocal);
		if (scheduledAt) update.scheduledAt = scheduledAt;
		else if (link.scheduledAt) update.clearScheduledAt = true;
	}
	const changed = Object.keys(update).length > 0;
	const valid =
		trimmed.length > 0 &&
		trimmed.length <= DIRECT_LINK_NAME_MAX &&
		!scheduledIncomplete;

	return (
		<M3Dialog
			open
			onClose={onClose}
			fullScreen={fullScreen}
			width={480}
			closeLabel={t('app.close')}
			icon={<EditOutlinedIcon />}
			title={t('directLink.edit.title')}
			className="directLinkEditDialog"
			data-testid="direct-link-edit-dialog"
			actions={[
				{ label: t('directLink.edit.cancel'), onClick: onClose },
				{
					label: t('directLink.edit.save'),
					onClick: () => {
						if (scheduledRef.current?.validity?.badInput) {
							setScheduledIncomplete(true);
							return;
						}
						onSave(link, update);
					},
					primary: true,
					disabled: !changed || !valid || saving,
					testId: 'direct-link-edit-save'
				}
			]}
		>
			<div className="directLinkEditDialog__body">
				<div className="directLinkEditDialog__medium">
					<DirectLinkMediumIcon medium={link.medium} />
					<span>
						{t(`directLink.medium.${link.medium.toLowerCase()}`)}
					</span>
					<span className="directLinkEditDialog__fixed">
						{t('directLink.edit.mediumFixed')}
					</span>
				</div>
				<OrisoTextField
					id={`${id}-name`}
					label={t('directLink.edit.name')}
					value={name}
					onChange={(event) => setName(event.target.value)}
					error={!valid}
					helperText={
						trimmed.length === 0
							? t('directLink.edit.nameRequired')
							: `${trimmed.length} / ${DIRECT_LINK_NAME_MAX}`
					}
					inputProps={{ maxLength: DIRECT_LINK_NAME_MAX }}
					fullWidth
				/>
				<div className="directLinkEditDialog__scheduledRow">
					<OrisoTextField
						id={`${id}-scheduled`}
						type="datetime-local"
						label={t('directLink.edit.scheduledAt')}
						value={scheduledLocal}
						inputRef={scheduledRef}
						onChange={(event) => {
							setScheduledLocal(event.target.value);
							setScheduledIncomplete(
								Boolean(event.target.validity?.badInput)
							);
						}}
						error={scheduledIncomplete}
						helperText={t(
							scheduledIncomplete
								? 'directLink.card.scheduledAtIncomplete'
								: 'directLink.card.scheduledAtHint'
						)}
						InputLabelProps={{ shrink: true }}
						fullWidth
					/>
					{scheduledLocal && (
						<button
							type="button"
							className="directLinkEditDialog__clear"
							onClick={() => {
								setScheduledLocal('');
								setScheduledIncomplete(false);
							}}
						>
							{t('directLink.edit.clearScheduledAt')}
						</button>
					)}
				</div>
				{topics.length > 1 && (
					<OrisoSelect
						id={`${id}-topic`}
						label={t('directLink.edit.topic')}
						options={topics}
						value={topicId}
						onChange={(event) => setTopicId(event.target.value)}
					/>
				)}
				<GuestAccountModeSelect
					value={shownMode}
					onChange={setGuestAccountMode}
					allowed={allowedModes}
					note={t('guestAccountMode.newGuestsOnly')}
				/>
				{failed && (
					<p role="alert" className="directLinkEditDialog__error">
						{t('directLink.edit.failed')}
					</p>
				)}
			</div>
		</M3Dialog>
	);
};
