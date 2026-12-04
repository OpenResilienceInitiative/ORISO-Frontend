import { useCallback, useContext } from 'react';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { UserDataContext } from '../../globalState/context/UserDataContext';

/** Profile fields that pin an optional item into the navigation rail. */
export type RailPinField = 'displayViaSidebar' | 'languageViaSidebar';

/**
 * A rail pin saved in the profile (UserService GET/PATCH /users/data), for
 * counsellors and askers. On by default: `true`, `null` and a missing field
 * (a UserService that does not send it yet) all mean pinned; only an
 * explicit `false` unpins it.
 *
 * The setter updates UserDataContext optimistically, so the rail and the
 * profile switch agree at once, and rolls back (and rejects) when the PATCH
 * fails.
 */
export const useRailPin = (
	field: RailPinField
): [boolean, (next: boolean) => Promise<void>] => {
	const userDataContext = useContext(UserDataContext);
	const userData = userDataContext?.userData;
	const setUserData = userDataContext?.setUserData;

	const pinned = userData?.[field] !== false;

	const update = useCallback(
		async (next: boolean) => {
			const previous = userData;
			if (previous) setUserData?.({ ...previous, [field]: next });
			try {
				await apiPatchUserData({ [field]: next });
			} catch (error) {
				if (previous) setUserData?.(previous);
				throw error;
			}
		},
		[field, setUserData, userData]
	);

	return [pinned, update];
};
