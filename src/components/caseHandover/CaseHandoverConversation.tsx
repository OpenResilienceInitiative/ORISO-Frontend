import { UserDataContext } from '../../globalState/context/UserDataContext';
import { useStandingAccessPreference } from './useStandingAccessPreference';
import { StandingAccessPreference } from './StandingAccessPreference';
import { useNotificationChannels } from '../erstantwort/useNotificationChannels';
import * as React from 'react';
import NotificationsNoneOutlined from '@mui/icons-material/NotificationsNoneOutlined';
import './CaseHandoverConversation.styles.scss';
import {
	useEffect,
	useRef,
	useState,
	useContext,
	useLayoutEffect
} from 'react';
import { useTenant } from '../../globalState/provider/TenantProvider';
import { useTranslation } from 'react-i18next';
import { CaseHandoverConsentCard } from './CaseHandoverClientCards';
import { ErstantwortSequence } from '../erstantwort/ErstantwortSequence';
import { emailCollectionSetupPolicy } from '../erstantwort/notificationChannelPolicy';
import { NotificationSetupCollapse } from '../erstantwort/NotificationSetupMessage';

/** The caller keys this continuation by session, so transient setup never moves
 * into another conversation. Account/device settings remain their existing stores. */
export const CaseHandoverConversation = ({
	sessionId,
	conversationType,
	...consent
}: React.ComponentProps<typeof CaseHandoverConsentCard> & {
	sessionId?: number;
	conversationType?: string;
}) => {
	const { t } = useTranslation();
	const tenant = useTenant();
	const { userData } = useContext(UserDataContext);
	const channels = emailCollectionSetupPolicy(
		tenant?.settings,
		conversationType,
		userData
	);
	const future = useStandingAccessPreference(sessionId, true);
	const { consentEmailActive } = useNotificationChannels(
		channels.emailAllowed,
		channels.browserAllowed
	);
	const [notificationsOpen, setNotificationsOpen] = useState(false);
	const [recommendation, setRecommendation] = useState(false);
	const [setupStarted, setSetupStarted] = useState(false);
	const [focusRequest, setFocusRequest] = useState(0);
	const [ruleSaveFailed, setRuleSaveFailed] = useState(false);
	const notificationMessage = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		setNotificationsOpen(false);
		setRecommendation(false);
		setSetupStarted(false);
		setFocusRequest(0);
		setRuleSaveFailed(false);
	}, [sessionId, tenant?.id, userData?.userId]);

	useEffect(() => {
		if (!focusRequest) return;
		// The M3 dialog first completes its close transition and restores focus.
		const timer = window.setTimeout(() => {
			notificationMessage.current?.scrollIntoView?.({
				behavior: 'smooth',
				block: 'nearest'
			});
			notificationMessage.current?.focus();
		}, 300);
		return () => window.clearTimeout(timer);
	}, [focusRequest]);

	const recommendAfterStrengthening = (alwaysAsk: boolean) => {
		if (!alwaysAsk) setRecommendation(false);
		if (
			future.didStrengthen() &&
			channels.emailAllowed &&
			!consentEmailActive
		)
			setRecommendation(true);
	};
	/* Offered in the objection popup only while there is a rule to switch on
	   (product owner, 2 Dec 2026); saved with the same read-back as the
	   setting itself. */
	const alwaysAskInFuture =
		sessionId &&
		future.preference &&
		!future.preference.alwaysAskBeforeAdditionalAccess &&
		!future.saving
			? () => {
					setRuleSaveFailed(false);
					future
						.save(true)
						.then(recommendAfterStrengthening)
						.catch(() => setRuleSaveFailed(true));
				}
			: undefined;
	const futureControl = sessionId ? (
		<>
			{future.loading && (
				<p role="status">
					{t('caseHandover.standingPreference.loading')}
				</p>
			)}
			{future.error && !future.preference && (
				<div role="alert">
					<p>{t('caseHandover.error.failed')}</p>
					<button type="button" onClick={() => void future.load()}>
						{t('sessionList.reloadButton.label')}
					</button>
				</div>
			)}
			{future.preference && (
				<StandingAccessPreference
					conversationId={sessionId}
					alwaysAsk={
						future.preference.alwaysAskBeforeAdditionalAccess
					}
					disabled={future.loading || future.saving}
					onSave={future.save}
					onSaved={recommendAfterStrengthening}
				/>
			)}
		</>
	) : null;
	return (
		<>
			<CaseHandoverConsentCard
				{...consent}
				error={
					// '' means "no decision error" and must not hide this one.
					consent.error ||
					(ruleSaveFailed
						? t('caseHandover.standingPreference.saveFailed')
						: undefined)
				}
				onAlwaysAskInFuture={alwaysAskInFuture}
				futurePreference={futureControl}
				futurePreferenceInDialog={futureControl}
				onSetupNotifications={
					channels.emailAllowed || channels.browserAllowed
						? () => {
								setNotificationsOpen(true);
								setFocusRequest((value) => value + 1);
							}
						: undefined
				}
			/>
			{(notificationsOpen ||
				setupStarted ||
				(recommendation && !consentEmailActive)) &&
				(channels.emailAllowed || channels.browserAllowed) && (
					<div
						ref={notificationMessage}
						className="caseHandoverNotificationMessage"
						tabIndex={-1}
						role="region"
						aria-label={t(
							'caseHandover.consent.info.notificationsAction'
						)}
					>
						<ErstantwortSequence
							skipAnimation
							bausteine={[
								{
									id: 'handoverNotifications',
									body: '',
									headline: ''
								}
							]}
							slots={{
								handoverNotifications: (
									<>
										<h3 className="caseHandoverNotificationTitle">
											<NotificationsNoneOutlined
												aria-hidden
											/>
											{t(
												'caseHandover.consent.info.notificationsAction'
											)}
										</h3>
										<NotificationSetupCollapse
											startOpen
											requireConsentEmail={recommendation}
											onStart={() =>
												setSetupStarted(true)
											}
											isBrowserEnabled={
												channels.browserAllowed
											}
											isEmailEnabled={
												channels.emailAllowed
											}
										/>
									</>
								)
							}}
						/>
					</div>
				)}
		</>
	);
};
