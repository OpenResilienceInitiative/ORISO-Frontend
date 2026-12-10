import * as React from 'react';
import { useContext } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ActiveSessionContext, LocaleContext } from '../globalState';
import { appTitle, useCaseAddonApps } from './addonRegistry';
import { AddonBadge } from './AddonBadge';
import { AddonIcon } from './AddonIcon';
import { addonActionId, parseAddonPanel, withAddonPanel } from './addonPanel';
import { addonActionSlot, addonCaseContext } from './addonCaseContext';
import './addons.styles';

/**
 * Buttons in the header of a case view (`consultant.session`) or a group chat
 * (`consultant.chat`) that open the counsellor's add-on apps as side panel.
 */
export const AddonSessionActions = () => {
	const { t: translate } = useTranslation();
	const activeSession = useContext(ActiveSessionContext)?.activeSession;
	const slot = addonActionSlot(activeSession?.isGroup);
	const apps = useCaseAddonApps(slot, addonCaseContext(activeSession));
	const location = useLocation();
	const navigate = useNavigate();
	const locale = useContext(LocaleContext)?.locale ?? 'de';
	const open = parseAddonPanel(location.search);

	if (apps.length === 0) {
		return null;
	}
	return (
		<div className="addonActions">
			{apps.map(({ addon, app }) => {
				const active =
					open?.addonName === addon.name && open?.appId === app.id;
				const title = appTitle(app, locale);
				return (
					<button
						key={`${addon.name}/${app.id}`}
						type="button"
						className="addonActions__button"
						data-addon-action={addonActionId(addon.name, app.id)}
						aria-pressed={active}
						aria-label={
							app.badge && app.badge > 0
								? `${title}, ${translate('addons.badge', { count: app.badge })}`
								: undefined
						}
						onClick={() =>
							navigate({
								pathname: location.pathname,
								search: withAddonPanel(
									location.search,
									active
										? null
										: {
												addonName: addon.name,
												appId: app.id,
												slot
											}
								)
							})
						}
					>
						<AddonIcon
							icon={app.icon}
							className="addonActions__icon"
						/>
						<span>{title}</span>
						<AddonBadge badge={app.badge} decorative />
					</button>
				);
			})}
		</div>
	);
};
