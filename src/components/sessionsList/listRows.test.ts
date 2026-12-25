import { describe, expect, it } from 'vite-plus/test';
import { buildListRows, type ListRow } from './listRows';
import type { DeletedAskerRow } from './deletedAskerRows';

const deleted = (id: number): DeletedAskerRow => ({
	key: `deleted-asker:${id}`,
	formerSessionId: id,
	timestamp: id
});

const sessions = (count: number) =>
	Array.from({ length: count }, (_, index) => ({ id: index + 100 }));

const outline = (rows: ListRow<unknown, unknown>[]) =>
	rows.map((row) => [row.key, row.edges.isGroupStart, row.edges.isGroupEnd]);

describe('buildListRows', () => {
	it('draws deleted cards, conversations, trailing rows and drafts as one outline', () => {
		const rows = buildListRows({
			sessions: sessions(2),
			sessionKey: (session) => `session:${session.id}`,
			isSessionActive: () => false,
			placement: { before: [[deleted(1)], []], trailing: [deleted(2)] },
			isDeletedActive: () => false,
			drafts: [{ scopeKey: 'draft:a' }],
			draftKey: (draft) => draft.scopeKey
		});

		expect(rows.map((row) => row.kind)).toEqual([
			'deletedAsker',
			'session',
			'session',
			'deletedAsker',
			'draft'
		]);
		expect(outline(rows)).toEqual([
			['deleted-asker:1', true, false],
			['session:100', false, false],
			['session:101', false, false],
			['deleted-asker:2', false, false],
			['draft:a', false, true]
		]);
	});

	it('parts the outline around an active deleted card', () => {
		const rows = buildListRows({
			sessions: sessions(2),
			sessionKey: (session) => `session:${session.id}`,
			isSessionActive: () => false,
			placement: { before: [[], [deleted(1)]], trailing: [] },
			isDeletedActive: (row) => row.formerSessionId === 1
		});

		const [first, active, last] = rows;
		expect(first.edges).toMatchObject({
			isGroupEnd: true,
			isBeforeActive: true
		});
		expect(active).toMatchObject({ kind: 'deletedAsker', active: true });
		expect(last.edges).toMatchObject({
			isGroupStart: true,
			isAfterActive: true
		});
	});

	it('matches the plain list when there are no other rows', () => {
		const rows = buildListRows({
			sessions: sessions(3),
			sessionKey: (session) => `session:${session.id}`,
			isSessionActive: (_, index) => index === 1,
			placement: { before: [[], [], []], trailing: [] }
		});

		expect(
			rows.map((row) => [row.edges.isGroupStart, row.edges.isGroupEnd])
		).toEqual([
			[true, true],
			[false, false],
			[true, true]
		]);
		expect(rows[0].edges.isBeforeActive).toBe(true);
		expect(rows[2].edges.isAfterActive).toBe(true);
	});

	it('leaves out trailing deleted cards while the list cannot tell they are the oldest', () => {
		const rows = buildListRows({
			sessions: sessions(1),
			sessionKey: (session) => `session:${session.id}`,
			isSessionActive: () => false,
			placement: { before: [[]], trailing: [deleted(1)] },
			showTrailing: false
		});

		expect(outline(rows)).toEqual([['session:100', true, true]]);
	});

	it('closes a draft-only list at both ends', () => {
		const rows = buildListRows({
			sessions: [],
			sessionKey: () => 'never',
			isSessionActive: () => false,
			placement: { before: [], trailing: [] },
			drafts: [{ scopeKey: 'draft:a' }, { scopeKey: 'draft:b' }],
			draftKey: (draft) => draft.scopeKey
		});

		expect(outline(rows)).toEqual([
			['draft:a', true, false],
			['draft:b', false, true]
		]);
	});

	it('returns no rows for an empty list', () => {
		expect(
			buildListRows({
				sessions: [],
				sessionKey: () => 'never',
				isSessionActive: () => false,
				placement: { before: [], trailing: [] }
			})
		).toEqual([]);
	});
});
