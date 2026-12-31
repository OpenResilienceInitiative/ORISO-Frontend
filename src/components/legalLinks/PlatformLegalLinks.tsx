import * as React from 'react';
import { useContext } from 'react';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import LegalLinks from './LegalLinks';
import { LegalLinkButton } from './LegalLinkButton';
import './platformLegalLinks.styles.scss';

/**
 * Privacy policy and legal notice of the platform, for the signed-in app
 * (#3117). The same documents as the profile footer: no agency parameter, so
 * the centre's own texts never stand in (#1213). Each opens in a dialog, so
 * the reader keeps their chat.
 */
export const PlatformLegalLinks = ({ className }: { className?: string }) => {
	const legalLinks = useContext(LegalLinksContext);

	return (
		<div
			className={
				className
					? `platformLegalLinks ${className}`
					: 'platformLegalLinks'
			}
		>
			<LegalLinks legalLinks={legalLinks}>
				{(label, url, rawLabel) => (
					<LegalLinkButton
						label={label}
						rawLabel={rawLabel}
						url={url}
						scope="tenant"
						textClassName="platformLegalLinks__item"
					/>
				)}
			</LegalLinks>
		</div>
	);
};
