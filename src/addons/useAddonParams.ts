import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AddonParams, parseAddonParams, withoutAddonParams } from './addonLink';

/**
 * The params a notification action put into the URL for the add-on app shown here. They are
 * taken out of the URL at once, so a reload or going back does not hand them to the app again;
 * the app keeps the last ones it got.
 */
export const useAddonParams = (): AddonParams | undefined => {
	const location = useLocation();
	const navigate = useNavigate();
	const [params, setParams] = useState<AddonParams | undefined>(
		() => parseAddonParams(location.search) ?? undefined
	);
	const first = useRef(true);

	useEffect(() => {
		const fromUrl = parseAddonParams(location.search);
		if (fromUrl === null) {
			first.current = false;
			return;
		}
		if (!first.current) {
			setParams(fromUrl);
		}
		first.current = false;
		navigate(
			{
				pathname: location.pathname,
				search: withoutAddonParams(location.search),
				hash: location.hash
			},
			{ replace: true, state: location.state }
		);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [location.search]);

	return params;
};
