import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { Switch } from '../Switch';
import { useResponsive } from '../../hooks/useResponsive';
import type { MediaAiConsent } from '../../api/apiMediaAiConsent';
import type { MediaAiConsentStatus } from './mediaAiConsentStore';
import './aiImageConsent.styles.scss';

export interface AiImageConsentsDialogProps {
	open: boolean;
	consent: MediaAiConsent | undefined;
	status: MediaAiConsentStatus;
	/** A change is being stored; the switch waits. */
	busy?: boolean;
	onChange: (consented: boolean) => void;
	onClose: () => void;
	bottomSheet?: boolean;
}

/**
 * #2976: "Einwilligungen" of one conversation, opened from its More menu.
 * Today it holds one consent, the AI image check; the switch gives or
 * revokes it for this room. Revoked, the next picture asks again.
 */
export const AiImageConsentsDialog = ({
	open,
	consent,
	status,
	busy = false,
	onChange,
	onClose,
	bottomSheet
}: AiImageConsentsDialogProps) => {
	const { t: translate, i18n } = useTranslation();
	const { untilM } = useResponsive();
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
			<div className="aiImageConsent__row">
				<div className="aiImageConsent__rowText">
					<p className="aiImageConsent__rowTitle">
						{translate('aiImageConsent.consents.aiImageCheck')}
					</p>
					<p className="aiImageConsent__text">
						{translate('aiImageConsent.dialog.notice')}
					</p>
					<output className="aiImageConsent__rowState">
						{stateText}
					</output>
				</div>
				<Switch
					checked={Boolean(consent?.consented)}
					disabled={busy || status === 'loading'}
					aria-label={translate(
						'aiImageConsent.consents.aiImageCheck'
					)}
					onChange={(checked) => onChange(checked)}
				/>
			</div>
		</M3Dialog>
	);
};
