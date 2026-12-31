// @vitest-environment jsdom
import { createElement, PropsWithChildren } from 'react';
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
	MemoryRouter,
	Route,
	Routes,
	useLocation,
	useNavigate
} from 'react-router-dom';
import {
	addonPagePath,
	addonPathFromSearch,
	normalizeAddonPath,
	useAddonPageRouting,
	useAddonPanelRouting,
	withAddonPath
} from './addonLocation';
import { withAddonPanel } from './addonPanel';
import { withChannel } from '../utils/channelRoute';

const PANEL =
	'/sessions/consultant/sessionView/session/42?addon=dokumentation%2Fdocumentation%2Fconsultant.session';

describe('normalizeAddonPath', () => {
	it('takes paths relative to the app, without outer slashes', () => {
		expect(normalizeAddonPath('')).toBe('');
		expect(normalizeAddonPath('/')).toBe('');
		expect(normalizeAddonPath('tool/goals/entries')).toBe(
			'tool/goals/entries'
		);
		expect(normalizeAddonPath('/entry/0e1f-9a_b.c~d/')).toBe(
			'entry/0e1f-9a_b.c~d'
		);
	});

	it.each([
		'../admin',
		'tool/../x',
		'tool/./x',
		'.hidden',
		'tool//x',
		['javascript', 'alert(1)'].join(':'),
		'https://example.org',
		'//example.org/x',
		'tool?x=1',
		'tool#x',
		'tool/%2e%2e',
		'tool/ä',
		'tool x',
		'a'.repeat(513)
	])('refuses %s', (path) => {
		expect(normalizeAddonPath(path)).toBeNull();
	});
});

describe('side panel path in the search', () => {
	it('reads a valid path and ignores a refused one', () => {
		expect(addonPathFromSearch('?addon=a/b&addonPath=entry%2F7')).toBe(
			'entry/7'
		);
		expect(addonPathFromSearch('?addon=a/b&addonPath=..%2Fx')).toBe('');
		expect(addonPathFromSearch('?addon=a/b')).toBe('');
	});

	it('sets and removes the path, keeps other params and drops notification params', () => {
		expect(
			withAddonPath('?addon=a%2Fb&addonParams=reminder%3Dr1', 'new')
		).toBe('?addon=a%2Fb&addonPath=new');
		expect(withAddonPath('?addon=a%2Fb&addonPath=new', '')).toBe(
			'?addon=a%2Fb'
		);
	});

	it('goes with the panel when another panel or a channel opens', () => {
		const search = '?addon=a%2Fb&addonPath=entry%2F7';
		expect(withAddonPanel(search, { addonName: 'c', appId: 'd' })).toBe(
			'?addon=c%2Fd'
		);
		expect(withAddonPanel(search, null)).toBe('');
		expect(withChannel(search, { kind: 'supervision' })).toBe(
			'?channel=supervision'
		);
	});
});

describe('addonPagePath', () => {
	it('puts the path after the app', () => {
		expect(addonPagePath('beratungstools', 'tools', '')).toBe(
			'/addons/beratungstools/tools'
		);
		expect(addonPagePath('beratungstools', 'tools', 'tool/goals')).toBe(
			'/addons/beratungstools/tools/tool/goals'
		);
	});
});

const inRouter =
	(entry: string, path?: string) =>
	({ children }: PropsWithChildren) =>
		createElement(
			MemoryRouter,
			{ initialEntries: [entry] },
			path
				? createElement(
						Routes,
						null,
						createElement(Route, { path, element: children })
					)
				: children
		);

describe('useAddonPageRouting', () => {
	const render = (entry: string) =>
		renderHook(
			() => ({
				routing: useAddonPageRouting('beratungstools', 'tools'),
				location: useLocation(),
				navigate: useNavigate()
			}),
			{
				wrapper: inRouter(entry, '/addons/:addonName/:appId/*')
			}
		);

	it('reads the path after the app and pushes or replaces history entries', () => {
		const { result } = render('/addons/beratungstools/tools/tool/goals');
		expect(result.current.routing.path).toBe('tool/goals');

		act(() => result.current.routing.navigate('tool/goals/entries', false));
		expect(result.current.location.pathname).toBe(
			'/addons/beratungstools/tools/tool/goals/entries'
		);
		act(() => result.current.navigate(-1));
		expect(result.current.routing.path).toBe('tool/goals');

		act(() => result.current.routing.navigate('', true));
		expect(result.current.location.pathname).toBe(
			'/addons/beratungstools/tools'
		);
		expect(result.current.routing.path).toBe('');
	});

	it('shows the main page for a sub-path it refuses', () => {
		const { result } = render('/addons/beratungstools/tools/tool/ä');
		expect(result.current.routing.path).toBe('');
	});
});

describe('useAddonPanelRouting', () => {
	it('keeps the path beside the panel and leaves the rest of the case URL alone', () => {
		const { result } = renderHook(
			() => ({
				routing: useAddonPanelRouting(),
				location: useLocation(),
				navigate: useNavigate()
			}),
			{ wrapper: inRouter(`${PANEL}&channel=x`) }
		);
		expect(result.current.routing.path).toBe('');

		act(() => result.current.routing.navigate('entry/7', false));
		expect(result.current.location.pathname).toBe(
			'/sessions/consultant/sessionView/session/42'
		);
		expect(
			new URLSearchParams(result.current.location.search).get('addonPath')
		).toBe('entry/7');
		expect(result.current.routing.path).toBe('entry/7');

		act(() => result.current.navigate(-1));
		expect(result.current.routing.path).toBe('');
	});
});
