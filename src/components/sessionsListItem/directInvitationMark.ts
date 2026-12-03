import {
	directLinkLabelKey,
	DirectLinkMedium
} from '../session/directLinkOrigin';
import { formatToDDMMYYYY } from '../../utils/dateHelpers';

type Translate = (key: string, options?: Record<string, string>) => string;

/**
 * Hover text of the channel icon on a Direkteinladung card (Frank, 1 Dec
 * 2026): "Direkteinladung · Video · seit 16.11.2026". The start is the
 * conversation's createDate — the day the person came in through the link.
 */
export const directInvitationTooltip = (
	medium: DirectLinkMedium,
	createDate: string | undefined,
	translate: Translate
): string => {
	const channel = translate(directLinkLabelKey(medium));
	const start = createDate ? Date.parse(createDate) : Number.NaN;
	if (Number.isNaN(start)) {
		return translate('sessionList.item.sessionType.directInvitationVia', {
			medium: channel
		});
	}
	return translate('sessionList.item.sessionType.directInvitationSince', {
		medium: channel,
		date: formatToDDMMYYYY(start, true)
	});
};
