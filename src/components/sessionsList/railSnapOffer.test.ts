import { describe, expect, it } from 'vite-plus/test';
import { isInPlacePush, nextRailSnapOffer } from './railSnapOffer';

describe('isInPlacePush', () => {
	it('is true only for a PUSH that stays on the same conversation path', () => {
		expect(
			isInPlacePush({
				navigationType: 'PUSH',
				previousPath: '/a',
				path: '/a'
			})
		).toBe(true);
		expect(
			isInPlacePush({
				navigationType: 'PUSH',
				previousPath: '/a',
				path: '/b'
			})
		).toBe(false);
		expect(
			isInPlacePush({
				navigationType: 'REPLACE',
				previousPath: '/a',
				path: '/a'
			})
		).toBe(false);
		expect(
			isInPlacePush({
				navigationType: 'POP',
				previousPath: null,
				path: '/a'
			})
		).toBe(false);
	});
});

describe('nextRailSnapOffer', () => {
	const base = {
		offer: false,
		previousPanel: null,
		panel: 'supervision' as const,
		conversationChanged: false,
		openedInPlace: false
	};

	it('never offers the snap for a pane that came with a conversation switch', () => {
		expect(
			nextRailSnapOffer({
				...base,
				conversationChanged: true,
				openedInPlace: true
			})
		).toBe(false);
	});

	it('offers the snap for a pane the reader opened in place', () => {
		expect(nextRailSnapOffer({ ...base, openedInPlace: true })).toBe(true);
	});

	it('does not offer it for an auto-opened pane (REPLACE on arrival)', () => {
		expect(nextRailSnapOffer(base)).toBe(false);
	});

	it('drops the offer when the pane closes and keeps it on a pane switch', () => {
		expect(nextRailSnapOffer({ ...base, offer: true, panel: null })).toBe(
			false
		);
		expect(
			nextRailSnapOffer({
				...base,
				offer: true,
				previousPanel: 'supervision',
				panel: 'thread'
			})
		).toBe(true);
	});
});
