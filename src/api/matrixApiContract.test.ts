import { describe, expect, it, vi } from 'vite-plus/test';
import { readFileSync } from 'node:fs';
import { apiGetSessionRoomsByRoomIds } from './apiGetSessionRooms';
import { fetchData } from './fetchData';

vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: { sessionRooms: 'https://example.test/rooms' }
}));
vi.mock('./fetchData', () => ({
	fetchData: vi.fn(async () => ({ sessions: [] })),
	FETCH_METHODS: { GET: 'GET' },
	FETCH_ERRORS: { EMPTY: 'EMPTY', CATCH_ALL: 'CATCH_ALL' }
}));

const readSource = (relativePath: string): string =>
	readFileSync(new URL(relativePath, import.meta.url), 'utf8');

describe('Matrix-only UserService API contract', () => {
	it('queries sessions by Matrix room IDs', async () => {
		const ids = ['!one:example.test', '!two+three:example.test'];
		await apiGetSessionRoomsByRoomIds(ids);

		expect(fetchData).toHaveBeenCalledOnce();
		const [{ url, method }] = vi.mocked(fetchData).mock.calls[0];
		expect(method).toBe('GET');
		expect([...new URL(url).searchParams]).toEqual([
			['roomIds[]', ids.join(',')]
		]);
		expect(readSource('./apiGetSessionRooms.ts')).not.toMatch(
			/rcGroupIds|ByGroupIds/
		);
	});

	it('bans a Matrix user without Rocket.Chat identifiers', () => {
		const endpointSource = readSource('../resources/scripts/endpoints.ts');
		const apiSource = readSource('./apiPostBanUser.ts');

		expect(endpointSource).toContain('banUser: (matrixUserId, chatId)');
		expect(apiSource).toContain('matrixUserId');
		expect(`${endpointSource}\n${apiSource}`).not.toMatch(
			/rcUserId|rcToken/
		);
	});
});
