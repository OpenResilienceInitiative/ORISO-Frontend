import { describe, expect, it } from 'vite-plus/test';
import {
	artworkPosition,
	liveChatArtwork,
	processArtwork,
	selfHelpArtwork,
	visibleArtworkRows
} from './registrationArtwork';

/** `step1-schreiben.webp` and `step1-writing-neutral.webp`. */
const WRITE = { naturalWidth: 1152, naturalHeight: 648 };

const positionY = (position: string | undefined) =>
	parseFloat((position ?? '50% 50%').split(' ')[1]);

describe('registration artwork with words in it (#2781)', () => {
	const artwork = processArtwork.writeGerman;
	const keep = artwork.keep!;
	const y = positionY(artworkPosition(artwork));

	/* The motif boxes measured on Dev on 2026-12-11 (build v2.0.20), where
	   the centred crop cut "Was? Wo?" off or showed no words at all. */
	it.each([
		['1600×791 (80 %)', 566, 232],
		['1280×633 (100 %, the reporter)', 453, 130],
		['1024×506 (125 %)', 362, 48],
		['853×422 (150 %)', 302, 48],
		['640×317 (200 %)', 226, 48]
	])('keeps the bubble words whole at %s', (_window, boxWidth, boxHeight) => {
		const rows = visibleArtworkRows({
			...WRITE,
			boxWidth,
			boxHeight,
			positionY: y
		});
		expect(rows.top).toBeLessThanOrEqual(keep.top + 1e-3);
		expect(rows.bottom).toBeGreaterThanOrEqual(keep.bottom - 1e-3);
	});

	it('the centred crop it replaces cut the words at 1280×633', () => {
		const rows = visibleArtworkRows({
			...WRITE,
			boxWidth: 453,
			boxHeight: 130,
			positionY: 50
		});
		expect(rows.top).toBeGreaterThan(keep.top);
	});

	it('shows exactly the words when the box holds nothing more', () => {
		// 18 % of the picture's height at a 400 px wide card: 40.5 px.
		const rows = visibleArtworkRows({
			...WRITE,
			boxWidth: 400,
			boxHeight: 40.5,
			positionY: y
		});
		expect(rows.top).toBeCloseTo(keep.top, 2);
		expect(rows.bottom).toBeCloseTo(keep.bottom, 2);
	});

	it('shows the full height where only the sides are cropped (phone)', () => {
		expect(
			visibleArtworkRows({
				...WRITE,
				boxWidth: 300,
				boxHeight: 372,
				positionY: y
			})
		).toEqual({ top: 0, bottom: 1 });
	});

	it('anchors both versions of the first card the same way', () => {
		expect(artworkPosition(processArtwork.writeNeutral)).toBe(
			artworkPosition(processArtwork.writeGerman)
		);
	});

	it('leaves motifs without words centred', () => {
		[
			processArtwork.counsellor,
			processArtwork.reply,
			...Object.values(liveChatArtwork),
			...Object.values(selfHelpArtwork)
		].forEach((entry) => expect(artworkPosition(entry)).toBeUndefined());
	});
});
