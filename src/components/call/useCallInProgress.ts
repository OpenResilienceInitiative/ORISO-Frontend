import { useEffect, useState } from 'react';
import { callManager } from '../../services/CallManager';

/* A call the person left stays on record for rejoining; it is not in progress. */
const isCallInProgress = () =>
	callManager.hasActiveCall() || Boolean(callManager.getWaitingCall());

/** Whether a call rings or runs for this person. */
export const useCallInProgress = (): boolean => {
	const [inProgress, setInProgress] = useState(isCallInProgress);
	useEffect(() => {
		const read = () => setInProgress(isCallInProgress());
		read();
		return callManager.subscribe(read);
	}, []);
	return inProgress;
};
