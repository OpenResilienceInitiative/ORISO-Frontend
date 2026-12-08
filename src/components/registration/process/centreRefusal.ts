/** UserService `RegistrationCheckIn`: the chosen centre is not among those the answers match. */
export const CENTRE_REFUSED_MESSAGE =
	'The chosen Beratungsstelle does not fit the registration';

export const CENTRE_REFUSED_STATE = { centreRefused: true } as const;

export const isCentreRefusedState = (
	state: Partial<typeof CENTRE_REFUSED_STATE> | null | undefined
) => state?.centreRefused === true;

export const isCentreRefusal = async (response: Response) => {
	if (response.status !== 400) return false;
	try {
		const body = await response.clone().json();
		return body?.message === CENTRE_REFUSED_MESSAGE;
	} catch {
		return false;
	}
};
