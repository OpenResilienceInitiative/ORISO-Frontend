// @vitest-environment oriso-jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { readRootFontSize, useRootFontSize } from './useRootFontSize';

describe('useRootFontSize', () => {
	afterEach(() => {
		document.documentElement.removeAttribute('style');
		delete document.documentElement.dataset.orisoPersonalTextSize;
	});

	it('reads the root font size in px', () => {
		document.documentElement.style.fontSize = '24px';
		expect(readRootFontSize()).toBe(24);
	});

	it('follows a text size change on <html>', async () => {
		document.documentElement.style.fontSize = '16px';
		const { result } = renderHook(() => useRootFontSize());
		expect(result.current).toBe(16);
		act(() => {
			document.documentElement.style.fontSize = '32px';
			document.documentElement.dataset.orisoPersonalTextSize = '200';
		});
		await waitFor(() => expect(result.current).toBe(32));
	});

	it('keeps the same value when an unrelated style changes', async () => {
		document.documentElement.style.fontSize = '20px';
		let renders = 0;
		const { result } = renderHook(() => {
			renders += 1;
			return useRootFontSize();
		});
		const settled = renders;
		act(() => {
			document.documentElement.style.setProperty(
				'--oriso-composer-bottom-clearance',
				'120px'
			);
		});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(result.current).toBe(20);
		expect(renders).toBe(settled);
	});
});
