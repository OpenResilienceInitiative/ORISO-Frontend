import { describe, expect, it } from 'vite-plus/test';
import { isFinishedLiveChat, isLiveChatOverStatus } from './finishedLiveChat';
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

describe('a live chat status that says the chat is over', () => {
	it('is DONE or IN_ARCHIVE, as a number or a string', () => {
		expect(isLiveChatOverStatus(3)).toBe(true);
		expect(isLiveChatOverStatus(4)).toBe(true);
		expect(isLiveChatOverStatus('4')).toBe(true);
	});

	it('is not a running, new or missing status', () => {
		expect(isLiveChatOverStatus(2)).toBe(false);
		expect(isLiveChatOverStatus(1)).toBe(false);
		expect(isLiveChatOverStatus(undefined)).toBe(false);
		expect(isLiveChatOverStatus(null)).toBe(false);
	});
});
