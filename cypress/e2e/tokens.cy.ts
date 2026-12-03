import { RENEW_BEFORE_EXPIRY_IN_MS } from '../../src/components/auth/auth';
import {
	getLocalStorageItem,
	getTokenExpiryFromLocalStorage
} from '../../src/components/sessionCookie/accessSessionLocalStorage';
import {
	closeWebSocketServer,
	mockWebSocket,
	startWebSocketServer
} from '../support/websocket';

/**
 * Waits until no lazy chunk is still loading. Webpack removes a chunk's
 * `<script data-webpack>` once it loaded. A `cy.tick` jump over the chunk
 * load timeout (120 s) while one is pending fires that timeout under the
 * fake clock and the app throws `ChunkLoadError` — seen on every PR once the
 * session view started loading a separate MUI icon chunk after login.
 */
const waitForPendingChunks = () =>
	cy.document({ log: false }).should((doc) => {
		expect(
			doc.querySelectorAll('script[data-webpack]'),
			'lazy chunks still loading'
		).to.have.length(0);
	});

const waitForTokenProcessing = () => {
	// TODO: don't arbitrarily wait for token to be processed, find some
	// way to cleanly determine that the token was processed instead.
	// possible candidates are spying on `localStorage` or `setTimeout`
	cy.wait(500); // eslint-disable-line cypress/no-unnecessary-waiting
	return waitForPendingChunks();
};

// A fake clock must advance through app boot; allow real time for the lazy
// chunks and refresh request to complete on a busy CI runner.
const tickUntilRequested = (alias: string, count: number, attempts = 240) =>
	cy.get<unknown[]>(`@${alias}.all`, { log: false }).then((calls) => {
		if (calls.length >= count) return;
		if (attempts <= 0) throw new Error(`${alias} was not requested`);
		cy.tick(250, { log: false });
		cy.wait(50, { log: false }); // eslint-disable-line cypress/no-unnecessary-waiting
		tickUntilRequested(alias, count, attempts - 1);
	});

describe('Keycloak Tokens', () => {
	let authTokenJson;
	before(() => {
		startWebSocketServer();
	});

	after(() => {
		closeWebSocketServer();
	});

	beforeEach(() => {
		cy.fixture('auth.token.json').then((fixture) => {
			authTokenJson = fixture;
		});
		// Keep unrelated shell requests off the local dev proxy during token tests.
		cy.intercept('GET', '**/service/users/temporary-account', {
			statusCode: 404
		});
		cy.intercept('GET', '**/service/users/call-knocks*', []);
		cy.intercept('GET', '**/service/users/appointments/upcoming*', []);
		cy.intercept(
			'GET',
			'**/service/users/sessions/consultants/deleted-askers*',
			[]
		);
		cy.intercept('POST', '**/service/matrix/sync/register/*', {
			statusCode: 204
		});
		mockWebSocket();
	});

	it('should get and store tokens and expiry time on login', () => {
		cy.login();

		cy.wait('@usersData');
		cy.get('.sessionsListItem:not(.skeleton)', { timeout: 30000 }).should(
			'be.visible'
		);

		cy.get('#appRoot').then(() => {
			cy.getCookie('keycloak').should('exist');
			cy.getCookie('refreshToken').should('exist');

			const tokenExpiry = getTokenExpiryFromLocalStorage();
			// eslint-disable-next-line @typescript-eslint/no-unused-expressions
			expect(tokenExpiry.accessTokenValidUntilTime).to.exist;
			// eslint-disable-next-line @typescript-eslint/no-unused-expressions
			expect(tokenExpiry.refreshTokenValidUntilTime).to.exist;
		});
	});

	it('should keep refreshing access token before it expires', () => {
		cy.clock();
		cy.login({ tickTimers: true });
		cy.wait('@usersData');
		cy.wait('@askerSessions');

		for (let check = 0; check < 3; check++) {
			waitForTokenProcessing();

			cy.tick(
				authTokenJson.expires_in * 1000 - RENEW_BEFORE_EXPIRY_IN_MS
			);
			cy.wait('@authToken').then((interception) => {
				expect(interception.request.body).to.include(
					'grant_type=refresh_token'
				);
			});
		}
	});

	it('should refresh the access token if its expired when loading the app', () => {
		cy.willReturn('consultingType', { statusCode: 404 });

		cy.clock();
		cy.login({ tickTimers: true });
		cy.wait('@usersData');
		cy.wait('@askerSessions');

		cy.clock().then((clock) => {
			clock.restore();
		});
		// Relative to the stored deadline: the login ticked the clock on.
		cy.then(() =>
			cy.clock(
				getTokenExpiryFromLocalStorage().accessTokenValidUntilTime + 1
			)
		);
		cy.reload();
		tickUntilRequested('authToken', 2);

		cy.wait('@authToken').then((interception) => {
			expect(interception.request.body).to.include(
				'grant_type=refresh_token'
			);
		});

		cy.tick(1000); // logout() call uses setTimeout
		cy.get('#appRoot').should('exist');
	});

	it('should logout if refresh token is already expired when loading the app', () => {
		cy.clock();
		cy.login({ tickTimers: true });
		cy.wait('@usersData');
		cy.wait('@askerSessions');

		cy.clock().then((clock) => {
			clock.restore();
		});
		// Relative to the stored deadline: the login ticked the clock on.
		cy.then(() =>
			cy.clock(
				getTokenExpiryFromLocalStorage().refreshTokenValidUntilTime + 1
			)
		);
		cy.reload();
		cy.tickUntil('#appRoot');
		waitForTokenProcessing();

		// The session is already dead, so the app tears it down locally
		// without a Keycloak logout call (1ab247e6a, a828dcc4e).
		cy.tickUntil('.loginForm');
		cy.get('.loginForm').should('exist');
	});

	it('should logout if refresh token is expired while the app is loaded', () => {
		cy.clock();
		cy.login({ tickTimers: true });
		cy.wait('@usersData');
		cy.wait('@askerSessions');

		waitForTokenProcessing();

		cy.tick(authTokenJson.refresh_expires_in * 1000 + 1);
		waitForTokenProcessing();

		// The session is already dead, so the app tears it down locally
		// without a Keycloak logout call (1ab247e6a, a828dcc4e).
		cy.tickUntil('.loginForm');
		cy.get('.loginForm').should('exist');
	});

	it('should not logout if refresh token is expired but access token is still valid', () => {
		cy.clock();
		cy.login({
			auth: { expires_in: 1800, refresh_expires_in: 600 },
			tickTimers: true
		});
		cy.wait('@usersData');
		cy.wait('@askerSessions');

		waitForTokenProcessing();
		cy.tick(600 * 1000);
		waitForTokenProcessing();

		cy.tick(1000); // logout() call uses setTimeout
		cy.get('.loginForm').should('not.exist');
	});

	it('should not logout if refresh token is expired but access token is still valid when the app loads', () => {
		const refreshExpiresIn = 600;

		cy.clock();
		cy.login({
			auth: { expires_in: 1800, refresh_expires_in: refreshExpiresIn },
			tickTimers: true
		});
		cy.wait('@usersData');
		cy.wait('@askerSessions');

		cy.clock().then((clock) => {
			clock.restore();
		});
		cy.then(() =>
			cy.clock(
				getTokenExpiryFromLocalStorage().refreshTokenValidUntilTime + 1
			)
		);
		cy.reload();
		cy.tickUntil('#appRoot');
		waitForTokenProcessing();

		cy.tick(1000); // logout() call uses setTimeout
		cy.get('.loginForm').should('not.exist');
	});
});
