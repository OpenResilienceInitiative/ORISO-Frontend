// @vitest-environment oriso-jsdom
import * as React from 'react';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vite-plus/test';
import { useLegalPageAgency } from './useLegalPageAgency';

const useDepartmentLegal = vi.fn();
vi.mock('../../api/useDepartmentLegal', () => ({
	useDepartmentLegal: (...args: unknown[]) => useDepartmentLegal(...args)
}));

const at = (url: string) =>
	function Wrapper({ children }: { children: React.ReactNode }) {
		return <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;
	};

describe('useLegalPageAgency', () => {
	it('is null without a deep link and loads nothing', () => {
		useDepartmentLegal.mockReturnValue({
			data: null,
			loading: false,
			error: null
		});
		const { result } = renderHook(() => useLegalPageAgency('imprint'), {
			wrapper: at('/impressum')
		});

		expect(result.current).toBeNull();
		expect(useDepartmentLegal).toHaveBeenLastCalledWith(null, null, {
			enabled: false
		});
	});

	it('ignores ids that are not positive integers', () => {
		useDepartmentLegal.mockReturnValue({
			data: null,
			loading: false,
			error: null
		});
		const { result } = renderHook(() => useLegalPageAgency('imprint'), {
			wrapper: at('/impressum?agencyId=12abc&topicId=3')
		});

		expect(result.current).toBeNull();
	});

	it('returns the imprint of the linked Beratungsstelle', () => {
		useDepartmentLegal.mockReturnValue({
			data: {
				imprint: { content: '{"de":"<p>Stelle</p>"}' },
				dpp: { content: '{"de":"<p>DSE</p>"}' }
			},
			loading: false,
			error: null
		});
		const { result } = renderHook(() => useLegalPageAgency('imprint'), {
			wrapper: at('/impressum?agencyId=12&topicId=3')
		});

		expect(useDepartmentLegal).toHaveBeenLastCalledWith(12, 3, {
			enabled: true
		});
		expect(result.current).toEqual({
			content: '{"de":"<p>Stelle</p>"}',
			loading: false,
			unavailable: false
		});
	});

	it('reports "nothing published", not loading, once the lookup settles without data (404 or failed request)', () => {
		useDepartmentLegal.mockReturnValue({
			data: null,
			loading: false,
			error: null
		});
		const { result } = renderHook(() => useLegalPageAgency('imprint'), {
			wrapper: at('/impressum?agencyId=999&topicId=1')
		});

		expect(result.current).toEqual({
			content: null,
			loading: false,
			unavailable: false
		});
	});

	it('returns the privacy text for the privacy page and flags a failed load', () => {
		useDepartmentLegal.mockReturnValue({
			data: null,
			loading: false,
			error: new Error('503')
		});
		const { result } = renderHook(() => useLegalPageAgency('privacy'), {
			wrapper: at('/datenschutz?agencyId=12&topicId=3')
		});

		expect(result.current).toEqual({
			content: null,
			loading: false,
			unavailable: true
		});
	});
});
