// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vite-plus/test';

/* ORISO-Frontend#1315, ADR-008 addendum 2026-09-05: standing supervision is
   always on. The UserService endpoint `POST /users/sessions/{id}/supervision/opt-out`
   still exists, but no screen may call it. The case-handover opt-out (US#313)
   is a different thing and is not affected by this guard. */
const SELF = fileURLToPath(import.meta.url);
const SRC = resolve(dirname(SELF), '..', '..');

const sourceFiles = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sourceFiles(path);
		return /\.(ts|tsx|js|jsx)$/.test(name) ? [path] : [];
	});

describe('supervision opt-out is not offered (#1315)', () => {
	it('no source file calls the supervision opt-out endpoint', () => {
		const offenders = sourceFiles(SRC)
			.filter((path) => resolve(path) !== SELF)
			.filter((path) =>
				/supervision[/_-]?opt[-_]?out|supervisionOpt(ed)?Out/i.test(
					readFileSync(path, 'utf8')
				)
			)
			.map((path) => relative(SRC, path));
		expect(offenders).toEqual([]);
	});
});
