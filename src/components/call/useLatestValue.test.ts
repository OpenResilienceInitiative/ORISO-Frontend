// @vitest-environment oriso-jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vite-plus/test';
import { useLatestValue } from './useLatestValue';

describe('useLatestValue', () => {
	it('answers with the latest value, through the same function', () => {
		const view = renderHook(({ value }) => useLatestValue(value), {
			initialProps: { value: 'first' }
		});
		const latest = view.result.current;
		expect(latest()).toBe('first');

		view.rerender({ value: 'second' });

		expect(view.result.current).toBe(latest);
		expect(latest()).toBe('second');
	});
});
