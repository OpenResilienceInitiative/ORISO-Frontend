import { useCallback, useContext } from 'react';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { UserDataContext } from '../../globalState/context/UserDataContext';

/**
 * Profile preference "Anzeige in der Menüleiste" (FE#1134): whether the
 * "Anzeige" item (text size, scheme, contrast) is pinned into the navigation
 * rail — desktop rail and mobile bar alike — for counsellors and askers.
 *
 * Source of truth is the profile (UserService `displayViaSidebar` on
 * GET/PATCH /users/data). It is ON by default: `true`, `null` and a missing
 * field (a UserService that does not send it yet) all mean pinned; only an
 * explicit `false` unpins it.
 *
 * The setter updates UserDataContext optimistically, so the rail and the
 * profile switch agree at once, and rolls back (and rejects) when the PATCH
 * fails.
 */
export const useDisplayViaSidebar = (): [
	boolean,
	(next: boolean) => Promise<void>
] => {
	const userDataContext = useContext(UserDataContext);
	const userData = userDataContext?.userData;
	const setUserData = userDataContext?.setUserData;

	const pinned = userData?.displayViaSidebar !== false;

	const update = useCallback(
		async (next: boolean) => {
			const previous = userData;
			if (previous)
				setUserData?.({ ...previous, displayViaSidebar: next });
			try {
				await apiPatchUserData({ displayViaSidebar: next });
			} catch (error) {
				if (previous) setUserData?.(previous);
				throw error;
			}
		},
		[setUserData, userData]
	);

	return [pinned, update];
};
