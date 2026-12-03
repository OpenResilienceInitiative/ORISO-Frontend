import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/**
 * Frank, 01.12.2026 (dark-mode review of the conversation list):
 *   *2 less room between the filter chips and "Jetzt" / the first card,
 *   *3 the "Jetzt" line is the pill's dark red in dark mode,
 *   *4 the composer frame and its grip light up only while resizing; typing
 *      puts the one focus ring on the inner field.
 * Source-level guards: these are stylesheet contracts jsdom cannot paint.
 */
const read = (path: string) =>
	readFileSync(resolve(process.cwd(), path), 'utf8');

const sessionsList = read(
	'src/components/sessionsList/sessionsList.styles.scss'
);
const futureZone = read(
	'src/components/sessionsList/timeline/futureZone.styles.scss'
);
const composer = read(
	'src/components/messageSubmitInterface/messageSubmitInterface.styles.scss'
);
const dragHandle = read(
	'src/components/messageSubmitInterface/inputField/dragHandle.styles.scss'
);

const block = (source: string, selector: string) => {
	const start = source.indexOf(selector);
	expect(start, `${selector} exists`).toBeGreaterThan(-1);
	const open = source.indexOf('{', start);
	let depth = 0;
	for (let i = open; i < source.length; i += 1) {
		if (source[i] === '{') depth += 1;
		if (source[i] === '}') depth -= 1;
		if (depth === 0) return source.slice(open, i + 1);
	}
	return '';
};

describe('conversation list chrome (Frank, 01.12.2026)', () => {
	it('*2: the session list keeps one grid step under the chips', () => {
		const rule = block(
			sessionsList,
			'.sessionsList__innerWrapper .sessionsListToolbar__chipsScroll'
		);
		expect(rule).toMatch(/margin-bottom:\s*\$grid-base;/);
		expect(rule).not.toMatch(/\$grid-base-(two|three)/);
	});

	it('*3: the "Jetzt" line uses the same role as the "Jetzt" pill', () => {
		const tagRole = block(futureZone, '\n.tlp__nowTag {').match(
			/background:\s*var\((--[\w-]+)/
		)?.[1];
		expect(tagRole).toBe('--m3-primary-fixed-dim');
		const line = block(futureZone, '\n.tlp__now {');
		expect(line).toContain(`var(${tagRole}`);
		expect(line).not.toContain('--oriso-outline-rest');
	});

	it('*4: a selected composer never lights the outer frame', () => {
		expect(composer).not.toMatch(
			/&--selected:not\(\.textarea__wrapper-send-message--flush\)\s*\{/
		);
	});

	it('*4: the inner field carries the focus ring except while resizing', () => {
		expect(composer).toMatch(
			/&__wrapper-send-message--selected:not\(\s*\.textarea__wrapper-send-message--resizing\s*\)\s*\.textarea__input\s*\{\s*border: 2px solid var\(--m3-primary/
		);
	});

	// Frank, 02.12.2026, replaces *4 for the grip: a selected (typed-in)
	// composer's pill takes the field ring's colour too.
	it('the grip takes the active colour while selected or held', () => {
		expect(dragHandle).toContain(
			'.textarea__wrapper-send-message--selected &__pill'
		);
		expect(dragHandle).toContain(
			'.textarea__wrapper-send-message--resizing &__pill'
		);
	});
});

describe('pinned "Jetzt" (Frank, 01.12.2026, A)', () => {
	const sessionsListSource = read(
		'src/components/sessionsList/SessionsList.tsx'
	);

	it('pins the timeline under the chips, slid up by the open future', () => {
		const rule = block(sessionsList, '\n.sessionsList__timeline {');
		const inScroller = block(rule, '.sessionsList__scrollContainer & {');
		expect(inScroller).toMatch(/position:\s*sticky;/);
		expect(inScroller).toMatch(/var\(--tlp-future-shown/);
		expect(inScroller).toMatch(/\$sessionShellSurface/);
	});

	it('drops the floating "↑ Jetzt" button from the list', () => {
		expect(sessionsListSource).not.toContain('timeline-now-pill');
		expect(sessionsListSource).not.toContain('tlp__pill');
	});
});

describe('appointment button on a card (Frank, 01.12.2026, C)', () => {
	const card = read(
		'src/components/sessionsListItem/sessionsListItem.styles.scss'
	);

	it("keeps the split button's own fill/ink pair, no fixed ink", () => {
		const row = block(card, '&__appointment {');
		expect(row).not.toMatch(/splitButton__segment/);
		expect(row).not.toMatch(/#[0-9a-f]{3,6}\b/i);
	});
});
