import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { animationCatalogue } from './animationCatalogue';

const FOLDER = 'src/resources/animations';

const filesUnder = (folder: string): string[] =>
	readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
		const file = path.posix.join(folder, entry.name);
		return entry.isDirectory() ? filesUnder(file) : [file];
	});

const appSources = () =>
	filesUnder('src').filter(
		(file) =>
			/\.(tsx?|scss|css)$/.test(file) &&
			!/\.(test|stories)\.tsx?$/.test(file) &&
			!file.endsWith('animatedIllustration/animationCatalogue.ts')
	);

describe('animation catalogue (#935)', () => {
	it('lists every file in resources/animations, and nothing else', () => {
		// Added an animation? List it in animationCatalogue.ts and give it a
		// picture in AnimationOverview.stories.tsx.
		expect(animationCatalogue.map(({ file }) => file).sort()).toEqual(
			filesUnder(FOLDER)
				.map((file) => path.posix.relative(FOLDER, file))
				.sort()
		);
	});

	it('names the screens of every animation the app uses, and only of those', () => {
		const sources = appSources().map((file) => readFileSync(file, 'utf8'));
		for (const { file, usedOn } of animationCatalogue) {
			const isUsed = sources.some((source) =>
				source.includes(`resources/animations/${file}`)
			);
			expect({ file, listedAsUsed: usedOn.length > 0 }).toEqual({
				file,
				listedAsUsed: isUsed
			});
		}
	});

	it('points to source files that exist', () => {
		const missing = animationCatalogue
			.flatMap(({ usedOn }) => usedOn.map(({ source }) => source))
			.filter((source) => !existsSync(source));
		expect(missing).toEqual([]);
	});
});
