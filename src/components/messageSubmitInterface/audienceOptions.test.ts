import { describe, expect, it } from 'vite-plus/test';

import {
	AUDIENCE_ALL,
	audienceIdentityKeys,
	buildAudienceRoster,
	buildAudienceOptions,
	classifyAudienceKind,
	unmatchedMemberKind,
	createAudienceCollector,
	createIdentityLookup,
	clearLegacyAudienceSelections,
	resolveMentionCandidates,
	conversationMentionCandidates,
	roomMentionMemberIds,
	roomMemberMentionDirectory,
	type AudienceOption
} from './audienceOptions';
import { encodeUsername } from '../../utils/encryptionHelpers';

const option = (
	value: string,
	kind: AudienceOption['kind'] = 'person'
): AudienceOption => ({
	value,
	label: value,
	kind
});

const withAll = (...rest: AudienceOption[]): AudienceOption[] => [
	{ value: AUDIENCE_ALL, label: 'Send to all', kind: 'all' },
	...rest
];

describe('buildAudienceOptions (the @-mention roster)', () => {
	it('lists the people of a group after the "everyone" entry', () => {
		const people = [
			option('@homer:example.org'),
			option('@marge:example.org')
		];
		expect(buildAudienceOptions(people, withAll()[0], true)).toEqual(
			withAll(...people)
		);
	});

	it('keeps a single counterpart of a 1:1 without an "everyone" entry', () => {
		const people = [option('@homer:example.org')];
		expect(buildAudienceOptions(people, withAll()[0])).toEqual(people);
	});
});

describe('classifyAudienceKind', () => {
	const roster = buildAudienceRoster({
		askerIds: ['@enc.katze_mika_1234:example.org', 'katze_mika_1234'],
		consultantIds: ['@consultant42:example.org'],
		supervisorIds: ['@moderator7:example.org']
	});

	it('marks the sentinel as "all"', () => {
		expect(classifyAudienceKind(AUDIENCE_ALL, roster)).toBe('all');
	});

	it('recognises the asker by their Matrix id', () => {
		expect(
			classifyAudienceKind('@enc.katze_mika_1234:example.org', roster)
		).toBe('asker');
	});

	it('recognises the asker by their bare username', () => {
		expect(classifyAudienceKind('katze_mika_1234', roster)).toBe('asker');
	});

	it('recognises a consultant', () => {
		expect(classifyAudienceKind('@consultant42:example.org', roster)).toBe(
			'consultant'
		);
	});

	it('can classify unknown self-help room members as askers', () => {
		expect(classifyAudienceKind('@joined-asker:x', roster, 'asker')).toBe(
			'asker'
		);
	});

	it('recognises a supervisor', () => {
		expect(classifyAudienceKind('@moderator7:example.org', roster)).toBe(
			'supervisor'
		);
	});

	/**
	 * Supervision outranks the counselling role: someone listed as both is a
	 * moderator for the purpose of this conversation, and the icon has to say
	 * so.
	 */
	it('prefers supervisor over consultant when a person is both', () => {
		const both = buildAudienceRoster({
			askerIds: [],
			consultantIds: ['@consultant42:example.org'],
			supervisorIds: ['@consultant42:example.org']
		});
		expect(classifyAudienceKind('@consultant42:example.org', both)).toBe(
			'supervisor'
		);
	});

	/**
	 * A display name containing the word "Berater" must not be enough to make
	 * someone a counsellor — that string test is exactly what this replaces.
	 */
	it('does not infer a role from the label text', () => {
		expect(
			classifyAudienceKind(
				'@gutmuetiger_berater_biber:example.org',
				roster
			)
		).toBe('person');
	});

	it('falls back to "person" for anyone unmatched', () => {
		expect(classifyAudienceKind('@someone-else:example.org', roster)).toBe(
			'person'
		);
	});
});

describe('audienceIdentityKeys', () => {
	it('recognises one person across the spellings they arrive in', () => {
		const keys = audienceIdentityKeys('@enc.katze_mika:example.org');
		expect(keys.has('katze_mika')).toBe(true);
		expect(keys.has('enc.katze_mika')).toBe(true);
		expect(keys.has('@enc.katze_mika:example.org')).toBe(true);
	});

	/** The whole point: the homeserver must never become an identity. */
	it('never yields the homeserver as a key', () => {
		const keys = audienceIdentityKeys('@consultant42:example.org');
		expect(keys.has('oriso')).toBe(false);
		expect(keys.has('example.org')).toBe(false);
	});

	it('has nothing in common with another account on the same homeserver', () => {
		const mine = audienceIdentityKeys('@consultant42:example.org');
		const theirs = audienceIdentityKeys('@moderator7:example.org');
		const shared = [...mine].filter((key) => theirs.has(key));
		expect(shared).toEqual([]);
	});
});

describe('createAudienceCollector', () => {
	it('excludes technical owners from both session DTO and Matrix identities', () => {
		const collector = createAudienceCollector(['@bart:predev.oriso.org']);
		collector.add('group-chat-system-40', 'Technical session owner');
		collector.add(
			'@group-chat-system-40:predev.oriso.org',
			'Technical member'
		);
		collector.add('@system:predev.oriso.org', 'System notice sender');
		collector.add('@agency-12-service:predev.oriso.org', 'Agency service');
		collector.add('@homer:predev.oriso.org', 'Homer');
		expect(collector.entries()).toEqual([
			['@homer:predev.oriso.org', 'Homer']
		]);
	});

	/**
	 * The regression this collector exists for.
	 *
	 * De-duplication used to run through the composer's fuzzy
	 * `getComparableAudienceIds`, which adds every token of four or more
	 * characters — so `@consultant42:example.org` contributed `example`, and every
	 * account on the homeserver looked like a duplicate of every other one. The
	 * second recipient was silently dropped and the message went out narrowed
	 * to the wrong audience.
	 */
	it('keeps two different people who share a homeserver', () => {
		const collector = createAudienceCollector([]);
		collector.add('@consultant42:example.org', 'K. Paulstätter');
		collector.add('@moderator7:example.org', 'B. Pardon');

		expect(collector.entries()).toEqual([
			['@consultant42:example.org', 'K. Paulstätter'],
			['@moderator7:example.org', 'B. Pardon']
		]);
	});

	it('keeps a whole room of accounts on one homeserver', () => {
		const collector = createAudienceCollector([]);
		[
			'@enc.katze_mika:example.org',
			'@consultant42:example.org',
			'@moderator7:example.org',
			'@someone-else:example.org'
		].forEach((id) => collector.add(id, id));

		expect(collector.entries()).toHaveLength(4);
	});

	it('still collapses the same person arriving twice', () => {
		const collector = createAudienceCollector([]);
		collector.add('@enc.katze_mika:example.org', 'Katze Mika');
		// The session payload calls the same asker by their bare username.
		collector.add('katze_mika', 'katze_mika');

		expect(collector.entries()).toEqual([
			['@enc.katze_mika:example.org', 'Katze Mika']
		]);
	});

	it('reports whether an entry was taken', () => {
		const collector = createAudienceCollector([]);
		expect(collector.add('@consultant42:example.org', 'K.')).toBe(true);
		expect(collector.add('consultant42', 'K.')).toBe(false);
		expect(collector.add('', 'nobody')).toBe(false);
	});

	/**
	 * The same defect on the self test, and the more damaging half: it runs
	 * before de-duplication, over the Matrix room member list. With the fuzzy
	 * matcher the signed-in consultant's own `example` token matched every member
	 * of the room, so the loop discarded all of them as "me" and the selector
	 * fell back to whatever the explicit additions could supply.
	 */
	it('does not mistake a colleague on the same homeserver for the viewer', () => {
		const collector = createAudienceCollector(['@consultant1:example.org']);

		expect(collector.isSelf('@moderator7:example.org')).toBe(false);
		expect(collector.isSelf('@enc.katze_mika:example.org')).toBe(false);
		expect(collector.isSelf('@consultant1:example.org')).toBe(true);
	});

	it('drops the viewer however their own id is spelled', () => {
		const collector = createAudienceCollector([
			'@consultant1:example.org',
			'consultant1',
			'Kim Paulstätter'
		]);
		collector.add('@consultant1:example.org', 'me');
		collector.add('consultant1', 'me');
		collector.add('@moderator7:example.org', 'B. Pardon');

		expect(collector.entries()).toEqual([
			['@moderator7:example.org', 'B. Pardon']
		]);
	});

	/** Two generated pseudonyms can share a word without being one person. */
	it('does not merge two people who merely share a name word', () => {
		const collector = createAudienceCollector([]);
		collector.add('@alpaka_mika:example.org', 'sanftes Alpaka Mika');
		collector.add('@alpaka_leon:example.org', 'gutmütiges Alpaka Leon');

		expect(collector.entries()).toHaveLength(2);
	});
});

describe('createIdentityLookup', () => {
	it('finds the entry whichever spelling of the id is used', () => {
		const lookup = createIdentityLookup<string>();
		lookup.set(['@moderator7:example.org', 'moderator7'], 'B. Pardon');

		expect(lookup.get('@moderator7:example.org')).toBe('B. Pardon');
		expect(lookup.get('moderator7')).toBe('B. Pardon');
	});

	/**
	 * Under the fuzzy matcher a single supervisor lent their label — and with
	 * it the moderator icon — to everybody sharing the homeserver.
	 */
	it('does not hand a supervisor label to their homeserver neighbours', () => {
		const lookup = createIdentityLookup<string>();
		lookup.set(['@moderator7:example.org'], 'B. Pardon');

		expect(lookup.get('@consultant42:example.org')).toBeUndefined();
		expect(lookup.get('@enc.katze_mika:example.org')).toBeUndefined();
	});

	it('keeps the first label written for an identity', () => {
		const lookup = createIdentityLookup<string>();
		lookup.set(['moderator7'], 'B. Pardon');
		lookup.set(['moderator7'], 'raw-id-fallback');

		expect(lookup.get('moderator7')).toBe('B. Pardon');
	});

	it('ignores empty ids', () => {
		const lookup = createIdentityLookup<string>();
		lookup.set([null, undefined, '  '], 'nobody');

		expect(lookup.size).toBe(0);
		expect(lookup.get('')).toBeUndefined();
	});
});

describe('unmatchedMemberKind', () => {
	it('counts an unmatched self-help member as a client only once counsellors are known', () => {
		expect(unmatchedMemberKind(true, 'ready')).toBe('asker');
		// An asker has no directory; counsellors come from the session itself.
		expect(unmatchedMemberKind(true, 'unavailable')).toBe('asker');
	});

	it('leaves members unclassified while counsellor identities are unresolved', () => {
		expect(unmatchedMemberKind(true, 'loading')).toBe('person');
		expect(unmatchedMemberKind(true, 'error')).toBe('person');
		expect(unmatchedMemberKind(false, 'ready')).toBe('person');
	});
});

describe('clearLegacyAudienceSelections', () => {
	const storageWith = (entries: Record<string, string>) => {
		const data = new Map(Object.entries(entries));
		return {
			get length() {
				return data.size;
			},
			key: (index: number) => [...data.keys()][index] ?? null,
			removeItem: (key: string) => void data.delete(key),
			keys: () => [...data.keys()]
		};
	};

	it('removes every recipient choice the removed menu stored, for any chat', () => {
		const storage = storageWith({
			'oriso.audienceSelection.9001': '["@homer:example.org"]',
			'oriso.audienceSelection.42': '["__all__"]',
			'oriso.draft.9001': 'keep me'
		});
		clearLegacyAudienceSelections(storage);
		expect(storage.keys()).toEqual(['oriso.draft.9001']);
	});

	it('does nothing without storage', () => {
		expect(() => clearLegacyAudienceSelections(undefined)).not.toThrow();
	});
});
describe('roomMentionMemberIds', () => {
	it('offers the joined and invited members, without the author (#1998)', () => {
		const room = {
			getMembers: () => [
				{ userId: '@marge:dev.example', membership: 'join' },
				{ userId: '@patty:dev.example', membership: 'invite' },
				{ userId: '@selma:dev.example', membership: 'leave' },
				{ userId: '@bob:dev.example', membership: 'ban' },
				{ userId: '@me:dev.example', membership: 'join' },
				{ membership: 'join' }
			]
		};
		expect(roomMentionMemberIds(room, '@me:dev.example')).toEqual([
			'@marge:dev.example',
			'@patty:dev.example'
		]);
	});

	it('offers nobody for a room the client does not know yet', () => {
		expect(roomMentionMemberIds(null)).toEqual([]);
		expect(roomMentionMemberIds({})).toEqual([]);
	});
});

describe('resolveMentionCandidates', () => {
	const person = (username: string) => ({ displayName: username, username });

	it('matches a decoded directory name to the member Matrix id (#1998)', () => {
		const directory = new Map([['id-1', person('Hans.Meier')]]);
		expect(
			resolveMentionCandidates(directory, ['@hans.meier:dev.example'])
		).toEqual([
			{
				id: 'id-1',
				displayName: 'Hans.Meier',
				username: 'Hans.Meier',
				matrixUserId: '@hans.meier:dev.example',
				isInRoom: true
			}
		]);
	});

	it('does not pick a server for an ambiguous legacy directory name', () => {
		const directory = new Map([['id-1', person('hans.meier')]]);
		const [candidate] = resolveMentionCandidates(directory, [
			'@hans.meier:dev.example',
			'@hans.meier:other.example'
		]);
		expect(candidate.matrixUserId).toBeUndefined();
		expect(candidate.isInRoom).toBe(false);
	});

	it('marks a supervisor known only by the stored name as in the chat', () => {
		const directory = new Map([['id-1', person('hans.meier')]]);
		const [candidate] = resolveMentionCandidates(directory, [
			encodeUsername('hans.meier')
		]);
		expect(candidate.isInRoom).toBe(true);
		expect(candidate.matrixUserId).toBeUndefined();
	});

	it('never lends a shared surname, or the homeserver, to someone else', () => {
		const directory = new Map([
			['id-1', person('hans.meier')],
			['id-2', person('oriso.admin')]
		]);
		const candidates = resolveMentionCandidates(directory, [
			'@anna.meier:dev.oriso.org'
		]);
		candidates.forEach((candidate) => {
			expect(candidate.isInRoom).toBe(false);
			expect(candidate.matrixUserId).toBeUndefined();
		});
	});

	describe('a colleague who is not in the room (#1998)', () => {
		const directory = new Map([
			[
				'id-1',
				{
					...person('hans.meier'),
					matrixUserId: '@hans.meier:dev.example'
				}
			]
		]);

		it('is reached by their own id where the server allows it', () => {
			const [candidate] = resolveMentionCandidates(directory, [], true);
			expect(candidate.isInRoom).toBe(false);
			expect(candidate.matrixUserId).toBe('@hans.meier:dev.example');
		});

		it('does not match the same local part on a different homeserver', () => {
			const [candidate] = resolveMentionCandidates(directory, [
				'@hans.meier:other.example'
			]);
			expect(candidate.isInRoom).toBe(false);
			expect(candidate.matrixUserId).toBeUndefined();
		});

		it('keeps the exact member when two servers have the same local part', () => {
			const [candidate] = resolveMentionCandidates(directory, [
				'@hans.meier:dev.example',
				'@hans.meier:other.example'
			]);
			expect(candidate.isInRoom).toBe(true);
			expect(candidate.matrixUserId).toBe('@hans.meier:dev.example');
		});

		it('gets no id in any other chat', () => {
			const [candidate] = resolveMentionCandidates(directory, []);
			expect(candidate.isInRoom).toBe(false);
			expect(candidate.matrixUserId).toBeUndefined();
		});

		it('gets no id from an older server or a malformed value', () => {
			const [withoutId, malformed] = resolveMentionCandidates(
				new Map([
					['id-1', person('hans.meier')],
					[
						'id-2',
						{ ...person('anna.meier'), matrixUserId: 'anna.meier' }
					]
				]),
				[],
				true
			);
			expect(withoutId.matrixUserId).toBeUndefined();
			expect(malformed.matrixUserId).toBeUndefined();
		});
	});

	it('finds a member by the directory Matrix id alone', () => {
		const [candidate] = resolveMentionCandidates(
			new Map([
				[
					'id-1',
					{
						...person('hans.meier'),
						matrixUserId: '@h-meier:dev.example'
					}
				]
			]),
			['@h-meier:dev.example']
		);
		expect(candidate.isInRoom).toBe(true);
		expect(candidate.matrixUserId).toBe('@h-meier:dev.example');
	});

	it('survives a member name that only looks encoded', () => {
		const directory = new Map([['id-1', person('hans.meier')]]);
		expect(() =>
			resolveMentionCandidates(directory, ['enc.bad1'])
		).not.toThrow();
	});
});

describe('roomMemberMentionDirectory (FE#1211 internal colleague chat)', () => {
	// An internal colleague chat has no counselling centre, so the agency
	// list cannot name its people. Every member of that room is a colleague,
	// so the room itself is the directory.
	const room = {
		getMembers: () => [
			{
				userId: '@marge:dev.example',
				name: 'Marge Simpson',
				membership: 'join'
			},
			{ userId: '@patty:dev.example', name: '', membership: 'invite' },
			{
				userId: '@selma:dev.example',
				name: 'Selma',
				membership: 'leave'
			},
			{
				userId: '@system:dev.example',
				name: 'System',
				membership: 'join'
			},
			{
				userId: '@clancy:dev.example',
				name: 'Clancy',
				membership: 'join'
			}
		]
	};

	it('names every joined or invited colleague except the author', () => {
		const directory = roomMemberMentionDirectory(
			room,
			'@clancy:dev.example'
		);
		expect(Array.from(directory.entries())).toEqual([
			[
				'@marge:dev.example',
				{
					displayName: 'Marge Simpson',
					username: 'marge',
					matrixUserId: '@marge:dev.example'
				}
			],
			[
				'@patty:dev.example',
				{
					displayName: 'patty',
					username: 'patty',
					matrixUserId: '@patty:dev.example'
				}
			]
		]);
	});

	it('lets every listed colleague be mentioned with their own id', () => {
		const self = '@clancy:dev.example';
		const candidates = resolveMentionCandidates(
			roomMemberMentionDirectory(room, self),
			roomMentionMemberIds(room, self)
		);
		expect(
			candidates.map(({ displayName, matrixUserId, isInRoom }) => ({
				displayName,
				matrixUserId,
				isInRoom
			}))
		).toEqual([
			{
				displayName: 'Marge Simpson',
				matrixUserId: '@marge:dev.example',
				isInRoom: true
			},
			{
				displayName: 'patty',
				matrixUserId: '@patty:dev.example',
				isInRoom: true
			}
		]);
	});

	it('is empty when the room is not loaded yet', () => {
		expect(
			roomMemberMentionDirectory(undefined, '@clancy:dev.example').size
		).toBe(0);
	});
});

describe('conversationMentionCandidates', () => {
	const options = [
		{ value: AUDIENCE_ALL, label: 'Alle', kind: 'all' as const },
		{
			value: '@enc.ratsuchend:example.org',
			label: 'ratsuchend',
			kind: 'asker' as const
		},
		{
			value: '@sabine:example.org',
			label: 'S. Fähndrich',
			kind: 'consultant' as const
		},
		{
			value: '@supervisorin:example.org',
			label: 'Supervisorin',
			kind: 'supervisor' as const
		}
	];

	it('offers a counsellor only the advice seeker in a 1:1 chat', () => {
		expect(conversationMentionCandidates(options, 'counterpart')).toEqual([
			{
				id: '@enc.ratsuchend:example.org',
				displayName: 'ratsuchend',
				username: 'enc.ratsuchend',
				matrixUserId: '@enc.ratsuchend:example.org',
				isInRoom: true
			}
		]);
	});

	it('offers a Gesprächskreis only its own participants', () => {
		const room = {
			getJoinedMembers: () =>
				options.slice(1).map(({ value }) => ({ userId: value }))
		};
		expect(
			conversationMentionCandidates(options, 'participants', room).map(
				(candidate) => candidate.id
			)
		).toEqual([
			'@enc.ratsuchend:example.org',
			'@sabine:example.org',
			'@supervisorin:example.org'
		]);
	});

	it('never puts the stored enc. form of a name on a pill', () => {
		const [candidate] = conversationMentionCandidates(
			[
				{
					value: '@enc.mfrgg...:example.org',
					label: 'enc.mfrgg...',
					kind: 'asker'
				}
			],
			'counterpart'
		);
		expect(candidate.displayName).toBe('abc');
		expect(candidate.username).toBe('abc');
	});

	it('drops participants who have left the group', () => {
		const room = {
			getMembers: () => [
				{ userId: '@enc.ratsuchend:example.org', membership: 'join' },
				{ userId: '@sabine:example.org', membership: 'leave' },
				{ userId: '@supervisorin:example.org', membership: 'ban' }
			]
		};
		expect(
			conversationMentionCandidates(options, 'participants', room).map(
				(candidate) => candidate.id
			)
		).toEqual(['@enc.ratsuchend:example.org']);
	});

	it('excludes assigned consultants and invitees who have never joined the group', () => {
		const room = {
			getMembers: () => [
				{ userId: '@enc.ratsuchend:example.org', membership: 'join' },
				{ userId: '@supervisorin:example.org', membership: 'invite' }
			]
		};
		expect(
			conversationMentionCandidates(options, 'participants', room).map(
				(candidate) => candidate.id
			)
		).toEqual(['@enc.ratsuchend:example.org']);
	});

	it('does not offer the group audience while the room is loading', () => {
		expect(conversationMentionCandidates(options, 'participants')).toEqual(
			[]
		);
	});

	it('names nobody before anyone is resolved in the conversation', () => {
		expect(
			conversationMentionCandidates([options[0]], 'counterpart')
		).toEqual([]);
	});

	it('offers no advice seeker known only by username: a mention without a Matrix id notifies nobody', () => {
		expect(
			conversationMentionCandidates(
				[
					{
						value: 'sanftes.alpaka.kala',
						label: 'Sanftes Alpaka Kala',
						kind: 'asker'
					}
				],
				'counterpart'
			)
		).toEqual([]);
	});
});
