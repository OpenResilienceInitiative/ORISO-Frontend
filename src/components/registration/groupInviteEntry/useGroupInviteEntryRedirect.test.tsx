// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { useGroupInviteEntryRedirect } from './useGroupInviteEntryRedirect';
import { INVITE_LOGIN_STATE } from './groupInviteEntryState';

/*
 * The login page is where every invite link lands (#1499). A newcomer is handed
 * straight to the designed entry screen (Storybook 0a); someone who pressed
 * "Einloggen" there gets the login form with the link still in the URL.
 */

const Where = () => {
	const location = useLocation();
	return (
		<div data-testid="where">{`${location.pathname}${location.search}`}</div>
	);
};

const LoginStub = () => {
	const redirecting = useGroupInviteEntryRedirect();
	return (
		<>
			<Where />
			{!redirecting && <div data-testid="login-form" />}
		</>
	);
};

const renderAt = (
	entry: string | { pathname: string; search: string; state: unknown }
) =>
	render(
		<MemoryRouter initialEntries={[entry]}>
			<Routes>
				<Route path="/login" element={<LoginStub />} />
				<Route path="/registration/:step" element={<Where />} />
			</Routes>
		</MemoryRouter>
	);

const where = () => screen.getByTestId('where').textContent;

afterEach(() => {
	document.cookie =
		'keycloak=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
	cleanup();
});

describe('invite link on the login page', () => {
	it('sends a newcomer straight to the entry screen, keeping gcid and aid', () => {
		renderAt('/login?gcid=19&aid=19');
		expect(where()).toBe('/registration/account-data?gcid=19&aid=19');
	});

	/* A link pasted into a sentence arrives as `aid=2de`, `aid=2.` or
	   `aid=2)`. The server answers such an agency id with 400, which showed
	   the server-error page instead of the circle (Dev, 4 Dec 2026). */
	it.each(['2de', '2.', '2)', '%202%20'])(
		'hands on the agency number alone when the link carries "aid=%s"',
		(aid) => {
			renderAt(`/login?gcid=19.Zx9_made-up&aid=${aid}`);
			expect(where()).toBe(
				'/registration/account-data?gcid=19.Zx9_made-up&aid=2'
			);
		}
	);

	it('treats an agency without a number like a link without one', () => {
		renderAt('/login?gcid=19&aid=abc');
		expect(where()).toBe('/login?gcid=19&aid=abc');
		expect(screen.getByTestId('login-form')).toBeTruthy();
	});

	it('"Einloggen" from the entry shows the login form with the link intact', () => {
		renderAt({
			pathname: '/login',
			search: '?gcid=19&aid=19',
			state: INVITE_LOGIN_STATE
		});
		expect(where()).toBe('/login?gcid=19&aid=19');
		expect(screen.getByTestId('login-form')).toBeTruthy();
	});

	it('leaves a signed-in visitor to the existing join', () => {
		document.cookie = 'keycloak=token; path=/';
		renderAt('/login?gcid=19&aid=19');
		expect(where()).toBe('/login?gcid=19&aid=19');
	});

	it('leaves an old link without the agency on the login page', () => {
		renderAt('/login?gcid=19');
		expect(where()).toBe('/login?gcid=19');
		expect(screen.getByTestId('login-form')).toBeTruthy();
	});
});
