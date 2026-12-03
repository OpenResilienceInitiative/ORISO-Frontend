/** UserService `RegistrationCheckIn`: the chosen centre is not among those the answers match. */
export const CENTRE_REFUSED_MESSAGE =
	'The chosen Beratungsstelle does not fit the registration';

export const CENTRE_REFUSED_STATE = { centreRefused: true } as const;

export const isCentreRefusedState = (state: unknown) =>
	typeof state === 'object' &&
	state !== null &&
	(state as { centreRefused?: unknown }).centreRefused === true;

export const isCentreRefusal = async (error: unknown) => {
	if (!(error instanceof Response) || error.status !== 400) return false;
	try {
		const body = await error.clone().json();
		return body?.message === CENTRE_REFUSED_MESSAGE;
	} catch {
		return false;
	}
};
