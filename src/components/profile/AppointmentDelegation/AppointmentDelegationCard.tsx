import * as React from 'react';
import { useContext, useMemo } from 'react';
import { useAppConfig } from '../../../hooks/useAppConfig';
import { UserDataContext } from '../../../globalState';

/* Loaded only when the tile is shown: the profile route table is imported in
   node tests and must not pull the API module (it reads `window` on import). */
const AppointmentDelegationPanel = React.lazy(() =>
	import('./AppointmentDelegationPanel').then((module) => ({
		default: module.AppointmentDelegationPanel
	}))
);

/**
 * Profile route element for #2712. Renders nothing until the release flag
 * `enableAppointmentDelegation` is on, because UserService does not serve
 * the endpoint yet; with the flag off, no request is made.
 */
export const AppointmentDelegationCard = () => {
	const settings = useAppConfig();
	const { userData } = useContext(UserDataContext);
	const enabled = !!settings?.releaseToggles?.enableAppointmentDelegation;
	const agencies = useMemo(
		() => (userData?.agencies ?? []).map(({ id, name }) => ({ id, name })),
		[userData?.agencies]
	);
	if (!enabled || !userData?.userId || agencies.length === 0) return null;
	return (
		<React.Suspense fallback={null}>
			<AppointmentDelegationPanel
				agencies={agencies}
				selfId={userData.userId}
			/>
		</React.Suspense>
	);
};
