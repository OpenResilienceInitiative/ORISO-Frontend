import { useCallback } from 'react';
import { useTenant } from '../../globalState';
import { GuestAccountMode, tenantGuestAccountModes } from './guestAccountMode';

/**
 * ORISO-Admin#1560: the guest account modes the Träger allows, per medium,
 * from the tenant settings the app already has.
 */
export const useGuestAccountModes = () => {
	const tenant = useTenant();
	return useCallback(
		(medium: 'CHAT' | 'AUDIO' | 'VIDEO'): GuestAccountMode[] =>
			tenantGuestAccountModes(tenant as never, medium),
		[tenant]
	);
};
