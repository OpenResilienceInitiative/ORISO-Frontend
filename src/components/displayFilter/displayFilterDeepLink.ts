/**
 * ORISO-Frontend#2558: the profile links straight into a list's display and
 * notification panel. `?panel=display` opens the panel on arrival.
 */
export const DISPLAY_FILTER_OPEN_PARAM = 'panel=display';

export const opensDisplayFilter = (search: string): boolean => {
	try {
		return new URLSearchParams(search).get('panel') === 'display';
	} catch {
		return false;
	}
};
