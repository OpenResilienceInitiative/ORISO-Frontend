import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { Switch } from '../Switch';
import { Button, BUTTON_TYPES } from '../button/Button';
import { useResponsive } from '../../hooks/useResponsive';
import type { MediaAiConsent } from '../../api/apiMediaAiConsent';
import type { MediaAiConsentStatus } from './mediaAiConsentStore';
import './aiImageConsent.styles.scss';

export interface AiImageConsentRowProps {
	/** The room this consent is for, where the dialog lists several. */
	label?: string;
	consent: MediaAiConsent | undefined;
	status: MediaAiConsentStatus;
	/** A change is being stored; the switch waits. */
	busy?: boolean;
	/** Taken back, but not stored: `onRetry` tries that again. */
	withdrawalFailed?: boolean;
	/** Tries again what failed: reading or withdrawing the consent. */
	onRetry?: () => void;
	onChange: (consented: boolean) => void;
}

/** One room's consent to the AI image check: its state and the switch. */
export const AiImageConsentRow = ({
	label,
	consent,
	status,
	busy = false,
	withdrawalFailed = false,
	onRetry,
	onChange
}: AiImageConsentRowProps) => {
	const { t: translate, i18n } = useTranslation();
	const formatDate = (value: string) => {
		const date = new Date(value);
		return Number.isNaN(date.getTime())
			? value
			: date.toLocaleDateString(i18n?.language?.split('@')[0]);
	};
	const stateText =
		status === 'loading'
			? translate('aiImageConsent.consents.loading')
			: status === 'error'
				? translate('aiImageConsent.consents.loadFailed')
				: withdrawalFailed
					? `${translate('aiImageConsent.error.title')}. ${translate('aiImageConsent.error.text')}`
					: consent?.consented
						? consent.consentedAt
							? translate('aiImageConsent.consents.givenOn', {
									date: formatDate(consent.consentedAt)
								})
							: translate('aiImageConsent.consents.given')
						: consent?.revokedAt
							? translate('aiImageConsent.consents.revokedOn', {
									date: formatDate(consent.revokedAt)
								})
							: translate('aiImageConsent.consents.notGiven');
	const title = [translate('aiImageConsent.consents.aiImageCheck'), label]
		.filter(Boolean)
		.join(' – ');
	return (
		<div className="aiImageConsent__row">
			<div className="aiImageConsent__rowText">
				<p className="aiImageConsent__rowTitle">{title}</p>
				<output className="aiImageConsent__rowState">
					{stateText}
				</output>
				{(status === 'error' || withdrawalFailed) && onRetry && (
					<Button
						item={{
							type: BUTTON_TYPES.LINK_INLINE,
							label: translate('message.submit.retry')
						}}
						buttonHandle={onRetry}
					/>
				)}
			</div>
			<Switch
				checked={Boolean(consent?.consented)}
				// Not known is not "not given": the switch must not offer to
				// give a consent that may be there already.
				disabled={busy || withdrawalFailed || status !== 'ready'}
				aria-label={title}
				onChange={(checked) => onChange(checked)}
			/>
		</div>
	);
};

export interface AiImageConsentsDialogProps {
	open: boolean;
	onClose: () => void;
	/** One `AiImageConsentRow` per room of the conversation. */
	children: React.ReactNode;
	bottomSheet?: boolean;
}

/**
 * #2976: "Einwilligungen" of one conversation, opened from its More menu.
 * Today it holds the consents to the AI image check, one per room; a switch
 * gives or revokes it for that room. Revoked, the next picture asks again.
 */
export const AiImageConsentsDialog = ({
	open,
	onClose,
	children,
	bottomSheet
}: AiImageConsentsDialogProps) => {
	const { t: translate } = useTranslation();
	const { untilM } = useResponsive();
	return (
		<M3Dialog
			open={open}
			onClose={onClose}
			closeLabel={translate('app.close')}
			bottomSheet={bottomSheet ?? untilM}
			title={translate('aiImageConsent.consents.title')}
			description={translate('aiImageConsent.consents.description')}
			actions={[
				{
					label: translate('app.close'),
					onClick: onClose,
					primary: true
				}
			]}
		>
			<div className="aiImageConsent__rows">
				<p className="aiImageConsent__text">
					{translate('aiImageConsent.dialog.notice')}
				</p>
				{children}
			</div>
		</M3Dialog>
	);
};
