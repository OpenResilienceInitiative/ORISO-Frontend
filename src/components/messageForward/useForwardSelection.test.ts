// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vite-plus/test';
import {
	MAX_FORWARD_SELECTION,
	useForwardSelection
} from './useForwardSelection';

describe('useForwardSelection', () => {
	it('starts with the message the menu was opened on, ticks and unticks more', () => {
		const { result } = renderHook(() => useForwardSelection());
		expect(result.current.active).toBe(false);
		act(() => result.current.start('$1'));
		expect(result.current.active).toBe(true);
		expect(result.current.selectedIds).toEqual(['$1']);
		act(() => result.current.toggle('$2'));
		act(() => result.current.toggle('$1'));
		expect(result.current.selectedIds).toEqual(['$2']);
		expect(result.current.selected.has('$2')).toBe(true);
		act(() => result.current.clear());
		expect(result.current).toMatchObject({
			active: false,
			selectedIds: []
		});
	});

	it('stops at the limit', () => {
		const { result } = renderHook(() => useForwardSelection());
		act(() => result.current.start('$0'));
		for (let i = 1; i <= MAX_FORWARD_SELECTION + 5; i++) {
			act(() => result.current.toggle(`$${i}`));
		}
		expect(result.current.selectedIds).toHaveLength(MAX_FORWARD_SELECTION);
	});
});
