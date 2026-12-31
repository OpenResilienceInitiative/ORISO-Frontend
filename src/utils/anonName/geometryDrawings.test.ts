/**
 * #3174: a geometry name and its picture must agree, so "pentagon" draws five
 * corners. Counts the straight edges of a shape's outline; the corners between
 * them are rounded curves.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { geometryFilesOfFigure } from './setNames';

const outlineEdges = (file: string): number => {
	const svg = readFileSync(
		resolve(process.cwd(), 'public/static/anon-animals', file),
		'utf8'
	);
	const d = /\bd="([^"]+)"/.exec(svg)?.[1] ?? '';
	const outline = d.slice(0, d.indexOf('z'));
	const [start, ...commands] = outline.match(/[a-z][^a-z]*/g) ?? [];
	const numbers = (command: string) =>
		(command.slice(1).match(/-?(\d+(\.\d+)?|\.\d+)/g) ?? []).map(Number);
	const lengths: number[] = [];
	let x = 0;
	let y = 0;
	const line = (dx: number, dy: number) => {
		lengths.push(Math.hypot(dx, dy));
		x += dx;
		y += dy;
	};
	expect(start?.[0], `${file} starts with m`).toBe('m');
	for (const command of commands) {
		const values = numbers(command);
		const type = command[0];
		if (type === 'h') values.forEach((dx) => line(dx, 0));
		else if (type === 'v') values.forEach((dy) => line(0, dy));
		else if (type === 'l')
			for (let i = 0; i < values.length; i += 2)
				line(values[i], values[i + 1]);
		else if (type === 'c')
			for (let i = 0; i < values.length; i += 6) {
				x += values[i + 4];
				y += values[i + 5];
			}
		else throw new Error(`${file}: unsupported path command ${type}`);
	}
	// "z" is an edge of its own unless the path already came back to its start.
	lengths.push(Math.hypot(x, y));
	return lengths.filter((length) => length > 50).length;
};

describe('geometry drawings match their names', () => {
	it.each([
		['pentagon', 5],
		['polygon', 8]
	])('%s has %i edges in every drawing', (stem, edges) => {
		const files = geometryFilesOfFigure(stem);
		expect(files.length).toBeGreaterThan(0);
		for (const file of files) expect(outlineEdges(file), file).toBe(edges);
	});
});
