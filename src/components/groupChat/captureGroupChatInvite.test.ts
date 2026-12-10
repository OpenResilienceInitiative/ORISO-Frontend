// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { captureGroupChatInvite } from './captureGroupChatInvite';
import {
	forgetGroupInviteToken,
	groupInviteTokenFor
} from './groupInviteTokenMemory';

const TOKEN = 'Ab3_x-Yz';

const open = (path: string) => window.history.replaceState(null, '', path);
const address = () => window.location.href;

/**
 * #1684: whoever opens an invite link must not keep its secret in the address
 * bar or the back-button history. The first load reads it once, keeps it for
 * this tab and replaces the address with one that only names the group.
 */
describe('captureGroupChatInvite', () => {
	afterEach(() => {
		forgetGroupInviteToken('19');
		open('/');
	});

	it('keeps the token of a new link and removes it from the address', () => {
		open(`/login?aid=7#gc=19.${TOKEN}`);
		const entries = window.history.length;

		captureGroupChatInvite();

		expect(groupInviteTokenFor('19')).toBe(TOKEN);
		expect(address()).not.toContain(TOKEN);
		expect(window.location.pathname).toBe('/login');
		expect(window.location.search).toBe('?aid=7&gcid=19');
		expect(window.location.hash).toBe('');
		/* Replaced, not pushed: no history entry keeps the token. */
		expect(window.history.length).toBe(entries);
	});

	it('does the same for an old ?gcid=<n>.<token> link', () => {
		open(`/login?gcid=19.${TOKEN}&aid=7`);

		captureGroupChatInvite();

		expect(groupInviteTokenFor('19')).toBe(TOKEN);
		expect(address()).not.toContain(TOKEN);
		expect(window.location.search).toBe('?gcid=19&aid=7');
	});

	it('leaves a number-only link as it is', () => {
		open('/login?gcid=19&aid=7');

		captureGroupChatInvite();

		expect(groupInviteTokenFor('19')).toBeUndefined();
		expect(window.location.search).toBe('?gcid=19&aid=7');
	});

	it('keeps the router state of the entry it replaces', () => {
		window.history.replaceState(
			{ idx: 0, key: 'k' },
			'',
			`/login#gc=19.${TOKEN}`
		);

		captureGroupChatInvite();

		expect(window.history.state).toEqual({ idx: 0, key: 'k' });
	});
});
