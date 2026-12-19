// @vitest-environment oriso-jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vite-plus/test';
import { useStillAllowed } from './useStillAllowed';

describe('useStillAllowed', () => {
	it('answers with the latest value, through the same function', () => {
		const view = renderHook(({ allowed }) => useStillAllowed(allowed), {
			initialProps: { allowed: true }
		});
		const check = view.result.current;
		expect(check()).toBe(true);

		view.rerender({ allowed: false });

		expect(view.result.current).toBe(check);
		expect(check()).toBe(false);
	});
});
