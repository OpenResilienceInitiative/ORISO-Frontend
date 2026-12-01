/**
 * @vitest-environment oriso-jsdom
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePracticeControlsElement } from './usePracticeControlsElement';

const addCard = () => {
	const card = document.createElement('div');
	card.setAttribute('data-practice-controls', '');
	document.body.appendChild(card);
	return card;
};

describe('usePracticeControlsElement', () => {
	afterEach(() => {
		document.body.innerHTML = '';
	});

	it('is null outside practice and while inactive', () => {
		expect(
			renderHook(() => usePracticeControlsElement(true)).result.current
		).toBeNull();
		addCard();
		expect(
			renderHook(() => usePracticeControlsElement(false)).result.current
		).toBeNull();
	});

	it('follows the tour card when a step replaces it', async () => {
		const first = addCard();
		const { result } = renderHook(() => usePracticeControlsElement(true));
		expect(result.current).toBe(first);
		let second: HTMLElement | undefined;
		await act(async () => {
			first.remove();
			second = addCard();
			await Promise.resolve();
		});
		expect(result.current).toBe(second);
	});
});
