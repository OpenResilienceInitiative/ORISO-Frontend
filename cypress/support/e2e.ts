import 'cypress-file-upload';
import './commands';

before(() => {
	Cypress.env('TENANT_ENABLED', '1');
});

beforeEach(() => {
	// An explicit pick; the legacy 'locale' key is no longer read (#2654).
	window.localStorage.setItem('localeChoice', 'de');
	window.localStorage.setItem('showDevTools', '0');
	window.localStorage.setItem('e2ee_disabled', '1');

	cy.mockApi();
	cy.fixture('service.settings.json').then((content) => {
		cy.willReturn('settings', content);
	});
	cy.fixture('service.tenant.public.json').then((content) => {
		cy.willReturn('service.tenant.public', content);
	});
	cy.fixture('service.topics.json').then((content) => {
		cy.willReturn('topics', content);
	});
	cy.fixture('service.topicGroups.json').then((content) => {
		cy.willReturn('topicGroups', content);
	});
});

afterEach(() => {
	cy.window().then((win) => {
		win.location.href = 'about:blank';
	});
	cy.url().should('eq', 'about:blank');
});
