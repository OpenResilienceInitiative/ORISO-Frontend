// @vitest-environment jsdom
import { createElement, PropsWithChildren } from 'react';
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { useAddonParams } from './useAddonParams';

const PANEL =
	'/sessions/consultant/sessionView/session/42?addon=documentation%2Fdocumentation%2Fconsultant.session';

const renderAt = (entry: string) =>
	renderHook(
		() => ({
			params: useAddonParams(),
			location: useLocation(),
			navigate: useNavigate()
		}),
		{
			wrapper: ({ children }: PropsWithChildren) =>
				createElement(
					MemoryRouter,
					{ initialEntries: [entry] },
					children
				)
		}
	);

describe('useAddonParams', () => {
	it('hands the params to the app and takes them out of the URL', () => {
		const { result } = renderAt(
			`${PANEL}&addonParams=reminder%3Dr-1%26answer%3Dno`
		);

		expect(result.current.params).toEqual({
			reminder: 'r-1',
			answer: 'no'
		});
		expect(result.current.location.search).toBe(
			'?addon=documentation%2Fdocumentation%2Fconsultant.session'
		);
	});

	it('keeps the params it got once the URL has none', () => {
		const { result } = renderAt(`${PANEL}&addonParams=reminder%3Dr-1`);
		const first = result.current.params;

		act(() => result.current.navigate(`${PANEL}&channel=team`));

		expect(result.current.params).toBe(first);
	});

	it('hands over new params when an action opens the app again', () => {
		const { result } = renderAt(`${PANEL}&addonParams=reminder%3Dr-1`);

		act(() =>
			result.current.navigate(
				`${PANEL}&addonParams=reminder%3Dr-2%26answer%3Dyes`
			)
		);

		expect(result.current.params).toEqual({
			reminder: 'r-2',
			answer: 'yes'
		});
		expect(result.current.location.search).not.toContain('addonParams');
	});

	it('has no params without any in the URL', () => {
		expect(renderAt(PANEL).result.current.params).toBeUndefined();
	});
});
