import { describe, expect, it } from 'vite-plus/test';
import {
	isFinishedLiveChat,
	isReadOnlyLiveChat,
	isRunningLiveChat
} from './finishedLiveChat';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';

const row = (session: Record<string, unknown>, extra = {}) =>
	({ session, ...extra }) as unknown as ListItemInterface;

describe('a finished live chat in the counsellor list', () => {
	it('is a live chat with status DONE', () => {
		expect(
			isFinishedLiveChat(
				row({ id: 1, status: 3, registrationType: 'ANONYMOUS' })
			)
		).toBe(true);
		// Some responses carry the status as a string.
		expect(
			isFinishedLiveChat(
				row({ id: 1, status: '3', registrationType: 'ANONYMOUS' })
			)
		).toBe(true);
	});

	it('keeps a running or waiting live chat', () => {
		for (const status of [0, 1, 2]) {
			expect(
				isFinishedLiveChat(
					row({ id: 1, status, registrationType: 'ANONYMOUS' })
				)
			).toBe(false);
		}
	});

	it("keeps a registered asker's finished case readable", () => {
		expect(
			isFinishedLiveChat(
				row({
					id: 2,
					status: 3,
					registrationType: 'REGISTERED',
					postcode: '50667'
				})
			)
		).toBe(false);
	});

	it('never drops a group chat or an empty row', () => {
		expect(
			isFinishedLiveChat(
				row(
					{ id: 3, status: 3, registrationType: 'ANONYMOUS' },
					{ chat: { id: 3 } }
				)
			)
		).toBe(false);
		expect(isFinishedLiveChat(undefined)).toBe(false);
		expect(isFinishedLiveChat({} as ListItemInterface)).toBe(false);
	});

	it('also reads an open session (header menu), not only a list row', () => {
		const open = (status: number, isGroup = false) =>
			({
				isGroup,
				item: { id: 4, status, registrationType: 'ANONYMOUS' }
			}) as any;
		expect(isFinishedLiveChat(open(3))).toBe(true);
		expect(isFinishedLiveChat(open(2))).toBe(false);
		expect(isFinishedLiveChat(open(3, true))).toBe(false);
	});
});

// Frank, 11 Dec 2026: an ended live chat (status 3, also after a restore) and
// an archived one (status 4) are read-only; nothing is sent into them.
describe('a read-only live chat (open session)', () => {
	const open = (status: number | string, item = {}, extra = {}) =>
		({
			isGroup: false,
			item: { id: 1, status, conversationType: 'LIVE_CHAT', ...item },
			...extra
		}) as never;

	it('is an ended or archived live chat', () => {
		for (const status of [3, '3', 4, '4']) {
			expect(isReadOnlyLiveChat(open(status))).toBe(true);
		}
	});

	it('is not a running or waiting live chat', () => {
		for (const status of [0, 1, 2]) {
			expect(isReadOnlyLiveChat(open(status))).toBe(false);
		}
	});

	it('is not an ordinary finished or archived case, nor a group', () => {
		expect(
			isReadOnlyLiveChat(
				open(3, { conversationType: 'AGENCY_COUNSELLING' })
			)
		).toBe(false);
		expect(
			isReadOnlyLiveChat(
				open(4, { conversationType: 'AGENCY_COUNSELLING' })
			)
		).toBe(false);
		expect(isReadOnlyLiveChat(open(3, {}, { isGroup: true }))).toBe(false);
		expect(isReadOnlyLiveChat(null)).toBe(false);
	});
});

// The "chat ended" notice can only still end a running live chat (Frank,
// 12 Dec 2026); a waiting, ended, archived or rejected one keeps its status.
describe('a running live chat (open session)', () => {
	const open = (status: number | string, item = {}, extra = {}) =>
		({
			isGroup: false,
			item: { id: 1, status, conversationType: 'LIVE_CHAT', ...item },
			...extra
		}) as never;

	it('is a live chat with status 2', () => {
		expect(isRunningLiveChat(open(2))).toBe(true);
		expect(isRunningLiveChat(open('2'))).toBe(true);
	});

	it('is not a waiting, ended, archived or rejected live chat', () => {
		for (const status of [0, 1, 3, 4, 5]) {
			expect(isRunningLiveChat(open(status))).toBe(false);
		}
	});

	it('is not an ordinary case, a group or a list row', () => {
		expect(
			isRunningLiveChat(
				open(2, { conversationType: 'AGENCY_COUNSELLING' })
			)
		).toBe(false);
		expect(isRunningLiveChat(open(2, {}, { isGroup: true }))).toBe(false);
		expect(
			isRunningLiveChat({
				session: { id: 1, status: 2, conversationType: 'LIVE_CHAT' }
			} as never)
		).toBe(false);
		expect(isRunningLiveChat(null)).toBe(false);
	});
});
