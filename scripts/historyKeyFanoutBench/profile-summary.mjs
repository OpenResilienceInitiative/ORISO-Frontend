// Summarises a Chromium CPU profile (.cpuprofile) from run.mjs by
// rust-crypto operation. The WASM build keeps Rust symbol names, and an async
// operation's future stays on the stack while it is polled, so a sample is
// credited to the first operation below that appears anywhere in its stack.
//
//   node scripts/historyKeyFanoutBench/profile-summary.mjs <file.cpuprofile> [top]
import { readFileSync } from 'node:fs';

const [file, topArg] = process.argv.slice(2);
const top = Number(topArg ?? 15);
const profile = JSON.parse(readFileSync(file, 'utf8'));

const OPERATIONS = [
	['Olm session check (get_missing_sessions)', /get_missing_sessions/],
	[
		'new Olm sessions (keys/claim response)',
		/receive_keys_claim_response|create_outbound_session/
	],
	[
		'device-list update (keys/query response: verify, store)',
		/receive_keys_query_response|update_user_devices|DeviceData::verify_device_keys|DeviceData as core::convert::TryFrom|update_sender_data_for_sessions_for_device/
	],
	[
		'to-device encryption',
		/encrypt_to_device|DeviceData::encrypt|Session::encrypt_helper|encrypt_event_raw/
	],
	['room key sharing (own message)', /share_room_key|GroupSessionManager/],
	['room event decryption', /decrypt_room_event/],
	['sync processing (receive_sync_changes)', /receive_sync_changes/],
	['outgoing requests', /outgoing_requests|mark_request_as_sent/],
	['device reads (get_user_devices / get_device)', /get_user_devices|get_device/],
	['identity reads (get_user_identity)', /get_user_identity/],
	['store writes (save_changes)', /save_changes|StoreTransaction::commit/],
	['key upload', /keys_for_upload/],
	['tracked users update', /update_tracked_users/]
];

const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
const parent = new Map();
profile.nodes.forEach((node) =>
	(node.children || []).forEach((child) => parent.set(child, node.id))
);

// Chromium labels WASM frames with the module URL (wasm://… or …/x.wasm).
const isWasm = (node) =>
	node.callFrame.url.startsWith('wasm://') ||
	node.callFrame.url.includes('.wasm');
const stackOf = (id) => {
	const stack = [];
	for (let current = id; current !== undefined; current = parent.get(current))
		stack.push(nodes.get(current));
	return stack;
};

const byOperation = new Map();
const byFunction = new Map();
let total = 0;
let wasmTotal = 0;
let idle = 0;
profile.samples.forEach((id, index) => {
	const ms = (profile.timeDeltas[index] || 0) / 1000;
	const node = nodes.get(id);
	const name = node.callFrame.functionName || '(anonymous)';
	if (name === '(idle)' || name === '(program)' || name === '(garbage collector)') {
		if (name === '(idle)') idle += ms;
		else total += ms;
		return;
	}
	total += ms;
	const stack = stackOf(id);
	const inWasm = stack.some(isWasm);
	if (!inWasm) return;
	wasmTotal += ms;
	const names = stack.map((frame) => frame.callFrame.functionName).join('\n');
	const operation =
		OPERATIONS.find(([, pattern]) => pattern.test(names))?.[0] ??
		'rust-crypto, other';
	byOperation.set(operation, (byOperation.get(operation) || 0) + ms);
	if (isWasm(node)) {
		const short = name
			.replace(/::h[0-9a-f]{16}$/, '')
			.replace(/<.*?>/g, '<…>')
			.slice(0, 120);
		byFunction.set(short, (byFunction.get(short) || 0) + ms);
	}
});

const durationMs = (profile.endTime - profile.startTime) / 1000;
const format = (ms) => `${(ms / 1000).toFixed(2)} s`;
console.log(`profile ${file}`);
console.log(
	`window ${format(durationMs)}, busy ${format(total)}, idle ${format(idle)}, ` +
		`rust-crypto (any WASM frame on stack) ${format(wasmTotal)}`
);
console.log('\nrust-crypto time by operation:');
[...byOperation.entries()]
	.sort((a, b) => b[1] - a[1])
	.forEach(([operation, ms]) =>
		console.log(`  ${format(ms).padStart(9)}  ${operation}`)
	);
console.log(`\ntop ${top} WASM functions by self time:`);
[...byFunction.entries()]
	.sort((a, b) => b[1] - a[1])
	.slice(0, top)
	.forEach(([name, ms]) => console.log(`  ${format(ms).padStart(9)}  ${name}`));
console.log(
	JSON.stringify({
		windowMs: Math.round(durationMs),
		busyMs: Math.round(total),
		wasmMs: Math.round(wasmTotal),
		byOperation: Object.fromEntries(
			[...byOperation.entries()].map(([key, ms]) => [key, Math.round(ms)])
		)
	})
);
