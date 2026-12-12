import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ADDON_PATH_PARAM } from '../utils/channelRoute';
import { ADDON_PARAMS_PARAM, addonAppPath } from './addonLink';

export { ADDON_PATH_PARAM };

/** Where a mounted app keeps its view: the URL part the host reserves for it. */
export interface AddonRouting {
	/** Relative to the app, '' for its main page. */
	path: string;
	navigate: (path: string, replace: boolean) => void;
}

export const MAX_ADDON_PATH_LENGTH = 512;
const SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*$/;

/**
 * An app's path without leading and trailing slashes, or null when the host refuses it: too
 * long, or a segment that is empty, starts with a dot (so no `..`) or has other characters than
 * letters, digits and `._~-` (so no scheme, query, fragment or encoding).
 */
export const normalizeAddonPath = (to: string): string | null => {
	if (to.length > MAX_ADDON_PATH_LENGTH) {
		return null;
	}
	const path = to.replace(/^\/|\/$/g, '');
	if (path === '') {
		return '';
	}
	return path.split('/').every((segment) => SEGMENT.test(segment))
		? path
		: null;
};

/** The app path of a side panel, from `?addonPath=`; '' when missing or refused. */
export const addonPathFromSearch = (search: string) =>
	normalizeAddonPath(
		new URLSearchParams(search).get(ADDON_PATH_PARAM) ?? ''
	) ?? '';

/**
 * The search string with the side panel's app path set (removed for ''). Notification params
 * belong to the view they opened and go with it.
 */
export const withAddonPath = (search: string, path: string) => {
	const params = new URLSearchParams(search);
	params.delete(ADDON_PARAMS_PARAM);
	if (path) {
		params.set(ADDON_PATH_PARAM, path);
	} else {
		params.delete(ADDON_PATH_PARAM);
	}
	const next = params.toString();
	return next ? `?${next}` : '';
};

/** The own page of an app at a path: `/addons/<add-on>/<app>/<path>`. */
export const addonPagePath = (addon: string, appId: string, path: string) =>
	path ? `${addonAppPath(addon, appId)}/${path}` : addonAppPath(addon, appId);

/** Routing of an app on its own page (`addons/:addonName/:appId/*`): the path after the app. */
export const useAddonPageRouting = (
	addon: string | undefined,
	appId: string | undefined
): AddonRouting => {
	const { '*': rest = '' } = useParams();
	const navigate = useNavigate();
	const goTo = useCallback(
		(path: string, replace: boolean) => {
			if (addon && appId) {
				navigate(addonPagePath(addon, appId, path), { replace });
			}
		},
		[navigate, addon, appId]
	);
	return { path: normalizeAddonPath(rest) ?? '', navigate: goTo };
};

/** Routing of an app in the side panel of a case: `?addonPath=` beside `?addon=`. */
export const useAddonPanelRouting = (): AddonRouting => {
	const location = useLocation();
	const navigate = useNavigate();
	const current = useRef(location);
	useEffect(() => {
		current.current = location;
	});
	const goTo = useCallback(
		(path: string, replace: boolean) => {
			const { pathname, search, hash, state } = current.current;
			navigate(
				{ pathname, search: withAddonPath(search, path), hash },
				{ replace, state }
			);
		},
		[navigate]
	);
	return { path: addonPathFromSearch(location.search), navigate: goTo };
};
