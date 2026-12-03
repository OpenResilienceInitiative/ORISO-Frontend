import * as React from 'react';
import { useCallback, useContext, useEffect, useId, useState } from 'react';
import { Button as MuiButton } from '@mui/material';
import QrCode2OutlinedIcon from '@mui/icons-material/QrCode2Outlined';
import {
	AUTHORITIES,
	hasUserAuthority,
	NotificationsContext,
	UserDataContext,
	NOTIFICATION_TYPE_SUCCESS,
	NOTIFICATION_TYPE_ERROR
} from '../../globalState';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { copyTextToClipboard } from '../../utils/clipboardHelpers';
import { CopyLinkField } from '../qrCodeShareDialog/CopyLinkField';
import { QrCodeShareDialog } from '../qrCodeShareDialog/QrCodeShareDialog';
import { useResponsive } from '../../hooks/useResponsive';
import { Button, BUTTON_TYPES } from '../button/Button';
import { EditableData } from '../editableData/EditableData';
import { apiPutConsultantData } from '../../api/apiPutConsultantData';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../hooks/useAppConfig';
import { ProfileAvatarChoice } from './ProfileAvatarChoice';
import { ProfileValueRow } from './ProfileValueRow';
import { DisplayNameSettings } from './DisplayNameSettings';
import {
	buildPersonalRegistrationLink,
	isValidPublicSlug,
	PUBLIC_SLUG_MAX_LENGTH,
	publicSlugSaveErrorKey
} from './publicContactLink';

export const ConsultantInformation = () => {
	const { t: translate } = useTranslation();
	const { userData, reloadUserData } = useContext(UserDataContext);
	const { addNotification } = useContext(NotificationsContext);
	const sectionId = useId();
	const [isSlugEditEnabled, setIsSlugEditEnabled] = useState(false);
	const [editedPublicSlug, setEditedPublicSlug] = useState('');
	const [isSlugSaveDisabled, setIsSlugSaveDisabled] = useState(true);
	const [isSlugRequestInProgress, setIsSlugRequestInProgress] =
		useState(false);

	const handleValidPublicSlug = useCallback((publicSlug) => {
		setEditedPublicSlug(publicSlug?.toLowerCase() ?? '');
	}, []);

	const handleCancelSlugEditButton = () => {
		setEditedPublicSlug(
			userData.pendingPublicSlug || userData.publicSlug || ''
		);
		setIsSlugEditEnabled(false);
	};

	const handleSaveSlugEditButton = () => {
		if (isSlugRequestInProgress) {
			return;
		}

		const normalizedPublicSlug = editedPublicSlug.trim().toLowerCase();
		setIsSlugRequestInProgress(true);

		apiPutConsultantData({
			email: userData.email?.trim(),
			firstname: userData.firstName?.trim(),
			lastname: userData.lastName?.trim(),
			// The generated DTO narrows languages to the LanguageCode union.
			languages: (userData.languages ||
				[]) as UserService.Schemas.LanguageCode[],
			publicSlug: normalizedPublicSlug
		})
			.then(reloadUserData)
			.then(() => {
				addNotification({
					notificationType: NOTIFICATION_TYPE_SUCCESS,
					title: translate(
						'profile.data.publicSlug.notification.title'
					),
					text: translate('profile.data.publicSlug.notification.text')
				});
				setIsSlugEditEnabled(false);
			})
			.catch((error) => {
				addNotification({
					notificationType: NOTIFICATION_TYPE_ERROR,
					title: translate('profile.notifications.error.title'),
					text: translate(publicSlugSaveErrorKey(error)),
					closeable: true,
					timeout: 60000
				});
			})
			.finally(() => {
				setIsSlugRequestInProgress(false);
			});
	};

	useEffect(() => {
		// While the slug is being edited, background userData refreshes must
		// not overwrite the user's unsaved typing.
		if (isSlugEditEnabled) {
			return;
		}

		setEditedPublicSlug(
			userData.pendingPublicSlug || userData.publicSlug || ''
		);
	}, [isSlugEditEnabled, userData.pendingPublicSlug, userData.publicSlug]);

	useEffect(() => {
		const normalizedPublicSlug = editedPublicSlug.trim().toLowerCase();
		const currentSlug =
			userData.pendingPublicSlug || userData.publicSlug || '';
		setIsSlugSaveDisabled(
			isSlugRequestInProgress ||
				normalizedPublicSlug === currentSlug ||
				!isValidPublicSlug(normalizedPublicSlug)
		);
	}, [
		editedPublicSlug,
		isSlugRequestInProgress,
		userData.pendingPublicSlug,
		userData.publicSlug
	]);

	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	// The link itself shows the active name, so only pending and rejected need a line.
	const publicSlugStatusText =
		userData.publicSlugStatus === 'PENDING' && userData.pendingPublicSlug
			? translate('profile.data.publicSlug.status.pending', {
					slug: userData.pendingPublicSlug
				})
			: userData.publicSlugStatus === 'REJECTED'
				? translate('profile.data.publicSlug.status.rejected')
				: null;

	return (
		<div className="profile__publicProfile">
			<div className="profile__content__title">
				<div className="flex flex--fd-row flex--jc-sb">
					<Headline
						className="pr--3"
						text={translate('profile.data.publicProfile.title')}
						semanticLevel="5"
					/>
				</div>
				<Text
					text={translate('profile.data.publicProfile.description')}
					type="standard"
					className="tertiary"
				/>
			</div>
			{/* #2734: everything advice seekers see in one card. The display
			    name (displayName) is what they read in the conversation; the
			    link name (publicSlug) is only the end of the contact link. */}
			<section
				className="profile__publicSection"
				aria-labelledby={`${sectionId}-appearance`}
				data-testid="profile-public-appearance"
			>
				<h3
					id={`${sectionId}-appearance`}
					className="profile__publicSection__title"
				>
					{translate('profile.data.publicProfile.appearanceTitle')}
				</h3>
				{isConsultant && (
					<>
						<DisplayNameSettings embedded />
						<p className="profile__contactLink__hint">
							{translate(
								'profile.securityPrivacy.displayNameDescription'
							)}
						</p>
					</>
				)}
				<ProfileAvatarChoice />
			</section>
			{isConsultant && (
				<section
					className="profile__publicSection profile__contactLink"
					aria-labelledby={`${sectionId}-link`}
					data-testid="profile-contact-link"
				>
					<h3
						id={`${sectionId}-link`}
						className="profile__publicSection__title"
					>
						{translate('profile.data.publicProfile.linkTitle')}
					</h3>
					<PersonalRegistrationLink
						consultantIdentifier={
							userData.publicSlug || userData.userId
						}
					/>
					{/* The name at the end of the same link (ORISO-UserService#1534):
					    one link, so its name sits right under it. */}
					{isSlugEditEnabled ? (
						<div className="profile__contactLink__slugEdit">
							<Text
								text={translate(
									'profile.data.publicSlug.info',
									{
										max: PUBLIC_SLUG_MAX_LENGTH
									}
								)}
								type="standard"
								className="tertiary"
							/>
							<EditableData
								label={translate(
									'profile.data.publicSlug.input'
								)}
								type="text"
								initialValue={
									userData.pendingPublicSlug ||
									userData.publicSlug ||
									''
								}
								isDisabled={false}
								onValueIsValid={handleValidPublicSlug}
								maxLength={PUBLIC_SLUG_MAX_LENGTH}
							/>
							<div className="editableData__buttonSet editableData__buttonSet--edit">
								<Button
									item={{
										label: translate(
											'profile.data.edit.button.cancel'
										),
										type: BUTTON_TYPES.LINK
									}}
									buttonHandle={handleCancelSlugEditButton}
								/>
								<Button
									item={{
										label: translate(
											'profile.data.edit.button.save'
										),
										type: BUTTON_TYPES.LINK,
										disabled: isSlugSaveDisabled
									}}
									buttonHandle={handleSaveSlugEditButton}
								/>
							</div>
						</div>
					) : (
						<ProfileValueRow
							label={translate('profile.data.publicSlug.label')}
							value={
								userData.pendingPublicSlug ||
								userData.publicSlug
							}
							emptyText={translate(
								'profile.data.publicSlug.emptyValue'
							)}
							onEdit={() => setIsSlugEditEnabled(true)}
							testId="publicSlug-row"
						/>
					)}
					<p
						className="profile__contactLink__hint"
						data-testid="publicSlug-status"
					>
						{publicSlugStatusText ??
							translate('profile.data.publicSlug.hint')}
					</p>
				</section>
			)}
		</div>
	);
};

type PersonalRegistrationLinkProps = {
	consultantIdentifier: string;
};

/**
 * The counsellor's personal registration link: what it is for in one line,
 * the full link with "Kopieren", and "QR-Code" for a dialog with download and
 * print. Copying confirms with the app's snackbar.
 */
const PersonalRegistrationLink = ({
	consultantIdentifier
}: PersonalRegistrationLinkProps) => {
	const { t: translate } = useTranslation();
	const settings = useAppConfig();
	const { untilL } = useResponsive();
	const [isQrOpen, setIsQrOpen] = useState(false);

	const { addNotification } = useContext(NotificationsContext);
	const registrationLink = buildPersonalRegistrationLink(
		settings.urls.registration,
		consultantIdentifier
	);

	const copyRegistrationLink = useCallback(
		async (link: string) => {
			const confirmCopy = () => {
				addNotification({
					notificationType: NOTIFICATION_TYPE_SUCCESS,
					title: translate(
						'profile.data.personal.registrationLink.notification.title'
					),
					text: translate(
						'profile.data.personal.registrationLink.notification.text'
					)
				});
			};
			try {
				// Clipboard API first; it is missing on plain http and can be refused.
				await navigator.clipboard.writeText(link);
				confirmCopy();
			} catch {
				await copyTextToClipboard(link, confirmCopy);
			}
		},
		[addNotification, translate]
	);

	return (
		<>
			<p className="profile__contactLink__description">
				{translate(
					'profile.data.personal.registrationLink.description'
				)}
			</p>
			<CopyLinkField
				url={registrationLink}
				label={translate(
					'profile.data.personal.registrationLink.label'
				)}
				copyLabel={translate(
					'profile.data.personal.registrationLink.copy'
				)}
				copiedLabel={translate(
					'profile.data.personal.registrationLink.copied'
				)}
				copyAriaLabel={translate(
					'profile.data.personal.registrationLink.title'
				)}
				onCopy={copyRegistrationLink}
				data-testid="personal-registration-link"
			>
				<MuiButton
					variant="outlined"
					className="copyLinkField__action"
					startIcon={<QrCode2OutlinedIcon aria-hidden="true" />}
					onClick={() => setIsQrOpen(true)}
					aria-haspopup="dialog"
				>
					{translate('profile.data.personal.registrationLink.qr')}
				</MuiButton>
			</CopyLinkField>
			<QrCodeShareDialog
				open={isQrOpen}
				onClose={() => setIsQrOpen(false)}
				url={registrationLink}
				filename={translate('qrCode.download.filename', {
					filename: 'kontaktlink'
				})}
				fullScreen={untilL}
				onCopy={copyRegistrationLink}
				texts={{
					title: translate('qrCode.personal.dialog.title'),
					description: translate(
						'qrCode.personal.dialog.description'
					),
					imageAlt: translate('qrCode.personal.dialog.imageAlt'),
					linkLabel: translate(
						'profile.data.personal.registrationLink.label'
					),
					copy: translate(
						'profile.data.personal.registrationLink.copy'
					),
					copied: translate(
						'profile.data.personal.registrationLink.copied'
					),
					copyAriaLabel: translate(
						'profile.data.personal.registrationLink.title'
					),
					download: translate('qrCode.personal.dialog.download'),
					print: translate('qrCode.personal.dialog.print'),
					done: translate('qrCode.personal.dialog.done'),
					close: translate('app.close')
				}}
			/>
		</>
	);
};
