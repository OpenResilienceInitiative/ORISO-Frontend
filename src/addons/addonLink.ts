/** Where an add-on notification or calendar entry leads (contract `oriso-addon/v1`). */
export interface AddonLink {
	addon?: string | null;
	appId?: string | null;
	slot?: string | null;
	sessionId?: string | number | null;
}

/**
 * Ids an add-on notification's action hands to the app it opens (contract `oriso-addon/v1`,
 * section 1): at most 5, keys and values as the AddonService accepts them.
 */
export type AddonParams = Record<string, string>;

/** `?addonParams=<k=v&...>`: the params for the add-on app the URL opens. */
export const ADDON_PARAMS_PARAM = 'addonParams';

const MAX_ADDON_PARAMS = 5;
const ADDON_PARAM_KEY = /^[a-z][a-zA-Z0-9]{0,31}$/;
const ADDON_PARAM_VALUE = /^[A-Za-z0-9._:-]{1,64}$/;

/** The valid entries of untrusted params; anything else is dropped. */
export const sanitizeAddonParams = (
	params: AddonParams | undefined
): AddonParams =>
	Object.fromEntries(
		Object.entries(params ?? {})
			.filter(
				([key, value]) =>
					ADDON_PARAM_KEY.test(key) && ADDON_PARAM_VALUE.test(value)
			)
			.slice(0, MAX_ADDON_PARAMS)
	);

/** The params in a search string, or null when it carries none. */
export const parseAddonParams = (search: string): AddonParams | null => {
	const encoded = new URLSearchParams(search).get(ADDON_PARAMS_PARAM);
	if (encoded === null) return null;
	return sanitizeAddonParams(
		Object.fromEntries(new URLSearchParams(encoded))
	);
};

/** The search string without the add-on params. */
export const withoutAddonParams = (search: string): string => {
	const params = new URLSearchParams(search);
	params.delete(ADDON_PARAMS_PARAM);
	const next = params.toString();
	return next ? `?${next}` : '';
};

const addonParamsQuery = (params: AddonParams | undefined) => {
	const valid = sanitizeAddonParams(params);
	return Object.keys(valid).length
		? { [ADDON_PARAMS_PARAM]: new URLSearchParams(valid).toString() }
		: {};
};

export const DEFAULT_SESSIONS_BASE_PATH = '/sessions/consultant/sessionView';

export const addonAppPath = (addon: string, appId: string) =>
	`/addons/${encodeURIComponent(addon)}/${encodeURIComponent(appId)}`;

/** The text in the user's language, then German, then any language. */
export const localizedText = (
	texts: Record<string, string> | null | undefined,
	locale: string | undefined
): string | undefined => {
	if (!texts) return undefined;
	const language = (locale || 'de').split(/[@-]/)[0];
	return (
		texts[locale || 'de'] ||
		texts[language] ||
		texts.de ||
		Object.values(texts).find(Boolean)
	);
};

/**
 * Where a link leads; `params` travel as `addonParams` to the app's own page or side panel.
 * The client profile shows several apps at once, so it gets none.
 */
export const addonLinkPath = (
	link: AddonLink,
	sessionsBasePath: string = DEFAULT_SESSIONS_BASE_PATH,
	params?: AddonParams
): string | null => {
	const { addon, appId, slot, sessionId } = link;
	if (!addon || !appId) return null;
	const query = addonParamsQuery(params);
	if (slot === 'asker.navigation' || slot === 'consultant.navigation') {
		const search = new URLSearchParams(query).toString();
		return `${addonAppPath(addon, appId)}${search ? `?${search}` : ''}`;
	}
	if (sessionId == null || sessionId === '') return null;
	const caseView = `${sessionsBasePath}/session/${encodeURIComponent(String(sessionId))}`;
	if (
		slot === 'consultant.session' ||
		slot === 'consultant.session-menu' ||
		slot === 'asker.session-menu'
	) {
		return `${caseView}?${new URLSearchParams({ addon: `${addon}/${appId}/${slot}`, ...query })}`;
	}
	if (slot === 'consultant.asker-profile') {
		return `${caseView}/userProfile`;
	}
	return null;
};

/** The badge as shown, or null when there is none. */
export const badgeText = (badge: number | undefined): string | null => {
	const count = Math.floor(Number(badge) || 0);
	if (count <= 0) return null;
	return count > 99 ? '99+' : String(count);
};
