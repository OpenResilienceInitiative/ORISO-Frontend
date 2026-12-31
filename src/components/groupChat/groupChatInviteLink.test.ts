import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	buildGroupChatInviteLink,
	buildGroupChatInviteLinkForOrigin,
	currentHostGroupChatInviteLink,
	parseGroupChatInviteId,
	resolveGroupChatInvite,
	takeGroupChatInviteFromUrl
} from './groupChatInviteLink';
import {
	forgetGroupInviteToken,
	rememberGroupInviteToken
} from './groupInviteTokenMemory';

const TOKEN = 'Ab3_x-Yz';

describe('buildGroupChatInviteLink', () => {
	it('uses the stable numeric Series id as gcid', () => {
		expect(
			buildGroupChatInviteLink(
				'https://app.oriso-dev.site/login',
				1013,
				undefined,
				TOKEN
			)
		).toBe(`https://app.oriso-dev.site/login#gc=1013.${TOKEN}`);
	});

	/* A newcomer who follows the link cannot see the group before logging in,
	   so the link has to name the group's Beratungsstelle itself. Without it
	   registration asks for topic, postcode and agency, and the group's own
	   agency is often not in that search (gcid=19 on dev: "Keine
	   Online-Beratungsstelle gefunden"). */
	it("names the group's agency so registration can preselect it", () => {
		expect(
			buildGroupChatInviteLink(
				'https://dev.oriso.org/login',
				19,
				19,
				TOKEN
			)
		).toBe(`https://dev.oriso.org/login?aid=19#gc=19.${TOKEN}`);
	});

	it.each([undefined, null])(
		'leaves the agency out when it is not known (%s)',
		(agencyId) => {
			expect(
				buildGroupChatInviteLink(
					'https://dev.oriso.org/login',
					19,
					agencyId,
					TOKEN
				)
			).toBe(`https://dev.oriso.org/login#gc=19.${TOKEN}`);
		}
	);
});

describe('invite link for the current host (#1499)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('builds the link on the origin it is given', () => {
		expect(
			buildGroupChatInviteLinkForOrigin(
				'https://dev.example.org',
				7,
				undefined,
				TOKEN
			)
		).toBe(`https://dev.example.org/login#gc=7.${TOKEN}`);
	});

	it('tolerates a trailing slash and keeps a port', () => {
		expect(
			buildGroupChatInviteLinkForOrigin(
				'http://localhost:9001/',
				7,
				undefined,
				TOKEN
			)
		).toBe(`http://localhost:9001/login#gc=7.${TOKEN}`);
	});

	it('follows the host the app runs on, never the production host', () => {
		vi.stubGlobal('window', {
			location: { origin: 'https://predev.example.org' }
		});
		const link = currentHostGroupChatInviteLink(4711, undefined, TOKEN);
		expect(link).toBe(`https://predev.example.org/login#gc=4711.${TOKEN}`);
		expect(link).not.toContain('app.oriso.org');
	});

	it('carries the agency on the current host as well', () => {
		expect(
			buildGroupChatInviteLinkForOrigin(
				'https://dev.oriso.org',
				19,
				19,
				TOKEN
			)
		).toBe(`https://dev.oriso.org/login?aid=19#gc=19.${TOKEN}`);
	});
});

/* ORISO-UserService#1237: the group number alone is guessable, so anybody could
   join any self-help group. The link now also carries the group's secret invite
   token. It rides inside `gcid` so every place that already passes `gcid` along
   (login, registration, redirect) keeps working unchanged. */
describe('invite token in the link (#1237)', () => {
	it('puts the token next to the group number, behind the #', () => {
		expect(
			buildGroupChatInviteLink(
				'https://dev.oriso.org/login',
				19,
				19,
				'Ab3_x-Yz'
			)
		).toBe('https://dev.oriso.org/login?aid=19#gc=19.Ab3_x-Yz');
	});

	/* UserService#1248 answers a number-only join with 403, so a new link
	   without the token would only ever lead to an error. */
	it.each([undefined, null, ''])(
		'builds no link while the token is missing (%s)',
		(token) => {
			expect(
				buildGroupChatInviteLink(
					'https://dev.oriso.org/login',
					19,
					19,
					token
				)
			).toBeNull();
			expect(
				buildGroupChatInviteLinkForOrigin(
					'https://dev.oriso.org',
					19,
					19,
					token
				)
			).toBeNull();
		}
	);

	it('reads the group number and the token back out of gcid', () => {
		expect(parseGroupChatInviteId('19.Ab3_x-Yz')).toEqual({
			seriesId: '19',
			inviteToken: 'Ab3_x-Yz'
		});
	});

	it('still reads an old link that only has the number', () => {
		expect(parseGroupChatInviteId(' 19 ')).toEqual({ seriesId: '19' });
	});

	it.each([null, undefined, '', 'abc', '19.', '19.to ken', '.tok'])(
		'rejects what is not an invite id (%s)',
		(gcid) => {
			expect(parseGroupChatInviteId(gcid)).toBeNull();
		}
	);
});

/* #1684: the address of a page lands in history, access logs, the Referer
   and screenshots. The token therefore rides in the fragment, which the
   browser never sends to a server, and the app takes it out of the address
   on the first load. */
describe('invite token out of the address (#1684)', () => {
	it('keeps the token out of the part of a new link a server sees', () => {
		const link = buildGroupChatInviteLink(
			'https://dev.oriso.org/login',
			19,
			7,
			TOKEN
		) as string;
		const url = new URL(link);
		expect(`${url.origin}${url.pathname}${url.search}`).not.toContain(
			TOKEN
		);
		expect(url.searchParams.get('gcid')).toBeNull();
		expect(url.hash).toBe(`#gc=19.${TOKEN}`);
	});

	it('takes the token out of a new link and leaves only the number', () => {
		expect(
			takeGroupChatInviteFromUrl(
				`https://dev.oriso.org/login?aid=7#gc=19.${TOKEN}`
			)
		).toEqual({
			seriesId: '19',
			inviteToken: TOKEN,
			url: 'https://dev.oriso.org/login?aid=7&gcid=19'
		});
	});

	it('takes the token out of an old ?gcid=<n>.<token> link', () => {
		expect(
			takeGroupChatInviteFromUrl(
				`https://dev.oriso.org/login?gcid=19.${TOKEN}&aid=7`
			)
		).toEqual({
			seriesId: '19',
			inviteToken: TOKEN,
			url: 'https://dev.oriso.org/login?gcid=19&aid=7'
		});
	});

	it('keeps any other part of the fragment', () => {
		expect(
			takeGroupChatInviteFromUrl(
				`https://dev.oriso.org/login#x=1&gc=19.${TOKEN}&y`
			)
		).toEqual({
			seriesId: '19',
			inviteToken: TOKEN,
			url: 'https://dev.oriso.org/login?gcid=19#x=1&y'
		});
	});

	it('prefers the fragment when a link carries both', () => {
		expect(
			takeGroupChatInviteFromUrl(
				`https://dev.oriso.org/login?gcid=3.old#gc=19.${TOKEN}`
			)
		).toEqual({
			seriesId: '19',
			inviteToken: TOKEN,
			url: 'https://dev.oriso.org/login?gcid=19'
		});
	});

	it.each([
		'https://dev.oriso.org/login?gcid=19&aid=7',
		'https://dev.oriso.org/login?aid=7',
		'https://dev.oriso.org/login?gcid=abc',
		'https://dev.oriso.org/login#gc=abc',
		'https://dev.oriso.org/app#something'
	])('has nothing to take from %s', (href) => {
		expect(takeGroupChatInviteFromUrl(href)).toBeNull();
	});

	describe('the number alone finds the token kept for this tab', () => {
		afterEach(() => forgetGroupInviteToken('19'));

		it('adds the remembered token to a number-only id', () => {
			rememberGroupInviteToken('19', TOKEN);
			expect(resolveGroupChatInvite('19')).toEqual({
				seriesId: '19',
				inviteToken: TOKEN
			});
		});

		it('keeps a token the id carries itself', () => {
			rememberGroupInviteToken('19', 'other');
			expect(resolveGroupChatInvite(`19.${TOKEN}`)).toEqual({
				seriesId: '19',
				inviteToken: TOKEN
			});
		});

		it('stays number-only when nothing is remembered', () => {
			expect(resolveGroupChatInvite('19')).toEqual({ seriesId: '19' });
		});

		it('rejects what is not an invite id', () => {
			expect(resolveGroupChatInvite('abc')).toBeNull();
		});
	});
});
