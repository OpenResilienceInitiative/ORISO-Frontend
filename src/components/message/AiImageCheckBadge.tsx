import * as React from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { ReactComponent as AiImageCheckIcon } from '../../resources/img/icons/ai-image-check.svg';

export type AiImageCheckState = 'checking' | 'approved';

interface AiImageCheckBadgeProps {
	state: AiImageCheckState;
}

/**
 * Small safety mark in the bubble's time rail, next to the delivery checks.
 *
 * It only exists in rooms where the AI image check is switched on for the
 * Träger and chat type (ADR-019): there it tells sender and recipients that an
 * image was judged by the check before anyone saw it. A rejected image never
 * reaches this point; it stays the withheld tile of `AttachmentGate`.
 */
export const AiImageCheckBadge = ({ state }: AiImageCheckBadgeProps) => {
	const { t: translate } = useTranslation();
	const label = translate(`message.aiImageCheck.${state}`);

	return (
		<span
			className={clsx(
				'messageItem__aiImageCheck',
				`messageItem__aiImageCheck--${state}`
			)}
			title={label}
		>
			<AiImageCheckIcon aria-hidden focusable="false" />
			<span className="sr-only">{label}</span>
		</span>
	);
};

/**
 * "Bild sicher" under a picture the AI image check cleared (#2976). Text and
 * mark together, so the state never rests on the glyph alone.
 */
export const AiImageSafeLabel = () => {
	const { t: translate } = useTranslation();
	return (
		<span className="attachmentCard__aiSafe">
			<AiImageCheckIcon aria-hidden focusable="false" />
			{translate('attachments.aiImageCheck.safe')}
		</span>
	);
};
