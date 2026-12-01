import { describe, expect, it } from 'vite-plus/test';
import {
	formatTeamArchiveDate,
	isTeamPanelWritable,
	isTeamRoomKnownEmpty,
	isTeamRoomListed,
	resolveTeamPanelNotice
} from './teamPanelState';

describe('resolveTeamPanelNotice', () => {
	it('leaves an archived room with history to its closing system message', () => {
		expect(
			resolveTeamPanelNotice({ status: 'ARCHIVED', hasMessages: true })
		).toBeNull();
		expect(
			resolveTeamPanelNotice({ status: 'ARCHIVED', hasMessages: false })
		).toBe('archived');
	});

	it('never shows an archived room as merely empty', () => {
		expect(
			resolveTeamPanelNotice({
				status: 'ARCHIVED',
				hasMessages: false,
				rejected: true
			})
		).not.toBe('empty');
	});

	it('says "closed" for a switched-off room', () => {
		expect(
			resolveTeamPanelNotice({ status: 'CLOSED', hasMessages: true })
		).toBe('closed');
	});

	it('invites the first message in an open, empty room', () => {
		expect(
			resolveTeamPanelNotice({ status: 'OPEN', hasMessages: false })
		).toBe('start');
	});

	it('falls back to "empty" for an empty room of a rejected case', () => {
		expect(
			resolveTeamPanelNotice({
				status: 'OPEN',
				hasMessages: false,
				rejected: true
			})
		).toBe('empty');
	});

	it('stays quiet for an open room with messages', () => {
		expect(
			resolveTeamPanelNotice({ status: 'OPEN', hasMessages: true })
		).toBeNull();
	});
});

describe('isTeamPanelWritable', () => {
	it('is writable only while OPEN and not rejected', () => {
		expect(isTeamPanelWritable('OPEN')).toBe(true);
		expect(isTeamPanelWritable('OPEN', true)).toBe(false);
		expect(isTeamPanelWritable('CLOSED')).toBe(false);
		expect(isTeamPanelWritable('ARCHIVED')).toBe(false);
		expect(isTeamPanelWritable(undefined)).toBe(false);
	});
});

describe('formatTeamArchiveDate', () => {
	it('formats the server timestamp as a German date', () => {
		expect(formatTeamArchiveDate('2026-11-24T07:49:25', 'de')).toBe(
			'24.11.2026'
		);
	});

	it('accepts the informal German tag', () => {
		expect(
			formatTeamArchiveDate('2026-11-24T07:49:25', 'de@informal')
		).toBe('24.11.2026');
	});

	it('returns an empty string without a usable date', () => {
		expect(formatTeamArchiveDate(null, 'de')).toBe('');
		expect(formatTeamArchiveDate('not a date', 'de')).toBe('');
	});
});

describe('isTeamRoomKnownEmpty', () => {
	it('is known empty only for a joined member holding the whole room', () => {
		expect(
			isTeamRoomKnownEmpty({
				membership: 'join',
				messageCount: 0,
				hasMoreOnServer: false
			})
		).toBe(true);
	});

	it('is unknown for a colleague who never joined — never hide real history', () => {
		expect(
			isTeamRoomKnownEmpty({
				membership: 'leave',
				messageCount: 0,
				hasMoreOnServer: false
			})
		).toBe(false);
		expect(
			isTeamRoomKnownEmpty({
				membership: null,
				messageCount: 0,
				hasMoreOnServer: false
			})
		).toBe(false);
	});

	it('is unknown when the read window is full — older messages may sit outside it', () => {
		expect(
			isTeamRoomKnownEmpty({
				membership: 'join',
				messageCount: 0,
				hasMoreOnServer: false,
				windowTruncated: true
			})
		).toBe(false);
	});

	it('is not empty with messages or older history on the server', () => {
		expect(
			isTeamRoomKnownEmpty({
				membership: 'join',
				messageCount: 2,
				hasMoreOnServer: false
			})
		).toBe(false);
		expect(
			isTeamRoomKnownEmpty({
				membership: 'join',
				messageCount: 0,
				hasMoreOnServer: true
			})
		).toBe(false);
	});
});

describe('isTeamRoomListed', () => {
	it('drops only an archived room known to be empty', () => {
		expect(isTeamRoomListed({ status: 'ARCHIVED', knownEmpty: true })).toBe(
			false
		);
		expect(
			isTeamRoomListed({ status: 'ARCHIVED', knownEmpty: false })
		).toBe(true);
		// An open enquiry's empty room is where the team starts.
		expect(isTeamRoomListed({ status: 'OPEN', knownEmpty: true })).toBe(
			true
		);
		expect(isTeamRoomListed({ status: 'CLOSED', knownEmpty: true })).toBe(
			true
		);
	});
});
