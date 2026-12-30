import * as React from 'react';
import { useContext } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ActiveSessionContext, LocaleContext } from '../globalState';
import { appTitle, useCaseAddonApps } from './addonRegistry';
import { badgeText } from './addonLink';
import { AddonBadge } from './AddonBadge';
import { AddonIcon } from './AddonIcon';
import { addonActionId, parseAddonPanel, withAddonPanel } from './addonPanel';
import './addons.styles';

/** The counsellor's add-on apps of the case view header (`consultant.session`). */
export const useAddonSessionActionApps = () => {
	const activeSession = useContext(ActiveSessionContext)?.activeSession;
	return useCaseAddonApps('consultant.session', {
		agencyId: activeSession?.item?.agencyId,
		sessionId: activeSession?.item?.id
	});
};

/**
 * What the session menu's button announces while the header actions live in
 * the menu: the summed badges and, per app with a badge, its title and count.
 */
export const useAddonSessionActionsBadge = (inMenu: boolean) => {
	const { t: translate } = useTranslation();
	const apps = useAddonSessionActionApps();
	const locale = useContext(LocaleContext)?.locale ?? 'de';
	const withBadge = inMenu
		? apps.filter(({ app }) => badgeText(app.badge))
		: [];
	return {
		count: withBadge.reduce(
			(sum, { app }) => sum + Math.floor(Number(app.badge)),
			0
		),
		labels: withBadge.map(
			({ app }) =>
				`${appTitle(app, locale)}: ${translate('addons.badge', { count: app.badge })}`
		)
	};
};

/** Buttons in the case view header that open the counsellor's add-on apps as side panel. */
export const AddonSessionActions = () => {
	const { t: translate } = useTranslation();
	const apps = useAddonSessionActionApps();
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
												slot: 'consultant.session'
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
