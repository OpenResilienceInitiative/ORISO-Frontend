import { getPracticeListWorld } from '../practice/practiceListAccess';
import { getAuthenticatedAccountIdentity } from './authenticatedTenant';

/** Capture the owner before any timer or asynchronous request can outlive it. */
export const captureRoomOwner = () => {
	const identity = getAuthenticatedAccountIdentity();
	const practice = getPracticeListWorld();
	return () =>
		getAuthenticatedAccountIdentity() === identity &&
		getPracticeListWorld() === practice;
};
