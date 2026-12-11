import * as React from 'react';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { useContext, useState } from 'react';
import { TenantContext } from '../../globalState';
import './header.styles';
import { useTranslation } from 'react-i18next';
import { useAtomValue } from 'jotai';
import { agencyLogoAtom } from '../../store/agencyLogoAtom';
import { UIVersionToggle } from '../uiVersionToggle/UIVersionToggle';
import { usePracticeActive } from '../../practice';
import { tenantLogoAlt, tenantLogoSrc } from '../../utils/tenantLogoSrc';

export const Header = () => {
	const { t: translate } = useTranslation();
	const { tenant } = useContext(TenantContext);
	const agencyLogo = useAtomValue(agencyLogoAtom);
	// Practice (FE#1622): one click would open Element with every real room.
	const isPracticing = usePracticeActive();
	// ORISO-Frontend#2926, decision A option 2 (product owner, 11 Dec 2026):
	// the agency logo wins, else the Träger logo, else the claim; the title is
	// the Träger name, with the app title as fallback.
	const tenantName = tenant?.name?.trim();
	const logoSrc = agencyLogo ? undefined : tenantLogoSrc(tenant);
	// A logo that fails to load falls back to the claim.
	const [brokenLogo, setBrokenLogo] = useState<string>();
	const tenantLogo = logoSrc === brokenLogo ? undefined : logoSrc;

	return (
		<header className="header">
			{tenantName ? (
				<Headline semanticLevel="2" text={tenantName} plainText />
			) : (
				<Headline semanticLevel="2" text={translate('app.title')} />
			)}
			<div className="header__right">
				{!isPracticing && <UIVersionToggle />}
				{agencyLogo ? (
					<img
						src={agencyLogo}
						className="header__logo"
						alt={translate('app.logo')}
					/>
				) : tenantLogo ? (
					<img
						src={tenantLogo}
						className="header__logo"
						alt={tenantLogoAlt(translate, tenantName)}
						onError={() => setBrokenLogo(tenantLogo)}
					/>
				) : (
					<Text
						type="standard"
						text={tenant?.content?.claim || translate('app.claim')}
					/>
				)}
			</div>
		</header>
	);
};
