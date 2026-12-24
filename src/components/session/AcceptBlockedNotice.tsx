import * as React from 'react';
import { useTranslation } from 'react-i18next';

const DETAIL_BY_REASON = new Map([
	['CENTRE_LEGAL_TEXTS_MISSING', 'enquiry.acceptBlocked.legalTexts'],
	['CENTRE_INACTIVE', 'enquiry.acceptBlocked.inactive'],
	['DPA_NEW_COUNSELLING_NOT_ALLOWED', 'enquiry.acceptBlocked.agreement']
]);

/**
 * Takes the place of "Accept" on a waiting live chat this counsellor cannot
 * accept right now (#3138). A reason this version does not know yet still
 * tells them that the centre is blocked.
 */
export const AcceptBlockedNotice = ({ reason }: { reason: string }) => {
	const { t: translate } = useTranslation();
	return (
		<output className="session__readOnlyNote" data-cy="accept-blocked">
			<strong>{translate('enquiry.acceptBlocked.title')}</strong>{' '}
			{translate(
				DETAIL_BY_REASON.get(reason) ?? 'enquiry.acceptBlocked.other'
			)}
		</output>
	);
};
