import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useOpenTwoFactorSettings } from '../../hooks/useOpenTwoFactorSettings';
import { UserDataContext } from '../../globalState';
import { BUTTON_TYPES } from '../button/Button';
import { Overlay, OVERLAY_FUNCTIONS } from '../overlay/Overlay';
import './twoFactorNag.styles';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../hooks/useAppConfig';
import { STORAGE_KEY_2FA, useDevToolbar } from '../devToolbar/DevToolbar';
import { OVERLAY_TWO_FACTOR_NAG } from '../../globalState/interfaces/AppConfig/OverlaysConfigInterface';
import {
	AUTHORITIES,
	hasUserAuthority
} from '../../globalState/helpers/stateHelpers';
import {
	dismissTwoFactorRecommendation,
	useEnquirySentSinceSignIn,
	useTwoFactorRecommendationDismissed
} from '../../services/twoFactorRecommendationState';
import { isLiveChatGuest } from '../../utils/liveChatGuest';
import { useAskerHasEnquiry } from '../../hooks/useAskerHasEnquiry';
import { useCallInProgress } from '../call/useCallInProgress';

/**
 * ADR-047, option C (product owner, 10 Dec 2026): 2FA stays optional for
 * advice seekers. An asker with at least one enquiry and no second factor gets
 * a recommendation from the next visit on, once per browser session and per
 * account — never in the session the enquiry was sent in, which stays free of
 * the 2FA invitation (decision of 14 Oct 2026). Never a deadline. Anonymous
 * and temporary accounts are left alone.
 */
const ASKER_RECOMMENDATION = {
	title: 'twoFactorAuth.nag.title',
	copy: 'twoFactorAuth.nag.copy',
	showClose: true,
	// Same follow-on as the asker's "Zugang schützen": save the recovery key.
	showBackupKey: true
};

interface TwoFactorNagProps {}

/**
 * Dismissals live in sessionStorage: the nag may re-appear in a new browser
 * session but must not force-open on every full page load (#841).
 */
export const TWO_FACTOR_NAG_DISMISSED_KEY = 'twoFactorNagDismissed';

export const TwoFactorNag: React.FC<TwoFactorNagProps> = () => {
	const { t: translate } = useTranslation();
	const openTwoFactorSettings = useOpenTwoFactorSettings();
	const location = useLocation();
	// The call lies above every dialog and would cover this one's buttons, so
	// the nag waits until the call is over.
	const callInProgress = useCallInProgress();

	const settings = useAppConfig();
	const { userData } = useContext(UserDataContext);
	const { getDevToolbarOption } = useDevToolbar();
	const [isShownTwoFactorNag, setIsShownTwoFactorNag] = useState(false);
	const [forceHideTwoFactorNag, setForceHideTwoFactorNag] = useState(
		() => sessionStorage.getItem(TWO_FACTOR_NAG_DISMISSED_KEY) === 'true'
	);
	const askerId = userData?.userId ?? '';
	const enquirySentSinceSignIn = useEnquirySentSinceSignIn(askerId);
	// Someone who had a second factor in this visit (and just turned it off)
	// is not nagged about it on the spot.
	const isSecondFactorActive = !!userData?.twoFactorAuth?.isActive;
	const [hadSecondFactor, setHadSecondFactor] = useState(false);
	// Derived during render (React's "adjusting state on a prop change").
	if (isSecondFactorActive && !hadSecondFactor) setHadSecondFactor(true);
	// …and kept until the next sign-in, so a reload after turning 2FA off
	// does not bring the recommendation straight back.
	const isRecommendableAsker =
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		!isLiveChatGuest(userData) &&
		!userData?.temporaryAccount;
	useEffect(() => {
		if (isRecommendableAsker && isSecondFactorActive && askerId)
			dismissTwoFactorRecommendation(askerId);
	}, [isRecommendableAsker, isSecondFactorActive, askerId]);
	const askerHasEnquiry = useAskerHasEnquiry(
		isRecommendableAsker &&
			!!userData?.twoFactorAuth?.isEnabled &&
			!userData?.twoFactorAuth?.isActive
	);
	// "Später" holds per account in every tab until the next sign-in. Kept in
	// memory too, so a refused storage write still closes the nag.
	const [dismissedAskers, setDismissedAskers] = useState<string[]>([]);
	const storedDismissal = useTwoFactorRecommendationDismissed(askerId);
	const askerDismissed = dismissedAskers.includes(askerId) || storedDismissal;
	const [message, setMessage] = useState<{
		title: string;
		copy: string;
		showClose: boolean;
		showBackupKey?: boolean;
	}>({
		title: 'twoFactorAuth.nag.obligatory.moment.title',
		copy: 'twoFactorAuth.nag.obligatory.moment.copy',
		showClose: true
	});

	useEffect(() => {
		let todaysDate = new Date(Date.now());

		if (
			isRecommendableAsker &&
			askerHasEnquiry &&
			!enquirySentSinceSignIn &&
			!hadSecondFactor &&
			userData.twoFactorAuth?.isEnabled &&
			!userData.twoFactorAuth?.isActive &&
			!location.state?.openTwoFactor &&
			!askerDismissed &&
			// The dev-toolbar "2FA Dialog" switch silences both nags.
			getDevToolbarOption(STORAGE_KEY_2FA) === '1'
		) {
			setIsShownTwoFactorNag(true);
			setMessage(ASKER_RECOMMENDATION);
		} else if (
			hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
			userData.twoFactorAuth?.isEnabled &&
			!userData.twoFactorAuth?.isActive &&
			!location.state?.openTwoFactor &&
			!forceHideTwoFactorNag &&
			todaysDate >= settings.twofactor.startObligatoryHint &&
			getDevToolbarOption(STORAGE_KEY_2FA) === '1'
		) {
			// Obligatory phase: show the nag on top of the requested view
			// instead of redirecting — deep links must keep their navigation
			// target, and a non-closable overlay would block every view
			// underneath it (#841).
			const configuredMessage =
				todaysDate >= settings.twofactor.dateTwoFactorObligatory
					? (settings.twofactor.messages[1] ??
						settings.twofactor.messages[0])
					: settings.twofactor.messages[0];
			setIsShownTwoFactorNag(true);
			setMessage({ ...configuredMessage, showClose: true });
		} else {
			setIsShownTwoFactorNag(false);
		}
	}, [
		userData,
		isRecommendableAsker,
		askerHasEnquiry,
		askerDismissed,
		enquirySentSinceSignIn,
		hadSecondFactor,
		forceHideTwoFactorNag,
		settings.twofactor.startObligatoryHint,
		settings.twofactor.dateTwoFactorObligatory,
		settings.twofactor.messages,
		getDevToolbarOption,
		location
	]);

	const handleTwoFactorNag = useCallback(
		(val) => {
			if (isRecommendableAsker) {
				if (val) {
					dismissTwoFactorRecommendation(askerId);
					setDismissedAskers((ids) => [...ids, askerId]);
				}
				return;
			}
			setForceHideTwoFactorNag(val);
			if (val) {
				sessionStorage.setItem(TWO_FACTOR_NAG_DISMISSED_KEY, 'true');
			}
		},
		[askerId, isRecommendableAsker]
	);

	const closeTwoFactorNag = async () => {
		handleTwoFactorNag(true);
		setIsShownTwoFactorNag(false);
	};

	const handleOverlayAction = (buttonFunction: string) => {
		if (buttonFunction === OVERLAY_FUNCTIONS.REDIRECT) {
			if (message.showBackupKey)
				openTwoFactorSettings({ showBackupKey: true });
			else openTwoFactorSettings();
			handleTwoFactorNag(true);
			setIsShownTwoFactorNag(false);
		}
		if (buttonFunction === OVERLAY_FUNCTIONS.CLOSE) {
			handleTwoFactorNag(true);
			setIsShownTwoFactorNag(false);
		}
	};

	if (!isShownTwoFactorNag || callInProgress) return <></>;

	return (
		<Overlay
			name={OVERLAY_TWO_FACTOR_NAG}
			className="twoFactorNag"
			handleOverlayClose={message.showClose ? closeTwoFactorNag : null}
			handleOverlay={handleOverlayAction}
			item={{
				headline: translate(message.title, {
					date: settings.twofactor.dateTwoFactorObligatory.toLocaleDateString(
						'de-DE'
					)
				}),
				copy: translate(message.copy, {
					date1: settings.twofactor.dateTwoFactorObligatory.toLocaleDateString(
						'de-DE'
					),
					date2: settings.twofactor.dateTwoFactorObligatory.toLocaleDateString(
						'de-DE'
					)
				}),
				buttonSet: message.showClose
					? [
							{
								label: translate(
									'twoFactorAuth.nag.button.later'
								),
								function: OVERLAY_FUNCTIONS.CLOSE,
								type: BUTTON_TYPES.SECONDARY
							},
							{
								label: translate(
									'twoFactorAuth.nag.button.protect'
								),
								function: OVERLAY_FUNCTIONS.REDIRECT,
								type: BUTTON_TYPES.PRIMARY
							}
						]
					: [
							{
								label: translate(
									'twoFactorAuth.nag.button.protect'
								),
								function: OVERLAY_FUNCTIONS.REDIRECT,
								type: BUTTON_TYPES.PRIMARY
							}
						]
			}}
		/>
	);
};
