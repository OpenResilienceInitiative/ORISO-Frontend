import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ReadOnlyComposerNotice } from './ReadOnlyComposerNotice';

/**
 * Takes the composer's place once the access of a direct-link guest expired
 * (`isGuestAccessExpired`; product decision of 23 Dec 2026, FE#2974). The
 * chat stays with the counsellor, but the guest never reads an answer.
 */
export const GuestAccessExpiredNotice = () => {
	const { t: translate } = useTranslation();
	return (
		<ReadOnlyComposerNotice
			testId="guest-access-expired-notice"
			message={translate('temporaryAccount.expiredNotice')}
		/>
	);
};
