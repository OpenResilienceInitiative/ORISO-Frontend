import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useTenant } from '../../../';
import useDocumentTitle from '../../utils/useDocumentTitle';
import { LegalPageWrapper } from '../legalPageWrapper/LegalPageWrapper';
import { useLegalPageAgency } from './useLegalPageAgency';
import { withTraegerDpo } from '../../utils/traegerDpo';

export const Privacy = () => {
	const [t] = useTranslation();
	const tenant = useTenant();
	useDocumentTitle(t('profile.footer.dataprotection'));
	const agency = useLegalPageAgency('privacy');
	return (
		<LegalPageWrapper
			// Raw language map (new TenantService field) preferred: enables
			// client-side language resolution incl. machine-translation and
			// original-language notices. Falls back to the server-resolved
			// string on older backends; a missing/empty text shows the
			// platform note of the login popup.
			content={withTraegerDpo(
				tenant?.content?.privacy,
				tenant?.dataProtectionOfficer
			)}
			rawContent={withTraegerDpo(
				tenant?.content?.privacyLanguages,
				tenant?.dataProtectionOfficer
			)}
			loading={!tenant}
			kind="privacy"
			agency={agency}
			className={'terms'}
		/>
	);
};
