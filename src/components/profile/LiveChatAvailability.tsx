import * as React from 'react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Headline } from '../headline/Headline';
import { Switch } from '../Switch';
import { Text } from '../text/Text';
import { M3Checkbox } from '../M3Checkbox';
import {
	useLiveChatAvailable,
	useLiveChatViaSidebar
} from '../../utils/liveChatToggle';
import { LIVE_CHAT_AVAILABILITY_LOSS_TEXT_KEYS } from '../app/useLiveChatAvailabilityLossNotice';
import {
	usePracticeLiveChatAvailability,
	useWatchOnlyLiveChatTour
} from '../../practice/practiceLiveChatAvailability';
import './liveChatAvailability.styles.scss';

export const LiveChatAvailability = () => {
	const { t: translate } = useTranslation();
	const navigate = useNavigate();
	const watchOnly = useWatchOnlyLiveChatTour();
	// While practising, the switch shows and flips a practice-only state
	// (FE#2545): no API call, no shared preference.
	const realAvailability = useLiveChatAvailable();
	const [
		liveChatAvailable,
		setLiveChatAvailable,
		{ loading, pending, error, lostReason }
	] = usePracticeLiveChatAvailability(realAvailability);
	const [liveChatViaSidebar, setLiveChatViaSidebar] = useLiveChatViaSidebar();

	const handleToggle = useCallback(
		async (checked: boolean) => {
			try {
				await setLiveChatAvailable(checked);
				if (checked) {
					navigate(
						'/sessions/consultant/sessionPreview?chip=liveChat'
					);
				}
			} catch {
				// Keep the backend-acknowledged state; the message below is localized.
			}
		},
		[navigate, setLiveChatAvailable]
	);

	return (
		<div
			id="liveChatAvailability"
			className="absenceForm liveChatAvailability"
		>
			<div className="profile__content__title">
				<Headline
					text={translate('profile.functions.liveChat.title')}
					semanticLevel="5"
				/>
			</div>
			<div className="generalInformation">
				<Text
					text={translate('profile.functions.liveChat.description')}
					type="infoLargeAlternative"
				/>
				{/* Original 1.0 availability toggle. When the consultant chooses
				    to control availability from the navigation rail (checkbox
				    below), this toggle is disabled — it then only mirrors the
				    current state, and the rail becomes the control. */}
				{/* The tour points at this row, not the tall card: on a phone
				    the card is taller than the screen (FE#2342). */}
				<div
					className="liveChatAvailability__row"
					data-tour-target="livechat-availability-settings"
				>
					{/* The practice tour's anchor sits on the control the
					    counsellor actually uses: here, or on the rail. */}
					<span
						className="liveChatAvailability__control"
						data-tour-target={
							liveChatViaSidebar
								? undefined
								: 'livechat-availability-control'
						}
					>
						<Switch
							onChange={handleToggle}
							checked={liveChatAvailable}
							disabled={
								watchOnly ||
								liveChatViaSidebar ||
								loading ||
								pending
							}
							aria-label={translate(
								'profile.functions.liveChat.toggleLabel'
							)}
						/>
					</span>
					<Text
						text={translate(
							'profile.functions.liveChat.toggleLabel'
						)}
						type="standard"
					/>
					{lostReason ? (
						<Text
							text={translate(
								LIVE_CHAT_AVAILABILITY_LOSS_TEXT_KEYS[
									lostReason
								]
							)}
							type="standard"
						/>
					) : (
						error && (
							<Text
								text={translate(
									'error.statusCodes.500.description'
								)}
								type="standard"
							/>
						)
					)}
				</div>
				{/* New preference: move the availability control into the nav
				    rail: the switch above is then disabled and only mirrors
				    the state. One label, one short line (Frank, 2 Dec 2026). */}
				<div
					className="liveChatAvailability__viaSidebar"
					data-tour-target="livechat-sidebar-preference"
				>
					<M3Checkbox
						checked={liveChatViaSidebar}
						disabled={watchOnly}
						dataCy="liveChatViaSidebar"
						describedBy="liveChatViaSidebarHint"
						label={translate(
							'profile.functions.liveChat.viaSidebar.label'
						)}
						onChange={(next) => {
							// Saved in the profile; on failure the hook rolls
							// the checkbox back to the stored value.
							setLiveChatViaSidebar(next).catch(() => undefined);
						}}
					/>
					<p
						id="liveChatViaSidebarHint"
						className="liveChatAvailability__hint"
					>
						{translate(
							'profile.functions.liveChat.viaSidebar.description'
						)}
					</p>
				</div>
			</div>
		</div>
	);
};
