import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/*
 * The rotating rules in the waiting room showed two rules on top of each
 * other: both faded at the same moment, so for 0.4s every 4s each was half
 * visible (Frank, 04.12.2026). The incoming rule now waits until the
 * outgoing one is gone — in the chat's stylesheet and in the stage room,
 * which writes the same rules inline.
 */
const read = (path: string) =>
	readFileSync(resolve(process.cwd(), path), 'utf8');

describe('waiting-room rules fade one after the other', () => {
	it('joinChat.styles.scss: the active rule fades in only after the old one faded out', () => {
		const scss = read('src/components/groupChat/joinChat.styles.scss');
		const rule = scss.match(
			/&__rule \{[^}]*transition: opacity ([\d.]+)s ease;/
		);
		const active = scss.match(
			/&--active \{[^}]*transition: opacity ([\d.]+)s ease ([\d.]+)s;/
		);
		expect(rule).not.toBeNull();
		expect(active).not.toBeNull();
		expect(Number(active![2])).toBeGreaterThanOrEqual(Number(rule![1]));
	});

	it('GroupRunningNow: the stage room does the same', () => {
		const tsx = read(
			'src/components/groupChat/entryRoom/GroupRunningNow.tsx'
		);
		expect(tsx).toContain("transition: 'opacity 0.2s ease'");
		expect(tsx).toContain("transition: 'opacity 0.2s ease 0.2s'");
	});
});
