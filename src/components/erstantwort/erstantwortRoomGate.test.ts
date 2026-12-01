import { describe, expect, it } from 'vite-plus/test';
import { Modality } from '../session/getModality';
import {
	getErstantwortRenderMode,
	getErstantwortRenderModeForSession
} from './erstantwortRoomGate';

describe('getErstantwortRenderMode', () => {
	it('is none for anything that is not an Erstantwort event', () => {
		expect(
			getErstantwortRenderMode(false, Modality.AGENCY_COUNSELLING)
		).toBe('none');
		expect(getErstantwortRenderMode(false, Modality.INTERNAL_GROUP)).toBe(
			'none'
		);
		expect(getErstantwortRenderMode(false, undefined)).toBe('none');
	});

	it('renders the staged sequence in rooms that have an advice seeker', () => {
		expect(
			getErstantwortRenderMode(true, Modality.AGENCY_COUNSELLING)
		).toBe('sequence');
		expect(getErstantwortRenderMode(true, Modality.LIVE_CHAT)).toBe(
			'sequence'
		);
		expect(getErstantwortRenderMode(true, Modality.SELF_HELP)).toBe(
			'sequence'
		);
	});

	it('renders a neutral line, never the raw payload, in an internal counsellor room', () => {
		expect(getErstantwortRenderMode(true, Modality.INTERNAL_GROUP)).toBe(
			'unavailable'
		);
	});

	it('renders a neutral line when the room modality is unknown', () => {
		expect(getErstantwortRenderMode(true, undefined)).toBe('unavailable');
	});

	it('keeps an unrecognized active-session modality unavailable when no legacy signal exists', () => {
		expect(
			getErstantwortRenderModeForSession(true, {
				item: { conversationType: 'FUTURE_MODALITY' },
				isGroup: false,
				isSession: true
			})
		).toBe('unavailable');
	});

	it('keeps an unrecognized explicit modality unavailable despite legacy anonymous signals', () => {
		expect(
			getErstantwortRenderModeForSession(true, {
				item: {
					conversationType: 'FUTURE_MODALITY',
					registrationType: 'ANONYMOUS'
				},
				isGroup: false,
				isSession: true
			})
		).toBe('unavailable');
	});
});

describe('getErstantwortRenderModeForSession for a counsellor (C-W3)', () => {
	const session = {
		item: { conversationType: 'AGENCY_COUNSELLING' },
		isGroup: false,
		isSession: true
	};

	it('hides the advice seeker welcome from a counsellor', () => {
		expect(
			getErstantwortRenderModeForSession(true, session, {
				viewerIsCounsellor: true
			})
		).toBe('hidden');
	});

	it('keeps the sequence for the advice seeker', () => {
		expect(
			getErstantwortRenderModeForSession(true, session, {
				viewerIsCounsellor: false
			})
		).toBe('sequence');
	});

	it('leaves other events alone for a counsellor', () => {
		expect(
			getErstantwortRenderModeForSession(false, session, {
				viewerIsCounsellor: true
			})
		).toBe('none');
	});
});
