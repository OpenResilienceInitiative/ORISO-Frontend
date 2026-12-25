// @vitest-environment node
/**
 * FE#2926 (Frank, 21 Dec 2026): the calendar drew its glyphs from
 * `@mui/icons-material` (about 80 imports) next to a handful from the ORISO
 * catalogue. Its files now take the catalogue's line icons
 * (`src/resources/img/icons/`, currentColor) through `calendarIcons.tsx`.
 * A Material icon stays only where the catalogue has no equivalent; each
 * one is listed here with the reason, and the list only shrinks.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const dir = resolve(process.cwd(), 'src/components/calendar');

/** Material icons the catalogue has no line equivalent for (yet). */
const NO_CATALOGUE_EQUIVALENT: Record<string, string> = {
	ArrowBack: 'catalogue has chevrons only, no back arrow with a shaft',
	ArrowBackRounded: 'catalogue has chevrons only, no back arrow with a shaft',
	ArrowForward: 'arrow-forward.svg is a share arrow, not "go to"',
	BlockOutlined: 'deleted.svg is a grey filled disc, not a line glyph',
	BoltOutlined: 'no bolt in the catalogue',
	EventAvailableOutlined:
		'calendar-check.svg paints its tick in primary red, not currentColor',
	EventRepeatOutlined:
		'calendar-reschedule.svg is an orange illustration, not currentColor',
	FreeBreakfastOutlined: 'no cup in the catalogue',
	GridViewOutlined: 'no month-grid view glyph in the catalogue',
	InfoOutlined: 'i.svg is a filled disc, no outlined info',
	LabelOutlined: 'no label/tag glyph in the catalogue',
	List: 'list.svg is a legacy bold glyph, unlike the other view glyphs',
	PlayArrowOutlined: 'play-circle.svg is a filled disc, not a play arrow',
	RestartAltOutlined: 'reload.svg has a hard-coded red fill',
	Search: 'category-search.svg adds a category mark; no plain search',
	UndoOutlined: 'corner-up-left.svg is a grey filled legacy glyph',
	ViewColumn: 'no view-column glyph in the catalogue',
	ViewDay: 'no day-view glyph in the catalogue',
	ViewWeek: 'no week-view glyph in the catalogue',
	VolumeUpOutlined: 'no speaker glyph in the catalogue',
	WbSunnyOutlined: 'no sun glyph in the catalogue',
	WorkHistoryOutlined: 'no work-history glyph in the catalogue'
};

const sources = readdirSync(dir).filter(
	(name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)
);

const muiImports = sources.flatMap((name) =>
	[
		...readFileSync(resolve(dir, name), 'utf8').matchAll(
			/from '@mui\/icons-material\/(\w+)'/g
		)
	].map((m) => ({ file: name, icon: m[1] }))
);

describe('calendar icons come from the ORISO catalogue (FE#2926)', () => {
	it('imports a Material icon only where the catalogue has none', () => {
		const unexpected = muiImports
			.filter(({ icon }) => !(icon in NO_CATALOGUE_EQUIVALENT))
			.map(({ file, icon }) => `${file}: ${icon}`);
		expect(unexpected).toEqual([]);
	});

	it('keeps no stale entry in the list of exceptions', () => {
		const used = new Set(muiImports.map(({ icon }) => icon));
		expect(
			Object.keys(NO_CATALOGUE_EQUIVALENT).filter(
				(icon) => !used.has(icon)
			)
		).toEqual([]);
	});

	it('draws catalogue icons through one wrapper, in currentColor', () => {
		const wrapper = resolve(dir, 'calendarIcons.tsx');
		expect(existsSync(wrapper)).toBe(true);
		const source = readFileSync(wrapper, 'utf8');
		expect(source).toMatch(/fill="currentColor"/);
		expect(source).toMatch(
			/resources\/img\/icons\/keyboard_arrow_left\.svg/
		);
		expect(source).toMatch(
			/resources\/img\/icons\/keyboard_arrow_right\.svg/
		);
	});

	it('adds the left and right chevrons in the format of keyboard_arrow_down', () => {
		const icons = resolve(process.cwd(), 'src/resources/img/icons');
		for (const name of ['keyboard_arrow_left', 'keyboard_arrow_right']) {
			const svg = readFileSync(resolve(icons, `${name}.svg`), 'utf8');
			expect(svg).toMatch(/viewBox="0 0 24 24"/);
			expect(svg).toMatch(/fill="currentColor"/);
		}
	});
});
