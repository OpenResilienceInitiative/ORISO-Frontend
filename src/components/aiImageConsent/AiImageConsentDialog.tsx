import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { useResponsive } from '../../hooks/useResponsive';
import { ReactComponent as AiImageCheckIcon } from '../../resources/img/icons/ai-image-check.svg';
import './aiImageConsent.styles.scss';

export interface AiImageConsentDialogProps {
	open: boolean;
	/** The consent is being stored; the confirm action shows it. */
	busy?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
	/**
	 * Forwarding: the names of the chats the picture goes to. Unset for a
	 * picture sent in the open conversation.
	 */
	forwardTo?: string;
	/** Stories pin the phone presentation; the app reads the viewport. */
	bottomSheet?: boolean;
}

/**
 * #2976: the notice before the first picture in a room with the AI image
 * check on. Asked once per person and room; until it is confirmed nothing is
 * uploaded, and "Abbrechen" uploads nothing.
 */
export const AiImageConsentDialog = ({
	open,
	busy = false,
	onConfirm,
	onCancel,
	forwardTo,
	bottomSheet
}: AiImageConsentDialogProps) => {
	const { t: translate } = useTranslation();
	const { untilM } = useResponsive();
	return (
		<M3Dialog
			open={open}
			onClose={onCancel}
			closeLabel={translate('app.close')}
			bottomSheet={bottomSheet ?? untilM}
			icon={
				<AiImageCheckIcon
					className="aiImageConsent__icon"
					aria-hidden="true"
					focusable="false"
				/>
			}
			title={translate(
				forwardTo
					? 'aiImageConsent.dialog.forwardTitle'
					: 'aiImageConsent.dialog.title'
			)}
			description={translate('aiImageConsent.dialog.notice')}
			actions={[
				{ label: translate('app.cancel'), onClick: onCancel },
				{
					label: translate('aiImageConsent.dialog.confirm'),
					onClick: onConfirm,
					primary: true,
					busy,
					disabled: busy
				}
			]}
		>
			<p className="aiImageConsent__text">
				{forwardTo
					? translate('aiImageConsent.dialog.forwardDetails', {
							names: forwardTo
						})
					: translate('aiImageConsent.dialog.details')}
			</p>
		</M3Dialog>
	);
};
