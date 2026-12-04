// @vitest-environment oriso-jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { callManager } from './CallManager';
import { setMatrixClientServiceRef } from './matrixClientRegistry';
import {
	forgetSettledCalls,
	isSettledCall,
	rememberSettledCall
} from './settledCalls';

const ME = '@me:oriso.example';
const SOURCE_ROOM = '!source:oriso.example';
const CALL_ROOM = '!call:oriso.example';

const ring = (callId: string, isGroup = true) =>
	callManager.receiveCall(
		CALL_ROOM,
		true,
		callId,
		'@caller:oriso.example',
		isGroup,
		SOURCE_ROOM,
		true
	);

/*
 * dev.oriso.org, 4 Dec 2026: a call one participant stayed in rang again for
 * the people who had left it. The live event bridge asks `settledCalls`
 * before it rings; these are the moments the call manager records there.
 */
describe('calls this person has dealt with', () => {
	beforeEach(() => {
		forgetSettledCalls();
		setMatrixClientServiceRef({
			getClient: () => ({
				getUserId: () => ME,
				sendEvent: () => Promise.resolve({})
			})
		} as never);
	});

	afterEach(() => {
		callManager.rejectWaitingCall();
		callManager.endCall(false);
		forgetSettledCalls();
	});

	it('does not count a call that only rings', () => {
		ring('ringing');

		expect(isSettledCall(ME, 'ringing')).toBe(false);
	});

	it('remembers an answered group call, also after leaving it', () => {
		ring('answered');
		callManager.answerCall();
		expect(isSettledCall(ME, 'answered')).toBe(true);

		callManager.leaveCall();

		expect(callManager.getCurrentCall()?.state).toBe('left');
		expect(isSettledCall(ME, 'answered')).toBe(true);
	});

	it('remembers a declined group call, which sends no hangup', () => {
		ring('declined');

		callManager.endCall();

		expect(isSettledCall(ME, 'declined')).toBe(true);
	});

	it('remembers a rejected call', () => {
		ring('rejected', false);

		callManager.rejectCall();

		expect(isSettledCall(ME, 'rejected')).toBe(true);
	});

	it('remembers a declined second call', () => {
		ring('first');
		callManager.answerCall();
		ring('second');

		callManager.rejectWaitingCall();

		expect(isSettledCall(ME, 'second')).toBe(true);
	});

	it('keeps the answer only while an invitation could still ring', () => {
		const at = Date.now();
		rememberSettledCall(ME, 'old', at);

		expect(isSettledCall(ME, 'old', at + 9 * 60_000)).toBe(true);
		expect(isSettledCall(ME, 'old', at + 11 * 60_000)).toBe(false);
	});

	it('remembers nothing for another account', () => {
		ring('answered');
		callManager.answerCall();

		expect(isSettledCall('@other:oriso.example', 'answered')).toBe(false);
	});
});
