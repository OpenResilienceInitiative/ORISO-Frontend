import * as React from 'react';
import { useCallback, useContext, useState, useEffect } from 'react';
import { ReactComponent as CopyIcon } from '../../resources/img/icons/documents.svg';
import { ReactComponent as InfoIcon } from '../../resources/img/icons/i.svg';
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
import { Tooltip } from '../tooltip/Tooltip';
import { GenerateQrCode } from '../generateQrCode/GenerateQrCode';
import { Button, BUTTON_TYPES } from '../button/Button';
import { EditableData } from '../editableData/EditableData';
import { apiPutConsultantData } from '../../api/apiPutConsultantData';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../hooks/useAppConfig';
import { ProfileAvatarChoice } from './ProfileAvatarChoice';
import { ProfileValueRow } from './ProfileValueRow';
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

	const publicSlugStatusText =
		userData.publicSlugStatus === 'PENDING' && userData.pendingPublicSlug
			? translate('profile.data.publicSlug.status.pending', {
					slug: userData.pendingPublicSlug
				})
			: userData.publicSlugStatus === 'REJECTED'
				? translate('profile.data.publicSlug.status.rejected')
				: userData.publicSlug
					? translate('profile.data.publicSlug.status.active', {
							slug: userData.publicSlug
						})
					: translate('profile.data.publicSlug.status.empty');

	return (
		<div>
			<div className="profile__content__title">
				<div className="flex flex--fd-row flex--jc-sb">
					<Headline
						className="pr--3"
						text={translate('profile.data.title.information')}
						semanticLevel="5"
					/>
				</div>
				{hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) && (
					<PersonalRegistrationLink
						consultantIdentifier={
							userData.publicSlug || userData.userId
						}
						className="profile__user__personal_link mb--1"
					/>
				)}
			</div>
			<div>
				<Text
					text={translate('profile.data.info.public')}
					type="standard"
					className="tertiary"
				/>
				<ProfileAvatarChoice />
			</div>
			{hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) && (
				<div className="mt--2">
					{/* #2558 B3: value row with "Ändern"/"Festlegen" instead of the pencil. */}
					{isSlugEditEnabled ? (
						<>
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
						</>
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
					<Text
						text={publicSlugStatusText}
						type="standard"
						className="tertiary"
					/>
					{isSlugEditEnabled && (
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
					)}
				</div>
			)}
		</div>
	);
};

type PersonalRegistrationLinkProps = {
	consultantIdentifier: string;
	className: string;
};

const PersonalRegistrationLink = ({
	consultantIdentifier,
	className
}: PersonalRegistrationLinkProps) => {
	const { t: translate } = useTranslation();
	const settings = useAppConfig();

	const { addNotification } = useContext(NotificationsContext);
	const registrationLink = buildPersonalRegistrationLink(
		settings.urls.registration,
		consultantIdentifier
	);

	const copyRegistrationLink = useCallback(async () => {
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
			await navigator.clipboard.writeText(registrationLink);
			confirmCopy();
		} catch {
			await copyTextToClipboard(registrationLink, confirmCopy);
		}
	}, [registrationLink, addNotification, translate]);

	return (
		<div className={className}>
			{/* The full link, so counsellors can see (and select) what they hand out. */}
			<p className="profile__user__personal_link__url text--tertiary mt--1">
				{registrationLink}
			</p>
			<div className="flex flex--wrap flex--ai-c flex-xl--nowrap">
				<div className="mt--1">
					<GenerateQrCode
						url={registrationLink}
						filename={'kontaktlink'}
						headline={translate(`qrCode.personal.overlay.headline`)}
						text={translate(`qrCode.personal.overlay.info`)}
					/>
				</div>
				<div className="flex flex--ai-c flex--nowrap mt--1">
					<button
						type="button"
						className="text--right text--nowrap mr--1 text--tertiary primary button-as-link"
						tabIndex={0}
						onClick={copyRegistrationLink}
						title={translate(
							'profile.data.personal.registrationLink.title'
						)}
						aria-label={translate(
							'profile.data.personal.registrationLink.title'
						)}
					>
						<CopyIcon className={`copy icn--s`} />{' '}
						{translate(
							'profile.data.personal.registrationLink.text'
						)}
					</button>
					<div className="flex-xl__col--no-grow flex--inline flex--ai-c">
						<div className="flex-xl__col--no-grow flex--inline flex--ai-c">
							<Tooltip
								trigger={
									<InfoIcon
										className="icn icn--xl"
										title={translate('notifications.info')}
										aria-label={translate(
											'notifications.info'
										)}
									/>
								}
							>
								{translate(
									'profile.data.personal.registrationLink.tooltip'
								)}
							</Tooltip>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
};
