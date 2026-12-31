import React, { createContext, useState, useContext, useCallback } from 'react';
import { MatrixCall } from 'matrix-js-sdk/lib/webrtc/call';

export type CallState =
	| 'idle'
	| 'ringing'
	| 'connecting'
	| 'connected'
	| 'ended';
export type CallMode = 'minimized' | 'normal' | 'fullscreen';

interface ActiveCallData {
	roomId: string;
	isVideo: boolean;
	isIncoming: boolean;
	callId?: string;
	callerName?: string;
	matrixCall?: MatrixCall;
}

interface CallContextType {
	// Call state
	activeCall: ActiveCallData | null;
	callState: CallState;
	callMode: CallMode;

	// Actions
	startCall: (roomId: string, isVideo: boolean) => void;
	receiveCall: (
		roomId: string,
		isVideo: boolean,
		callId: string,
		callerName?: string
	) => void;
	answerCall: () => void;
	rejectCall: () => void;
	hangupCall: () => void;

	// Call mode
	setCallMode: (mode: CallMode) => void;

	// Matrix call object
	setMatrixCall: (call: MatrixCall | null) => void;
}

const CallContext = createContext<CallContextType | undefined>(undefined);

export const CallProvider: React.FC<{ children: React.ReactNode }> = ({
	children
}) => {
	const [activeCall, setActiveCall] = useState<ActiveCallData | null>(null);
	const [callState, setCallState] = useState<CallState>('idle');
	const [callMode, setCallMode] = useState<CallMode>('normal');

	const startCall = useCallback((roomId: string, isVideo: boolean) => {
		setActiveCall({
			roomId,
			isVideo,
			isIncoming: false
		});

		setCallState('connecting');

		setCallMode('normal');
	}, []);

	const receiveCall = useCallback(
		(
			roomId: string,
			isVideo: boolean,
			callId: string,
			callerName?: string
		) => {
			setActiveCall({
				roomId,
				isVideo,
				isIncoming: true,
				callId,
				callerName
			});
			setCallState('ringing');
			setCallMode('normal');
		},
		[]
	);

	const answerCall = useCallback(() => {
		setCallState('connecting');
	}, []);

	const rejectCall = useCallback(() => {
		setActiveCall(null);
		setCallState('idle');
	}, []);

	const hangupCall = useCallback(() => {
		// Clean up Matrix call if it exists
		setActiveCall((prev) => {
			if (prev?.matrixCall) {
				try {
					(prev.matrixCall as any).hangup();
				} catch (err) {
					// Not reported: the failure is ignored here.
				}
			}
			return null;
		});

		setCallState('ended');

		// Reset to idle after a brief delay
		setTimeout(() => {
			setCallState('idle');
		}, 1000);
	}, []);

	const setMatrixCall = useCallback((call: MatrixCall | null) => {
		setActiveCall((prev) => (prev ? { ...prev, matrixCall: call } : null));
	}, []);

	return (
		<CallContext.Provider
			value={{
				activeCall,
				callState,
				callMode,
				startCall,
				receiveCall,
				answerCall,
				rejectCall,
				hangupCall,
				setCallMode,
				setMatrixCall
			}}
		>
			{children}
		</CallContext.Provider>
	);
};

export const useCall = () => {
	const context = useContext(CallContext);
	if (!context) {
		throw new Error('useCall must be used within CallProvider');
	}
	return context;
};
