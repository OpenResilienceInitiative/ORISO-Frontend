// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { downloadInvitationIcs } from './InvitationEntryStates';

/*
 * #3005 / #1050: the "Termin eintragen" file leaves ORISO, and the
 * invitation link is the way in, so neither the link nor its token may
 * reach the file.
 */

const download = vi.hoisted(() => vi.fn());

vi.mock('../../utils/downloadICSFile', () => ({
	downloadICSFile: download
}));

afterEach(() => download.mockClear());

const TOKEN = 'Zzsecrettoken42';
const slot = {
	start: new Date('2026-08-12T09:00:00.000Z'),
	end: new Date('2026-08-12T09:50:00.000Z')
};

const exportInvitation = (token = TOKEN) => {
	download.mockClear();
	downloadInvitationIcs({ slot, token });
	expect(download).toHaveBeenCalledTimes(1);
	const [filename, ics] = download.mock.calls[0] as [string, string];
	// Unfold RFC 5545 continuation lines before looking for content.
	return { filename, ics: ics.replace(/\r\n /g, '') };
};

describe('downloadInvitationIcs', () => {
	it('carries neither the invitation link nor its token', () => {
		const { filename, ics } = exportInvitation();

		expect(ics).not.toContain(TOKEN);
		expect(ics).not.toContain('/invite/');
		expect(filename).not.toContain(TOKEN);
		expect(ics).not.toMatch(/^(DESCRIPTION|LOCATION|URL)[:;]/m);
	});

	it('says only the neutral title and the exact time', () => {
		const { filename, ics } = exportInvitation();

		expect(ics).toMatch(/^SUMMARY:ORISO-Termin\r$/m);
		expect(ics).toMatch(/^DTSTART:20260812T090000Z\r$/m);
		expect(ics).toMatch(/^DTEND:20260812T095000Z\r$/m);
		expect(filename).toMatch(/^ORISO-Termin-2026-08-1[12]$/);
	});

	it('keeps one uid per invitation', () => {
		const uid = (token?: string) =>
			exportInvitation(token).ics.match(/^UID:(.+)\r$/m)?.[1];

		expect(uid()).toBe(uid());
		expect(uid()).not.toBe(uid('Zzothertoken7'));
	});
});
