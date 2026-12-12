// @vitest-environment oriso-jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
	PERSONAL_TEXT_SCALE_PROPERTY,
	usePersonalTextScale
} from './usePersonalTextScale';

const root = () => document.documentElement;

describe('usePersonalTextScale', () => {
	afterEach(() => root().style.removeProperty(PERSONAL_TEXT_SCALE_PROPERTY));

	it('is 1 while no personal text size is set', () => {
		const { result } = renderHook(() => usePersonalTextScale());
		expect(result.current).toBe(1);
	});

	it('reads the scale useTenantTheming writes on the root', () => {
		root().style.setProperty(PERSONAL_TEXT_SCALE_PROPERTY, '1.5');
		const { result } = renderHook(() => usePersonalTextScale());
		expect(result.current).toBe(1.5);
	});

	it('follows a change of the setting without a reload', async () => {
		const { result } = renderHook(() => usePersonalTextScale());
		act(() => root().style.setProperty(PERSONAL_TEXT_SCALE_PROPERTY, '2'));
		await waitFor(() => expect(result.current).toBe(2));
		act(() => root().style.removeProperty(PERSONAL_TEXT_SCALE_PROPERTY));
		await waitFor(() => expect(result.current).toBe(1));
	});

	it('treats an unreadable value as 1', () => {
		root().style.setProperty(PERSONAL_TEXT_SCALE_PROPERTY, 'large');
		const { result } = renderHook(() => usePersonalTextScale());
		expect(result.current).toBe(1);
	});
});
