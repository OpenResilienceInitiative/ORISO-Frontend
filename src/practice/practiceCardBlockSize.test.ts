// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	observePracticeCardBlockSize,
	PRACTICE_CARD_BLOCK_SIZE
} from './practiceCardBlockSize';

const blockSize = () =>
	document.documentElement.style.getPropertyValue(PRACTICE_CARD_BLOCK_SIZE);

const cardOfHeight = (height: number) => {
	const card = document.createElement('div');
	card.getBoundingClientRect = () => ({ height }) as DOMRect;
	return card;
};

afterEach(() => {
	vi.unstubAllGlobals();
	document.documentElement.style.removeProperty(PRACTICE_CARD_BLOCK_SIZE);
});

describe('observePracticeCardBlockSize (practice dialogs keep clear of the card)', () => {
	it('publishes the card height, follows resizes and clears it on stop', () => {
		let onResize: () => void = () => undefined;
		const disconnect = vi.fn();
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(callback: () => void) {
					onResize = callback;
				}
				observe() {}
				disconnect = disconnect;
			}
		);
		let height = 180.4;
		const card = document.createElement('div');
		card.getBoundingClientRect = () => ({ height }) as DOMRect;

		const stop = observePracticeCardBlockSize(card);
		expect(blockSize()).toBe('181px');

		height = 240;
		onResize();
		expect(blockSize()).toBe('240px');

		stop();
		expect(disconnect).toHaveBeenCalled();
		expect(blockSize()).toBe('');
	});

	it('still publishes the height once without ResizeObserver', () => {
		vi.stubGlobal('ResizeObserver', undefined);
		const stop = observePracticeCardBlockSize(cardOfHeight(120));
		expect(blockSize()).toBe('120px');
		stop();
		expect(blockSize()).toBe('');
	});
});
