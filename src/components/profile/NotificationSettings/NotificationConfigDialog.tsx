import * as React from 'react';
import { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { M3Dialog } from '../../m3Dialog/M3Dialog';
import { ReactComponent as NotificationSettingsIcon } from '../../../resources/img/icons/notification_settings.svg';
import { SoundId } from '../../../utils/notificationSettings/model';
import { previewNotificationSound } from '../../../utils/notificationSettings/soundPlayback';
import { EMAIL_PREFERENCES_PATH } from '../../../utils/emailPreferencesReturn';
import {
	AREA_KINDS,
	BannerMode,
	DISABLED_AREAS,
	KindConfig,
	NOTIFICATION_AREAS,
	NotificationArea,
	NotificationConfig,
	NotificationKind
} from '../../../utils/notificationSettings/notificationConfig';
import {
	rowAvailability,
	type NotificationRole,
	visibleAreas
} from '../../../utils/notificationSettings/notificationChannelCapability';
import { OrisoSelect } from '../../form/OrisoSelect';
import { ToneControls } from './ToneControls';
import './notificationConfigDialog.styles.scss';

/* ------------------------------------------------------------------ *
 * A single kind row: volume arrows + sound dropdown (with play/mute) + banner
 * ------------------------------------------------------------------ */

const KindRow = ({
	area,
	kind,
	role,
	value,
	onChange,
	onPreview
}: {
	area: NotificationArea;
	kind: NotificationKind;
	role: NotificationRole | undefined;
	value: KindConfig;
	onChange: (
		area: NotificationArea,
		kind: NotificationKind,
		field: keyof KindConfig,
		value: SoundId | BannerMode | boolean | number
	) => void;
	onPreview: (soundId: SoundId, volume: number) => void;
}) => {
	const { t } = useTranslation();
	// #778: a channel that will fire once a producer exists is disabled and
	// says why; rows that can never fire for this role are not rendered.
	const { bannerEnabled, soundEnabled, reasonKey } = rowAvailability(
		role,
		area,
		kind
	);
	const bannerOff = !bannerEnabled;
	const soundOff = !soundEnabled;
	const reasonUid = useId();
	const reasonId = reasonKey ? `notif-reason-${reasonUid}` : undefined;
	return (
		<div
			className={
				'notifConfig__row' +
				(reasonKey ? ' notifConfig__row--unavailable' : '')
			}
			data-cy={`notif-row-${area}-${kind}`}
		>
			<label className="notifConfig__label">
				{t(`profile.notifications.config.kind.${kind}`)}
			</label>
			<ToneControls
				sound={value.sound}
				volume={value.volume}
				label={t(`profile.notifications.config.kind.${kind}`)}
				disabled={soundOff}
				describedBy={reasonId}
				cySuffix={`${area}-${kind}`}
				onSoundChange={(sound) => onChange(area, kind, 'sound', sound)}
				onVolumeChange={(volume) =>
					onChange(area, kind, 'volume', volume)
				}
				onPreview={onPreview}
			/>
			<div className="notifConfig__channels">
				{/* Banner: off / temporary / persistent (requireInteraction —
				    Chromium only; Firefox/Safari fall back to temporary). */}
				<OrisoSelect
					className="notifConfig__banner"
					label={t('profile.notifications.config.banner.label')}
					value={value.banner}
					disabled={bannerOff}
					fullWidth={false}
					size="small"
					sx={{ minWidth: 220 }}
					inputProps={{
						'aria-describedby': bannerOff ? reasonId : undefined,
						'data-cy': `notif-banner-${area}-${kind}`
					}}
					onChange={(e) =>
						onChange(
							area,
							kind,
							'banner',
							e.target.value as BannerMode
						)
					}
					options={[
						{
							value: 'off',
							label: t('profile.notifications.config.banner.off')
						},
						{
							value: 'temporary',
							label: t(
								'profile.notifications.config.banner.temporary'
							)
						},
						{
							value: 'persistent',
							label: t(
								'profile.notifications.config.banner.persistent'
							)
						}
					]}
				/>
			</div>
			{reasonKey && (
				<p
					id={reasonId}
					className="notifConfig__reason"
					data-cy={`notif-reason-${area}-${kind}`}
				>
					{t(reasonKey)}
				</p>
			)}
		</div>
	);
};

/* ------------------------------------------------------------------ *
 * Presentational body (tabs + rows)
 * ------------------------------------------------------------------ */

export interface NotificationConfigViewProps {
	config: NotificationConfig;
	activeArea: NotificationArea;
	onEmailPreferencesClick?: (
		event: React.MouseEvent<HTMLAnchorElement>
	) => void;
	onAreaChange: (area: NotificationArea) => void;
	onChange: (
		area: NotificationArea,
		kind: NotificationKind,
		field: keyof KindConfig,
		value: SoundId | BannerMode | boolean | number
	) => void;
	onPreview: (soundId: SoundId, volume: number) => void;
	/** False when the settings screen has no email panel for this user. */
	showEmailLink?: boolean;
	/**
	 * Whose events the rows can fire: rows that never fire for the role are
	 * hidden, rows without a producer yet are disabled with a reason. Undefined
	 * (user data still loading) shows every row live, without the counsellor-only
	 * Live-Chat row (FE#1470).
	 */
	role: NotificationRole | undefined;
}

export const NotificationConfigView = ({
	config,
	activeArea,
	onEmailPreferencesClick,
	onAreaChange,
	onChange,
	onPreview,
	showEmailLink = true,
	role
}: NotificationConfigViewProps) => {
	const { t } = useTranslation();
	const areas = visibleAreas(
		role,
		NOTIFICATION_AREAS,
		(area) => AREA_KINDS[area]
	);
	// A tab that is empty for this role is not offered; fall back to the first.
	const shownArea = areas.includes(activeArea) ? activeArea : areas[0];
	return (
		<div
			className="notifConfig"
			data-cy="notif-config"
			data-tour-target="settings-notify-areas"
		>
			<p className="notifConfig__intro">
				{t('profile.notifications.config.intro')}
			</p>
			{showEmailLink && (
				<p className="notifConfig__emailNote">
					<a
						href={`${EMAIL_PREFERENCES_PATH}#email-notifications`}
						onClick={onEmailPreferencesClick}
					>
						{t(
							'profile.notifications.title',
							'E-Mail-Benachrichtigungen'
						)}
					</a>
				</p>
			)}

			<div className="notifConfig__tabs" role="tablist">
				{areas.map((area) => {
					const disabled = DISABLED_AREAS.includes(area);
					return (
						<button
							key={area}
							type="button"
							role="tab"
							aria-selected={area === shownArea}
							disabled={disabled}
							className={
								'notifConfig__tab' +
								(area === shownArea
									? ' notifConfig__tab--active'
									: '') +
								(disabled ? ' notifConfig__tab--disabled' : '')
							}
							onClick={() => !disabled && onAreaChange(area)}
							data-cy={`notif-tab-${area}`}
						>
							{t(`profile.notifications.config.area.${area}`)}
						</button>
					);
				})}
			</div>

			<div className="notifConfig__rows">
				{AREA_KINDS[shownArea]
					.filter(
						(kind) =>
							rowAvailability(role, shownArea, kind)
								.visibility !== 'hidden'
					)
					.map((kind) => (
						<KindRow
							key={kind}
							area={shownArea}
							kind={kind}
							role={role}
							value={config[shownArea][kind]}
							onChange={onChange}
							onPreview={onPreview}
						/>
					))}
			</div>

			{/* Feature-signal dummy (FE#590): alarm-clock mode micro-survey.
			    Votes are a UI demo — the backend vote API is US#544. */}
			{shownArea === 'timeCritical' && <WeckerSignalCard />}
		</div>
	);
};

const WeckerSignalCard = () => {
	const { t } = useTranslation();
	const [voted, setVoted] = useState(false);
	return (
		<div className="notifConfig__signalCard" data-cy="notif-wecker-card">
			<strong className="notifConfig__signalTitle">
				{t('profile.notifications.config.wecker.title')}
			</strong>
			<p className="notifConfig__signalText">
				{t('profile.notifications.config.wecker.text')}
			</p>
			{voted ? (
				<p
					className="notifConfig__signalThanks"
					data-cy="notif-wecker-thanks"
				>
					{t('profile.notifications.config.wecker.thanks')}
				</p>
			) : (
				<div className="notifConfig__signalVotes">
					<button
						type="button"
						className="notifConfig__signalVote"
						onClick={() => setVoted(true)}
						data-cy="notif-wecker-up"
					>
						👍 {t('profile.notifications.config.wecker.upvote')}
					</button>
					<button
						type="button"
						className="notifConfig__signalVote"
						onClick={() => setVoted(true)}
						data-cy="notif-wecker-down"
					>
						👎 {t('profile.notifications.config.wecker.downvote')}
					</button>
				</div>
			)}
		</div>
	);
};

/* ------------------------------------------------------------------ *
 * Container (dialog chrome + confirm/cancel + preview playback)
 * ------------------------------------------------------------------ */

interface NotificationConfigDialogProps {
	open: boolean;
	config: NotificationConfig;
	onConfirm: (config: NotificationConfig) => void;
	onClose: () => void;
	/** False when the settings screen has no email panel for this user. */
	showEmailLink?: boolean;
	role: NotificationRole | undefined;
}

export const NotificationConfigDialog = ({
	open,
	config,
	onConfirm,
	onClose,
	showEmailLink = true,
	role
}: NotificationConfigDialogProps) => {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const [draft, setDraft] = useState<NotificationConfig>(config);
	const [activeArea, setActiveArea] = useState<NotificationArea>('requests');
	const [discardTarget, setDiscardTarget] = useState<string | null>(null);
	const [confirmDiscard, setConfirmDiscard] = useState(false);

	React.useEffect(() => {
		if (open) {
			setDraft(config);
			setActiveArea('requests');
			setDiscardTarget(null);
			setConfirmDiscard(false);
		}
	}, [open, config]);

	const isDirty = JSON.stringify(draft) !== JSON.stringify(config);

	const leave = (target: string | null) => {
		if (isDirty) {
			setDiscardTarget(target);
			setConfirmDiscard(true);
			return;
		}
		onClose();
		if (target) navigate(target);
	};

	const openEmailPreferences = (
		event: React.MouseEvent<HTMLAnchorElement>
	) => {
		event.preventDefault();
		leave(`${EMAIL_PREFERENCES_PATH}#email-notifications`);
	};

	const discardAndLeave = () => {
		setConfirmDiscard(false);
		onClose();
		if (discardTarget) navigate(discardTarget);
	};

	const handleChange = useCallback(
		(
			area: NotificationArea,
			kind: NotificationKind,
			field: keyof KindConfig,
			value: SoundId | BannerMode | boolean | number
		) => {
			setDraft((prev) => ({
				...prev,
				[area]: {
					...prev[area],
					[kind]: { ...prev[area][kind], [field]: value }
				}
			}));
		},
		[]
	);

	const handlePreview = useCallback((soundId: SoundId, volume: number) => {
		previewNotificationSound(soundId, volume);
	}, []);

	return (
		<>
			<M3Dialog
				open={open}
				onClose={() => leave(null)}
				title={t('profile.notifications.config.title')}
				icon={<NotificationSettingsIcon />}
				closeLabel={t('app.close')}
				width={620}
				actions={[
					{
						label: t('profile.notifications.config.cancel'),
						onClick: () => leave(null),
						testId: 'notif-cancel'
					},
					{
						label: t('profile.notifications.config.confirm'),
						onClick: () => onConfirm(draft),
						primary: true,
						testId: 'notif-confirm'
					}
				]}
			>
				<NotificationConfigView
					config={draft}
					activeArea={activeArea}
					onEmailPreferencesClick={openEmailPreferences}
					onAreaChange={setActiveArea}
					onChange={handleChange}
					onPreview={handlePreview}
					showEmailLink={showEmailLink}
					role={role}
				/>
			</M3Dialog>
			<M3Dialog
				open={confirmDiscard}
				onClose={() => setConfirmDiscard(false)}
				title={t('profile.notifications.config.discardChanges.title')}
				description={t(
					'profile.notifications.config.discardChanges.description'
				)}
				closeLabel={t('app.close')}
				actions={[
					{
						label: t('profile.notifications.config.cancel'),
						onClick: () => setConfirmDiscard(false),
						testId: 'notif-keep-editing'
					},
					{
						label: t(
							'profile.notifications.config.discardChanges.discard'
						),
						onClick: discardAndLeave,
						primary: true,
						testId: 'notif-discard-changes'
					}
				]}
			/>
		</>
	);
};
