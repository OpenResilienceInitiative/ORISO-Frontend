import * as React from 'react';
import { useContext } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
	ActiveSessionContext,
	AUTHORITIES,
	hasUserAuthority,
	LocaleContext,
	UserDataContext
} from '../globalState';
import { ChatMenuDropdownItemContent } from '../components/chatMenuDropdown/ChatMenuDropdown';
import { appTitle, useCaseAddonApps } from './addonRegistry';
import { localizedText } from './addonLink';
import { AddonBadge } from './AddonBadge';
import { AddonIcon } from './AddonIcon';
import { addonActionId, withAddonPanel } from './addonPanel';
import { addonCaseContext, addonMenuSlot } from './addonCaseContext';
import './addons.styles';

interface AddonSessionMenuItemsProps {
	/** Closes the menu before the app opens beside the chat. */
	onSelect: () => void;
}

/**
 * Entries of add-on apps in a chat's menu (`asker.session-menu`, `consultant.session-menu`, and
 * `consultant.chat-menu` in a counsellor's group chat); each opens its app in the side panel
 * beside the chat. Clients get no entries in group chats.
 */
export const AddonSessionMenuItems = ({
	onSelect
}: AddonSessionMenuItemsProps) => {
	const activeSession = useContext(ActiveSessionContext)?.activeSession;
	const userData = useContext(UserDataContext)?.userData;
	const locale = useContext(LocaleContext)?.locale ?? 'de';
	const location = useLocation();
	const navigate = useNavigate();
	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	const slot = isConsultant
		? addonMenuSlot(activeSession?.isGroup)
		: 'asker.session-menu';
	const apps = useCaseAddonApps(
		slot,
		isConsultant || !activeSession?.isGroup
			? addonCaseContext(activeSession)
			: {}
	);

	return (
		<>
			{apps.map(({ addon, app }) => {
				const title = appTitle(app, locale);
				return (
					<button
						key={`${addon.name}/${app.id}`}
						type="button"
						className="sessionMenu__item chatMenuDropdown__item"
						data-addon-action={addonActionId(addon.name, app.id)}
						data-addon-menu-entry=""
						data-cy="session-menu-addon"
						onClick={() => {
							onSelect();
							navigate({
								pathname: location.pathname,
								search: withAddonPanel(location.search, {
									addonName: addon.name,
									appId: app.id,
									slot
								})
							});
						}}
					>
						<ChatMenuDropdownItemContent
							icon={
								<AddonIcon
									icon={app.icon}
									className="addonMenuEntry__icon"
								/>
							}
							title={
								<>
									{title}
									<AddonBadge badge={app.badge} />
								</>
							}
							description={localizedText(app.description, locale)}
						/>
					</button>
				);
			})}
		</>
	);
};
