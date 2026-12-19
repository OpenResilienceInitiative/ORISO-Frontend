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
import dayjs from 'dayjs';
import {
	formatScheduledAt,
	toLocalInputValue,
	toScheduledAt
} from '../conversationCreate/directLink/directLinkSchedule';
import { DirectLinkMediumIcon } from '../conversationCreate/directLink/DirectLinkMediumIcon';
import {
	DirectLinkUpdate,
	notifyDirectLinksChanged
} from '../../api/apiDirectLinks';
import { notifyAppointmentsChanged } from '../sessionsList/timeline/conversationAppointments';
import { durationMinutes } from '../directInvitation/InvitationDialog';
import { directInvitationSettings } from '../directInvitation/directInvitationSettings';
import { DEFAULT_LINK_SETTINGS } from '../directInvitation/invitationModel';
import { useValidityLabel } from '../directInvitation/ValidityStepper';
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
 * FE#2926: a date and time set here books the link's appointment
 * (UserService#1969 attaches the first one), with the shared dialog's
 * length and validity; the link then ends after the appointment.
 */
const appointmentChange = (
	link: DirectLink,
	startLocal: string
): DirectLinkUpdate => {
	const startTime = toScheduledAt(startLocal);
	if (!startTime) return {};
	const stored = link.appointment;
	/* A moved appointment keeps its length; a new one gets the shared
	   dialog's default (`durationMinutes` without a range). */
	const minutes = stored
		? durationMinutes(dayjs(stored.start), dayjs(stored.end))
		: durationMinutes(null, null);
	const start = new Date(startTime);
	return directInvitationSettings({
		appointment: {
			start,
			end: dayjs(start).add(minutes, 'minute').toDate()
		},
		link: { ...DEFAULT_LINK_SETTINGS },
		// Only a first appointment sets the validity; a moved one keeps its own.
		changed: {
			appointment: true,
			validityMinutes: !stored,
			access: false,
			knock: false
		}
	});
};

/** FE#2926: after a saved appointment the calendar and its links reload. */
export const notifyAppointmentSaved = (update: DirectLinkUpdate) => {
	if (!update.appointment) return;
	notifyAppointmentsChanged();
	notifyDirectLinksChanged();
};

/**
 * #1894: edit name, topic and the guest account mode (UserService#1662)
 * of a direct link, and (FE#2926) its appointment date and time.
 * An old informational note (#2142) only shows and can be removed.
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
	const { t, i18n } = useTranslation();
	const validityLabel = useValidityLabel();
	const id = useId();
	const [name, setName] = useState('');
	const [topicId, setTopicId] = useState('');
	const [guestAccountMode, setGuestAccountMode] =
		useState<GuestAccountMode>('PERMANENT');
	// #1560: what the Träger allows for this link's medium (fixed after creation).
	const guestAccountModesFor = useGuestAccountModes();
	const allowedModes = link ? guestAccountModesFor(link.medium) : undefined;
	const [scheduledLocal, setScheduledLocal] = useState('');
	const [clearNote, setClearNote] = useState(false);
	/* A half-typed datetime-local reads as '' with `validity.badInput`;
	   that must not count as removing the date. */
	const scheduledRef = useRef<HTMLInputElement | null>(null);
	const [scheduledIncomplete, setScheduledIncomplete] = useState(false);

	useEffect(() => {
		if (!link) return;
		setName(link.name);
		setTopicId(link.topicId != null ? String(link.topicId) : '');
		setGuestAccountMode(directLinkGuestAccountMode(link));
		setScheduledLocal(toLocalInputValue(link.appointment?.start));
		setClearNote(false);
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
	/* FE#2926: a new or moved date books the appointment; an emptied or
	   unchanged field sends nothing (an appointment is not removed here). */
	if (scheduledLocal !== toLocalInputValue(link.appointment?.start))
		Object.assign(update, appointmentChange(link, scheduledLocal));
	// #2142: the old note is never re-sent; removing it is still allowed.
	if (clearNote && link.scheduledAt) update.clearScheduledAt = true;
	const showNote = Boolean(link.scheduledAt) && !clearNote;
	const validity = link.appointment
		? (link.validityMinutes ?? DEFAULT_LINK_SETTINGS.validityMinutes)
		: DEFAULT_LINK_SETTINGS.validityMinutes;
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
					helperText={
						scheduledIncomplete
							? t('directLink.card.scheduledAtIncomplete')
							: undefined
					}
					InputLabelProps={{ shrink: true }}
					fullWidth
				/>
				{scheduledLocal && !scheduledIncomplete && (
					<p
						className="directLinkEditDialog__validity"
						data-testid="direct-link-edit-validity"
					>
						{validity > 0
							? t('directLink.edit.validUntil', {
									validity: validityLabel(validity)
								})
							: t('directLink.edit.validUntilEnd')}
					</p>
				)}
				{showNote && (
					<div
						className="directLinkEditDialog__scheduledRow"
						data-testid="direct-link-edit-note"
					>
						<span className="directLinkEditDialog__note">
							{t('directLink.edit.scheduledNote', {
								date: formatScheduledAt(
									link.scheduledAt,
									i18n?.language
								)
							})}
						</span>
						<button
							type="button"
							className="directLinkEditDialog__clear"
							onClick={() => setClearNote(true)}
						>
							{t('directLink.edit.clearScheduledAt')}
						</button>
					</div>
				)}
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
