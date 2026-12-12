// @vitest-environment node

/**
 * WCAG 1.4.4 (Resize text): people must be able to pinch-zoom the app.
 * The viewport used to block zoom because iOS zooms into any text field
 * whose font is smaller than 16 px when it gets focus. The fields on touch
 * screens now use at least 16 px instead (Frank, 11 Dec 2026), so zoom can
 * stay on without the page jumping while someone types.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const read = (path: string) =>
	readFileSync(resolve(process.cwd(), path), 'utf8');

describe('pinch zoom and touch text fields', () => {
	const viewport =
		/<meta\s+name="viewport"\s+content="([^"]*)"/.exec(
			read('src/pages/app.html')
		)?.[1] ?? '';

	it('lets people zoom the app', () => {
		expect(viewport).toContain('width=device-width');
		expect(viewport).not.toMatch(/user-scalable\s*=\s*(no|0)/);
		expect(viewport).not.toMatch(/maximum-scale/);
	});

	it('gives every text field at least 16 px on touch screens', () => {
		const partial = read('src/resources/styles/_touchFieldZoom.scss');
		expect(partial).toMatch(/@media \(pointer: coarse\)/);
		// 16 CSS px that neither the px→rem build step nor a personal text size
		// under 100 % can shrink (review, 11 Dec).
		expect(partial).toMatch(
			/font-size: max\(1em, calc\(1in \/ 6\)\) !important;/
		);
		for (const field of [
			'input',
			'select',
			'textarea',
			'contenteditable'
		]) {
			expect(partial).toContain(field);
		}
		expect(read('src/resources/styles/styles.scss')).toMatch(
			/@import 'touchFieldZoom';/
		);
	});

	it('floors the composer at 16 px on touch screens without dropping its token', () => {
		// A host may set the composer token larger; the floor must not undo
		// that, and `1em` there would be the parent's size (review, 11 Dec).
		expect(read('src/resources/styles/_touchFieldZoom.scss')).toMatch(
			/\.tiptap-composer__content \.ProseMirror\[contenteditable='true'\] \{\s*font-size: max\(\s*var\(--composer-font-size, 1em\),\s*calc\(1in \/ 6\)\s*\) !important;/
		);
	});
});
