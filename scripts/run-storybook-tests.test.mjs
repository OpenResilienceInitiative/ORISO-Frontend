import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
	DEFAULT_STORYBOOK_SHARDS,
	createSuiteFailureTracker,
	formatRetrySummary,
	retryReason,
	MAX_BROWSER_DISCONNECT_RETRIES,
	looksLikeBrowserDisconnect,
	looksLikeImportCrash,
	resolveShardCount,
	resolveShardIndexes,
	runStorybookTests,
	shouldRetryStorybookRun,
	storybookShardArgs,
	storybookVitestArgs
} from './run-storybook-tests.mjs';

const disconnect = '[vitest] Browser connection was closed while running tests';
const abortedGreenSummary = [
	' Test Files  132 passed (171)',
	'      Tests  808 passed (808)',
	'     Errors  1 error'
].join('\n');

const pr1297ImportCrash = [
	'Module "url" has been externalized for browser compatibility. Cannot access "url.pathToFileURL" in client code.',
	' ✓  storybook (chromium)  src/components/listSearchField/ListSearchField.stories.tsx (2 tests) 78ms',
	' ✓  storybook (chromium)  src/components/modal/Modal.stories.tsx (2 tests) 94ms',
	'',
	' FAIL   storybook (chromium)  src/components/card/Card.stories.tsx [ src/components/card/Card.stories.tsx ]',
	'Error: Failed to import test file /home/runner/work/ORISO-Frontend/ORISO-Frontend/.storybook/vitest.setup.ts',
	'Caused by: TypeError: Failed to fetch dynamically imported module: http://localhost:63315/home/runner/work/ORISO-Frontend/ORISO-Frontend/.storybook/vitest.setup.ts?import',
	'',
	' Test Files  1 failed | 158 passed (174)',
	'      Tests  894 passed (894)',
	'     Errors  1 error',
	disconnect
].join('\n');

const pr1946BrowserDisconnect = [
	' FAIL   storybook (chromium)  src/components/askerInfo/AskerInfo.stories.ts [ src/components/askerInfo/AskerInfo.stories.ts ]',
	'Error: Failed to run the test /home/runner/work/ORISO-Frontend/ORISO-Frontend/src/components/askerInfo/AskerInfo.stories.ts.',
	'Caused by: BrowserConnectionError: [vitest] Browser connection was closed while running tests. Was the page closed unexpectedly?',
	'Test Files  1 failed | 67 passed (75)',
	'Tests  1 failed | 555 passed (556)',
	'Errors  1 error'
].join('\n');

test('retries when the browser disconnect is the only reported failure', () => {
	assert.equal(shouldRetryStorybookRun(1, disconnect), true);
});

test('retries an aborted-green summary even if the disconnect line was not captured', () => {
	// The disconnect is the last thing Vitest prints. Resolving on `close`
	// before stderr `end` can drop that line; the incomplete file count is
	// printed earlier and is enough to retry.
	assert.equal(looksLikeBrowserDisconnect(abortedGreenSummary), true);
	assert.equal(shouldRetryStorybookRun(1, abortedGreenSummary), true);
});

test('retries an ANSI-wrapped disconnect line', () => {
	assert.equal(
		shouldRetryStorybookRun(
			1,
			`\u001b[31m\u001b[1mError\u001b[22m: ${disconnect}. Was the page closed unexpectedly?\u001b[39m`
		),
		true
	);
});

test('retries when Chrome dies mid-import and Vitest marks that file FAIL', () => {
	// PR #1297: Card.stories.tsx was the victim, not the cause. Every play()
	// that ran passed; the FAIL is "Failed to fetch vitest.setup.ts" after
	// the orchestrator tab closed. That must retry, not fail the job.
	assert.equal(looksLikeImportCrash(pr1297ImportCrash), true);
	assert.equal(looksLikeBrowserDisconnect(pr1297ImportCrash), true);
	assert.equal(shouldRetryStorybookRun(1, pr1297ImportCrash), true);
	assert.equal(
		shouldRetryStorybookRun(1, pr1297ImportCrash, {
			failureDetected: false
		}),
		true
	);
});

test('retries when a browser disconnect is reported as a failed story file', () => {
	// PR #1946: every completed assertion passed, but Vitest attributed the
	// closed browser connection to whichever story file was being collected.
	// That synthetic failed test must not turn the disconnect into product code.
	assert.equal(looksLikeBrowserDisconnect(pr1946BrowserDisconnect), true);
	assert.equal(shouldRetryStorybookRun(1, pr1946BrowserDisconnect), true);
});

test('does not retry and mask a failed assertion reported before the disconnect', () => {
	assert.equal(
		shouldRetryStorybookRun(
			1,
			`AssertionError: expected false to be true\nTests 1 failed\n${disconnect}`
		),
		false
	);
});

test('does not retry ordinary test failures or successful runs', () => {
	for (const output of [
		`FAIL  story.test.ts\n${disconnect}`,
		`Test Files 2 failed\n${disconnect}`,
		`Tests 1 failed\n${disconnect}`
	]) {
		assert.equal(shouldRetryStorybookRun(1, output), false);
	}
	assert.equal(shouldRetryStorybookRun(0, disconnect), false);
	assert.equal(
		looksLikeBrowserDisconnect(
			' Test Files  171 passed (171)\n      Tests  900 passed (900)'
		),
		false
	);
});

test('still retries a disconnect when captured output was truncated', () => {
	assert.equal(
		shouldRetryStorybookRun(1, disconnect, {
			failureDetected: false,
			outputTruncated: true
		}),
		true
	);
});

test('does not retry when a live assertion failure was latched', () => {
	// The Storybook run emits thousands of "Module … has been externalized"
	// lines, so MAX_CAPTURED_OUTPUT is crossed on every CI run and truncation
	// alone must not gate the retry (the test above). `failureDetected` is a
	// different signal: it is latched in `forwardOutput` as the run streams, so
	// it reports a failure that truncation has since scrolled out of the buffer
	// — and it must still stop the retry from masking it.
	assert.equal(
		shouldRetryStorybookRun(1, disconnect, {
			failureDetected: true,
			outputTruncated: true
		}),
		false
	);
});

test('a real failure in a truncated log still blocks the retry', () => {
	assert.equal(
		shouldRetryStorybookRun(1, `Tests 3 failed\n${disconnect}`, {
			failureDetected: false,
			outputTruncated: true
		}),
		false
	);
});

test('retries the interleaved, ANSI-coloured abort from CI run 33968368364', () => {
	// Two streams share one buffer, so stderr stack frames land between the
	// stdout summary lines and the coloured disconnect phrase gets split. Only
	// the aborted-green shape survives that, which is why the retry decision
	// goes through looksLikeBrowserDisconnect rather than a raw substring test.
	const interleaved = [
		'[31mError[39m: [vitest] Browser connection [2mwas',
		' ❯ WebSocket.emit node:events:531:35',
		'closed while running tests[22m. Was the page closed unexpectedly?',
		' ❯ WebSocket.emitClose node_modules/ws/lib/websocket.js:279:10',
		' Test Files  88 passed (176)',
		' ❯ Socket.socketOnClose node_modules/ws/lib/websocket.js:1360:15',
		'      Tests  543 passed (543)',
		'     Errors  1 error'
	].join('\n');

	assert.equal(interleaved.includes(disconnect), false);
	assert.equal(shouldRetryStorybookRun(1, interleaved), true);
});

test('caps Storybook workers and allows several disconnect retries', () => {
	assert.equal(MAX_BROWSER_DISCONNECT_RETRIES, 4);
	assert.deepEqual(
		storybookVitestArgs.filter((arg) => arg.startsWith('--maxWorkers')),
		['--maxWorkers=2']
	);
});

test('uses the supported worker cap without the removed minWorkers option', () => {
	assert.deepEqual(
		storybookVitestArgs.filter((arg) => arg.startsWith('--maxWorkers')),
		['--maxWorkers=2']
	);
	assert.equal(
		storybookVitestArgs.some((arg) => arg.startsWith('--minWorkers')),
		false
	);
});

test('splits the suite into sequential shards so one browser session never drives the whole queue', () => {
	// Every full-suite attempt in ORISO-Frontend#1316 run 34016457101 died at
	// ~95-107 of 175 files; a shard keeps each orchestrator tab well below that.
	// Since #1864 four shards of ~76 files each lost Chrome ~0.35 times per
	// shard attempt again (#1988): eight shards.
	assert.equal(DEFAULT_STORYBOOK_SHARDS, 8);
	assert.deepEqual(storybookShardArgs(2, 4), [
		...storybookVitestArgs,
		'--shard=2/4'
	]);
});

test('the CI Storybook step makes Vitest collect Chromium garbage after every file', async () => {
	// Vitest only asks Chrome for a GC when /tmp has less free space than the
	// threshold (default 4 GB, never reached on a GitHub runner). A threshold
	// above any runner disk makes it run after every test file (#1988).
	const workflow = await readFile(
		fileURLToPath(
			new URL('../.github/workflows/ci-pull-request.yml', import.meta.url)
		),
		'utf8'
	);
	const step = workflow.match(
		/- name: Run Storybook component tests\n([\s\S]*?)(?=\n\s*- name:)/
	);
	assert.ok(step, 'Storybook step not found in ci-pull-request.yml');
	// Only a key of the step's own env mapping counts, not a mention in a
	// comment or in the run command.
	const env = step[1].match(/^(\s+)env:\n((?:\1\s+.*\n?)*)/m);
	assert.ok(env, 'Storybook step has no env mapping');
	const keys = env[2]
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#'));
	assert.ok(
		keys.some((line) =>
			/^VITEST_CHROMIUM_GC_DISK_THRESHOLD_GB:\s*["']?1000["']?$/.test(
				line
			)
		),
		'VITEST_CHROMIUM_GC_DISK_THRESHOLD_GB=1000 is not set in the step env'
	);
});

test('runs unsharded when a single shard is requested', () => {
	assert.deepEqual(storybookShardArgs(1, 1), storybookVitestArgs);
});

test('reads the shard count from STORYBOOK_TEST_SHARDS and falls back to the default', () => {
	assert.equal(resolveShardCount({ STORYBOOK_TEST_SHARDS: '6' }), 6);
	assert.equal(
		resolveShardCount({ STORYBOOK_TEST_SHARDS: '0' }),
		DEFAULT_STORYBOOK_SHARDS
	);
	assert.equal(
		resolveShardCount({ STORYBOOK_TEST_SHARDS: 'abc' }),
		DEFAULT_STORYBOOK_SHARDS
	);
	// parseInt would accept these prefixes as 6 and 1
	assert.equal(
		resolveShardCount({ STORYBOOK_TEST_SHARDS: '6workers' }),
		DEFAULT_STORYBOOK_SHARDS
	);
	assert.equal(
		resolveShardCount({ STORYBOOK_TEST_SHARDS: '1.5' }),
		DEFAULT_STORYBOOK_SHARDS
	);
	assert.equal(resolveShardCount({}), DEFAULT_STORYBOOK_SHARDS);
});

test('STORYBOOK_TEST_PART runs every n-th shard so the parallel CI parts cover each shard once (#3012)', () => {
	assert.deepEqual(resolveShardIndexes(8, {}), [1, 2, 3, 4, 5, 6, 7, 8]);
	assert.deepEqual(
		resolveShardIndexes(8, { STORYBOOK_TEST_PART: ' ' }),
		[1, 2, 3, 4, 5, 6, 7, 8]
	);
	const parts = [1, 2, 3, 4].map((part) =>
		resolveShardIndexes(8, { STORYBOOK_TEST_PART: `${part}/4` })
	);
	assert.deepEqual(parts, [
		[1, 5],
		[2, 6],
		[3, 7],
		[4, 8]
	]);
	assert.deepEqual(
		parts.flat().sort((a, b) => a - b),
		[1, 2, 3, 4, 5, 6, 7, 8]
	);
	for (const bad of ['0/4', '5/4', '1/0', '1-4', '2', 'x/4']) {
		assert.throws(
			() => resolveShardIndexes(8, { STORYBOOK_TEST_PART: bad }),
			/STORYBOOK_TEST_PART must look like "1\/4"/,
			bad
		);
	}
});

// Execute the real wrapper against a tiny isolated child executable. This
// verifies orchestration only; it does not replace the actual Storybook catalog.
const runControlledShards = async (
	t,
	plans,
	cancelParent = false,
	extraEnv = {}
) => {
	const directory = await mkdtemp(path.join(tmpdir(), 'oriso-shards-'));
	const eventsPath = path.join(directory, 'events.jsonl');
	const childPath = path.join(directory, 'node_modules/vitest/vitest.mjs');
	await mkdir(path.dirname(childPath), { recursive: true });
	await writeFile(
		childPath,
		`
import { appendFileSync } from 'node:fs';
const plans = JSON.parse(process.env.ORISO_SHARD_PLANS);
const argv = process.argv.slice(2);
const shard = Number(argv.find(a => a.startsWith('--shard='))?.split('=')[1].split('/')[0] || 1);
const log = event => appendFileSync(process.env.ORISO_SHARD_EVENTS, JSON.stringify({ event, shard, pid: process.pid, argv, nodeOptions: process.env.NODE_OPTIONS, sentinel: process.env.ORISO_SHARD_SENTINEL }) + '\\n');
const plan = plans[shard - 1];
// Listen before announcing 'start': the test signals as soon as it sees it, and
// a SIGTERM before the listener exists kills the child with no 'end' event.
if (plan.waitForParent)
  process.once('SIGTERM', () => { log('signal:SIGTERM'); log('end'); process.exit(143); });
log('start');
if (plan.waitForParent) {
  setTimeout(() => { log('end'); process.exit(0); }, 1000);
} else {
  setTimeout(() => process.stdout.write(plan.output || '', () => {
    log('end');
    if (plan.signal) process.kill(process.pid, plan.signal);
    else process.exit(plan.code || 0);
  }), plan.delayMs || 0);
}
`
	);
	const events = async () => {
		try {
			return (await readFile(eventsPath, 'utf8'))
				.trim()
				.split('\n')
				.filter(Boolean)
				.map((line) => JSON.parse(line));
		} catch (error) {
			if (error.code === 'ENOENT') return [];
			throw error;
		}
	};
	t.after(async () => {
		await rm(directory, { recursive: true, force: true });
	});
	const child = spawn(
		process.execPath,
		[fileURLToPath(new URL('./run-storybook-tests.mjs', import.meta.url))],
		{
			cwd: directory,
			env: {
				...process.env,
				STORYBOOK_TEST_SHARDS: '4',
				ORISO_SHARD_PLANS: JSON.stringify(plans),
				ORISO_SHARD_EVENTS: eventsPath,
				ORISO_SHARD_SENTINEL: 'retained-value',
				// Keep simulated shard results out of a real CI step summary.
				GITHUB_STEP_SUMMARY: '',
				...extraEnv
			},
			stdio: ['ignore', 'pipe', 'pipe']
		}
	);
	let output = '';
	child.stdout.on('data', (chunk) => {
		output += chunk;
	});
	child.stderr.on('data', (chunk) => {
		output += chunk;
	});
	const terminal = new Promise((resolve, reject) => {
		child.once('error', reject);
		child.once('close', (code, signal) => resolve({ code, signal }));
	});
	if (cancelParent) {
		const deadline = Date.now() + 3000;
		while (!(await events()).some((event) => event.event === 'start')) {
			assert.ok(Date.now() < deadline, 'controlled child did not start');
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		child.kill('SIGTERM');
	}
	const result = await terminal;
	// The controlled cancelled child has a one-second natural bound even on
	// the unfixed wrapper, so a red assertion cannot leave an orphan process.
	if (cancelParent) {
		const deadline = Date.now() + 3000;
		while (!(await events()).some((event) => event.event === 'end')) {
			assert.ok(
				Date.now() < deadline,
				'controlled child did not terminate'
			);
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
	}
	const observed = { ...result, output, events: await events() };
	// Retain actual short-lived child PIDs/events even when a red assertion follows.
	console.log(
		'[shard-orchestration-control]',
		JSON.stringify({ name: t.name, wrapperPid: child.pid, ...observed })
	);
	return observed;
};

test(
	'collects all four sequential shards and returns the first ordinary failure code',
	{ timeout: 20_000 },
	async (t) => {
		const result = await runControlledShards(t, [
			{
				code: 7,
				delayMs: 100,
				output: 'FAIL first.story.ts\nTests 1 failed\n'
			},
			{ code: 0, delayMs: 100, output: 'second shard output\n' },
			{ code: 9, output: 'FAIL third.story.ts\nTests 2 failed\n' },
			{ code: 0, output: 'fourth shard output\n' }
		]);
		assert.equal(result.code, 7);
		assert.deepEqual(
			result.events.map((event) => [event.event, event.shard]),
			[
				['start', 1],
				['end', 1],
				['start', 2],
				['end', 2],
				['start', 3],
				['end', 3],
				['start', 4],
				['end', 4]
			]
		);
		for (const event of result.events) {
			assert.ok(event.argv.includes('--maxWorkers=2'));
			assert.equal(event.nodeOptions, '--max-old-space-size=6144');
			assert.equal(event.sentinel, 'retained-value');
		}
		assert.match(result.output, /second shard output/);
		assert.match(result.output, /fourth shard output/);
		assert.match(
			result.output,
			/Storybook infrastructure retries in 4 shard\(s\): 0 browser disconnect\(s\), 0 import crash\(es\)/
		);
	}
);

test(
	'with STORYBOOK_TEST_PART the wrapper runs only that part of the shards (#3012)',
	{ timeout: 20_000 },
	async (t) => {
		const result = await runControlledShards(
			t,
			[
				{ code: 0, output: 'first shard output\n' },
				{ code: 0, output: 'second shard output\n' },
				// Shard 3 belongs to part 1/2: running it here would fail this part.
				{ code: 9, output: 'FAIL third.story.ts\nTests 1 failed\n' },
				{ code: 0, output: 'fourth shard output\n' }
			],
			false,
			{ STORYBOOK_TEST_PART: '2/2' }
		);
		assert.equal(result.code, 0);
		assert.deepEqual(
			result.events.map((event) => [event.event, event.shard]),
			[
				['start', 2],
				['end', 2],
				['start', 4],
				['end', 4]
			]
		);
		for (const event of result.events) {
			assert.ok(event.argv.includes(`--shard=${event.shard}/4`));
		}
		assert.match(
			result.output,
			/Storybook infrastructure retries in 2 shard\(s\)/
		);
	}
);

test(
	'does not retry a failed assertion mixed with disconnect output and still collects later shards',
	{ timeout: 20_000 },
	async (t) => {
		const result = await runControlledShards(t, [
			{ code: 1, output: `FAIL first.story.ts\n${disconnect}\n` },
			{ code: 0 },
			{ code: 0 },
			{ code: 0 }
		]);
		assert.equal(result.code, 1);
		assert.deepEqual(
			result.events
				.filter((event) => event.event === 'start')
				.map((event) => event.shard),
			[1, 2, 3, 4]
		);
		assert.doesNotMatch(result.output, /retrying/);
	}
);

test(
	'a signalled child aborts without disconnect retries or later shards',
	{ timeout: 20_000 },
	async (t) => {
		const result = await runControlledShards(t, [
			{ signal: 'SIGTERM', output: `${disconnect}\n` },
			{ code: 0 },
			{ code: 0 },
			{ code: 0 }
		]);
		assert.equal(result.code, 143);
		assert.deepEqual(
			result.events
				.filter((event) => event.event === 'start')
				.map((event) => event.shard),
			[1]
		);
		assert.doesNotMatch(result.output, /retrying/);
	}
);

test(
	'a fatal startup failure preserves its code and does not launch later shards',
	{ timeout: 20_000 },
	async (t) => {
		const result = await runControlledShards(t, [
			{ code: 2, output: 'Startup Error: configuration failed\n' },
			{ code: 0 },
			{ code: 0 },
			{ code: 0 }
		]);
		assert.equal(result.code, 2);
		assert.deepEqual(
			result.events
				.filter((event) => event.event === 'start')
				.map((event) => event.shard),
			[1]
		);
		assert.match(
			result.output,
			/Storybook infrastructure retries in 1 shard\(s\): 0 browser disconnect\(s\), 0 import crash\(es\)/
		);
	}
);

test(
	'parent SIGTERM reaches its active child and prevents later shards',
	{ timeout: 20_000 },
	async (t) => {
		const result = await runControlledShards(
			t,
			[{ waitForParent: true }, { code: 0 }, { code: 0 }, { code: 0 }],
			true
		);
		assert.equal(result.code, 143);
		assert.deepEqual(
			result.events
				.filter((event) => event.event === 'start')
				.map((event) => event.shard),
			[1]
		);
		assert.equal(
			result.events.filter((event) => event.event === 'signal:SIGTERM')
				.length,
			1
		);
	}
);
test('does not retry a genuine suite error mixed with a separate import crash', () => {
	const realFailure =
		' FAIL src/Real.stories.tsx\nTypeError: broken story setup';
	const importFailure =
		' FAIL src/Import.stories.tsx\nFailed to import test file';
	for (const blocks of [
		[realFailure, importFailure],
		[importFailure, realFailure]
	]) {
		assert.equal(
			shouldRetryStorybookRun(
				1,
				[...blocks, ' Test Files 2 failed', disconnect].join('\n')
			),
			false
		);
	}
});

test('does not let a lone import signature explain a missing failed suite', () => {
	assert.equal(
		shouldRetryStorybookRun(
			1,
			[
				' FAIL src/Import.stories.tsx',
				'Failed to import test file',
				' Test Files 2 failed',
				disconnect
			].join('\n')
		),
		false
	);
});

test('retains an early non-assertion suite failure after the captured tail is truncated', () => {
	const tracker = createSuiteFailureTracker();
	const chunks = [
		' FAIL src/Real.stories.tsx\nTypeError: broken story setup\n',
		'x'.repeat(500_001) + '\n',
		' FAIL src/Import.stories.tsx\nFailed to import test file\n',
		disconnect
	];
	for (const chunk of chunks) tracker.append(chunk);
	const tail = chunks.join('').slice(-500_000);
	assert.equal(tail.includes('broken story setup'), false);
	assert.equal(
		shouldRetryStorybookRun(1, tail, {
			failureDetected: tracker.finish(),
			outputTruncated: true
		}),
		false
	);
});

test('preserves import-only retries across chunk boundaries and interleaved streams', () => {
	const tracker = createSuiteFailureTracker();
	tracker.append(' \u001b[31mFA', 'stderr');
	tracker.append('Test Files 1 failed\n', 'stdout');
	tracker.append(
		'IL src/Import.stories.tsx\u001b[39m\nFailed to im',
		'stderr'
	);
	tracker.append('808 tests passed\n', 'stdout');
	tracker.append('port test file', 'stderr');
	assert.equal(tracker.finish(), false);
	assert.equal(
		shouldRetryStorybookRun(1, pr1297ImportCrash, {
			failureDetected: tracker.finish()
		}),
		true
	);
});

test('retries when every independently reported failed suite is an import crash', () => {
	const output = [
		' FAIL first.stories.tsx',
		'Failed to import test file',
		' FAIL second.stories.tsx',
		'Failed to fetch dynamically imported module',
		'Test Files 2 failed',
		disconnect
	].join('\n');
	assert.equal(shouldRetryStorybookRun(1, output), true);
});

test('the live child-output capture cannot erase a genuine failed suite before an import crash', async () => {
	const script = `process.stdout.write([
  ' FAIL src/Real.stories.tsx', 'TypeError: early genuine suite failure',
  'x'.repeat(500_001),
  ' FAIL src/Import.stories.tsx', 'Failed to import test file',
  ${JSON.stringify(disconnect)}
 ].join('\\n')); process.exitCode = 1;`;
	const discardedOutput = { write: () => true };
	const result = await runStorybookTests(['-e', script], {
		stdout: discardedOutput,
		stderr: discardedOutput
	});
	assert.equal(result.code, 1);
	assert.equal(result.outputTruncated, true);
	assert.equal(result.failureDetected, true);
	assert.equal(
		result.capturedOutput.includes('early genuine suite failure'),
		false
	);
	assert.equal(
		shouldRetryStorybookRun(result.code, result.capturedOutput, result),
		false
	);
});

test('the retry summary counts restarts by cause and names the shards', () => {
	const none = { disconnects: 0, importCrashes: 0 };
	assert.equal(
		formatRetrySummary([
			{ index: 1, retries: none },
			{ index: 2, retries: none }
		]),
		'Storybook infrastructure retries in 2 shard(s): 0 browser disconnect(s), 0 import crash(es)'
	);
	assert.equal(
		formatRetrySummary([
			{ index: 1, retries: none },
			{ index: 2, retries: { disconnects: 2, importCrashes: 0 } },
			{ index: 3, retries: { disconnects: 0, importCrashes: 1 } }
		]),
		'Storybook infrastructure retries in 3 shard(s): 2 browser disconnect(s), 1 import crash(es) (shard 2: 2, shard 3: 1)'
	);
});

test('a retry is attributed to its cause', () => {
	assert.equal(retryReason(`${disconnect}\n`), 'disconnects');
	assert.equal(
		retryReason('Error: Failed to fetch dynamically imported module\n'),
		'importCrashes'
	);
});
