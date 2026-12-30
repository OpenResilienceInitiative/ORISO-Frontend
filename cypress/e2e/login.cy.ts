import {
	closeWebSocketServer,
	mockWebSocket,
	startWebSocketServer
} from '../../cypress/support/websocket';
import { config } from '../../src/resources/scripts/config';

describe('Login', () => {
	before(() => {
		startWebSocketServer();
	});

	after(() => {
		closeWebSocketServer();
	});

	beforeEach(() => {
		cy.willReturn('frontend.settings', config);
		mockWebSocket();
	});

	it('should be able to login', () => {
		cy.login();

		cy.get('#appRoot').should('exist');
	});

	['/', '/suchtberatung'].forEach((path) =>
		it(`opens the login form from ${path}`, () => {
			cy.visit(path);

			cy.location('pathname').should('equal', '/login');
			cy.get('.loginForm').should('be.visible');
		})
	);

	it('recovers from a stale auth token instead of showing a blank login screen', () => {
		// Regression test for the production white screen: a returning user whose
		// Keycloak access token has expired still has the `keycloak` cookie, so
		// fetchData sends it as a Bearer token and the public topics endpoint
		// rejects it with 401. Previously the uncaught UNAUTHORIZED rejection left
		// #appRoot empty forever (and the stale cookie was never cleared, so every
		// reload repeated it). The app must now self-heal: clear the stale token,
		// repeat the request anonymously and render the login form.
		cy.setCookie('keycloak', 'stale.invalid.token');

		// Mirror the backend: 401 while the stale bearer is sent, 200 once it is
		// gone. Registered after cy.mockApi() so it takes precedence.
		cy.intercept('GET', /\/service\/topic\/public\/?$/, (req) => {
			if (req.headers.authorization) {
				req.reply({ statusCode: 401, body: {} });
			} else {
				req.reply({ statusCode: 200, body: [] });
			}
		}).as('publicTopicsWithStaleToken');

		cy.visit('/login');

		cy.get('.loginForm').should('exist');
		cy.getCookie('keycloak').should('not.exist');
	});

	it('renders the login form when the public topics endpoint returns 401 with no token present', () => {
		// Without a keycloak cookie fetchData sends no Authorization header, so
		// there is no token to clear and nothing to retry. The app must still
		// render the login form rather than hang on a blank page.

		// No keycloak cookie is set intentionally.

		// Backend returns 401 regardless -- simulates a misconfigured or unavailable
		// public endpoint.
		cy.intercept('GET', /\/service\/topic\/public\/?$/, {
			statusCode: 401,
			body: {}
		}).as('publicTopicsUnauthorized');

		cy.visit('/login');

		// The login form must render: the UNAUTHORIZED rejection is now properly
		// handled by the component rather than left uncaught.
		cy.get('.loginForm').should('exist');

		// No stale cookie should have appeared as a side-effect.
		cy.getCookie('keycloak').should('not.exist');
	});

	it('retries once without the token and never reloads when the backend keeps returning 401', () => {
		// A reload would throw away what the user already typed, and repeated
		// recovery attempts would hammer a backend that is already failing.
		cy.setCookie('keycloak', 'stale.invalid.token');

		let requestsWithToken = 0;
		let requestsWithoutToken = 0;
		cy.intercept('GET', /\/service\/topic\/public\/?$/, (req) => {
			if (req.headers.authorization) {
				requestsWithToken += 1;
			} else {
				requestsWithoutToken += 1;
			}
			req.reply({ statusCode: 401, body: {} });
		});

		let pageLoads = 0;
		cy.on('window:load', () => {
			pageLoads += 1;
		});

		cy.visit('/login');
		cy.get('.loginForm').should('be.visible');
		cy.getCookie('keycloak').should('not.exist');

		// Leave time for a reload or another retry that must not happen.
		// eslint-disable-next-line cypress/no-unnecessary-waiting
		cy.wait(2000);

		cy.then(() => {
			expect(pageLoads, 'page loads').to.equal(1);
			expect(requestsWithToken, 'requests with the token').to.equal(1);
			expect(requestsWithoutToken, 'anonymous retries').to.equal(1);
		});
	});

	it('clears a stale token and recovers on a consulting-type registration route', () => {
		// isPublicAuthRoute() also matches /:slug/registration paths.
		// Verify that the same self-healing behaviour works on those routes, not
		// just on /login.
		cy.setCookie('keycloak', 'stale.invalid.token');

		cy.intercept('GET', /\/service\/topic\/public\/?$/, (req) => {
			if (req.headers.authorization) {
				req.reply({ statusCode: 401, body: {} });
			} else {
				req.reply({ statusCode: 200, body: [] });
			}
		}).as('publicTopicsRegistration');

		cy.visit('/suchtberatung/registration');
		cy.wait('@publicTopicsRegistration')
			.its('response.statusCode')
			.should('equal', 401);
		cy.wait('@publicTopicsRegistration')
			.its('response.statusCode')
			.should('equal', 200);

		// The stale cookie must be gone after recovery.
		cy.getCookie('keycloak').should('not.exist');
	});
});
