import { expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
	assertNoPracticeWrites,
	recordedBodyText,
	type RecordedNetworkRequest
} from '../src/practice/assertNoPracticeWrites';
import { LIVE_CHAT_AVAILABILITY_ACK_STORAGE_KEY } from '../src/utils/liveChatAvailabilityStorage';
import { isPracticeId } from '../src/practice/practiceIds';
import {
	classifyRequest,
	redactUrl,
	type RequestPolicyConfig
} from '../src/practice/requestPolicy';

/**
 * Helpers of the T2 proof (`practice-network-guard.smoke.spec.ts`): what the
 * browser sent, what the browser stored, and the real controls a counsellor
 * uses to walk the practice flows. Not a spec: Playwright only runs
 * `*.spec.ts`, so this file can be imported by the spec and by a dry run.
 *
 * Texts come from the i18n catalogues (de, de@informal, en), so the proof
 * follows the copy and works in whichever of these the account uses.
 */

// ---------------------------------------------------------------- texts

const CATALOGUES = ['de', 'de@informal', 'en'].map((language) =>
	JSON.parse(
		readFileSync(
			join(
				__dirname,
				'..',
				'src',
				'resources',
				'i18n',
				language,
				'common.json'
			),
			'utf8'
		)
	)
);

const lookup = (key: string): string[] => {
	const found = CATALOGUES.map((catalogue) =>
		key
			.split('.')
			.reduce((node, part) => (node as any)?.[part], catalogue as unknown)
	).filter((value): value is string => typeof value === 'string');
	if (found.length === 0) {
		throw new Error(`No catalogue text for "${key}"`);
	}
	return Array.from(new Set(found));
};

const escapeRegExp = (text: string) =>
	text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The whole text, in any of the catalogues (accessible names, titles). */
export const exactText = (...keys: string[]): RegExp =>
	new RegExp(
		`^\\s*(?:${keys.flatMap(lookup).map(escapeRegExp).join('|')})\\s*$`
	);

/** The text anywhere inside a longer one (chat messages, list rows). */
export const partOfText = (key: string): RegExp =>
	new RegExp(lookup(key).map(escapeRegExp).join('|'));

/** Like `partOfText`, with every `{{placeholder}}` matching any name. */
export const partOfTemplate = (key: string): RegExp =>
	new RegExp(
		lookup(key)
			.map((text) =>
				text
					.split(/\{\{\s*\w+\s*\}\}/)
					.map(escapeRegExp)
					.join('.+?')
			)
			.join('|')
	);

// -------------------------------------------------------------- traffic

export interface RecordedRequest extends RecordedNetworkRequest {
	resourceType: string;
}

export interface TrafficMark {
	requests: number;
	frames: number;
}

export interface Traffic {
	requests: RecordedRequest[];
	/** Payloads of every frame the page sent on any WebSocket. */
	sentFrames: string[];
	mark: () => TrafficMark;
	between: (
		from: TrafficMark,
		to: TrafficMark
	) => { requests: RecordedRequest[]; sentFrames: string[] };
}

/** Everything the browser sends, in order; `between` cuts out one run. */
export const recordTraffic = (page: Page): Traffic => {
	const requests: RecordedRequest[] = [];
	const sentFrames: string[] = [];
	page.on('request', (request) => {
		requests.push({
			method: request.method(),
			url: request.url(),
			postData: request.postData(),
			resourceType: request.resourceType()
		});
	});
	page.on('websocket', (socket) => {
		socket.on('framesent', (frame) => {
			sentFrames.push(
				typeof frame.payload === 'string' ? frame.payload : '[binary]'
			);
		});
	});
	return {
		requests,
		sentFrames,
		mark: () => ({ requests: requests.length, frames: sentFrames.length }),
		between: (from, to) => ({
			requests: requests.slice(from.requests, to.requests),
			sentFrames: sentFrames.slice(from.frames, to.frames)
		})
	};
};

// Scripts, styles and fonts cannot carry data out; their file names may say "practice".
const ASSET_TYPES = ['script', 'stylesheet', 'font'];

/** Practice ids and the reserved practice Matrix server, in a path, query or body. */
const PRACTICE_TEXT = /practice\.invalid|practice-[a-z0-9]/i;

/** Where a request address names a practice id (a path or a query parameter name), if it does. */
const practiceInAddress = (href: string): string | null => {
	if (!/^https?:/i.test(href)) {
		return null;
	}
	const url = new URL(href);
	const isPractice = (part: string) =>
		isPracticeId(part) || PRACTICE_TEXT.test(part);
	if (url.pathname.split('/').map(decodeURIComponent).some(isPractice)) {
		return 'the path';
	}
	const parameter = Array.from(url.searchParams.entries()).find(([, value]) =>
		isPractice(value)
	);
	return parameter ? `the query parameter "${parameter[0]}"` : null;
};

/** A STOMP publish: the `SEND` command on its own line (the app only subscribes). */
const STOMP_SEND = /SEND(\\n|\n)/;

/**
 * What one practice run may have put on the network, judged from outside the
 * page. Throws on the first violated claim; messages name method, origin and
 * path, never a query or a body.
 *
 * 1. no write except the allowlisted progress PUT (and token refresh);
 * 2. no request, GET included, addresses a practice id or `practice.invalid`;
 * 3. nothing the counsellor typed (`typed`) was sent anywhere;
 * 4. the page sent no STOMP `SEND` frame and no frame naming a practice id.
 */
export const assertRunLeftNothing = (
	run: { requests: RecordedRequest[]; sentFrames: string[] },
	config: RequestPolicyConfig,
	typed: string[]
): void => {
	assertNoPracticeWrites(run.requests, config);

	const problems: string[] = [];
	run.requests.forEach((request) => {
		const allowed =
			classifyRequest(
				{
					method: request.method,
					url: request.url,
					bodyText: recordedBodyText(request, config)
				},
				config
			).verdict === 'allow';
		const label = `${request.method} ${redactUrl(request.url)}`;
		const where = ASSET_TYPES.includes(request.resourceType)
			? null
			: practiceInAddress(request.url);
		if (where) {
			problems.push(`${label}: ${where} names a practice id`);
		}
		const body = request.postData ?? '';
		if (!allowed && PRACTICE_TEXT.test(body)) {
			problems.push(`${label}: the body names a practice id`);
		}
		const everything = decodeURIComponent(request.url) + body;
		if (typed.some((text) => everything.includes(text))) {
			problems.push(`${label}: carries text typed during the practice`);
		}
	});
	run.sentFrames.forEach((frame, index) => {
		if (STOMP_SEND.test(frame) || PRACTICE_TEXT.test(frame)) {
			problems.push(
				`WebSocket frame #${index + 1}: a publish or a practice id`
			);
		}
		if (typed.some((text) => frame.includes(text))) {
			problems.push(`WebSocket frame #${index + 1}: carries typed text`);
		}
	});
	if (problems.length > 0) {
		throw new Error(
			`Practice run leaked ${problems.length} request(s) or frame(s):\n` +
				problems.map((problem) => `  ${problem}`).join('\n')
		);
	}
};

/** The status values of every tutorial-progress write in a run, in order. */
export const progressWriteStatuses = (
	requests: RecordedRequest[],
	config: RequestPolicyConfig
): string[] =>
	requests
		.filter(
			(request) =>
				request.method === 'PUT' &&
				redactUrl(request.url) === redactUrl(config.tutorialProgressUrl)
		)
		.map((request) => {
			try {
				return String(JSON.parse(request.postData ?? '{}').status);
			} catch (_error) {
				return 'unreadable';
			}
		});

// -------------------------------------------------------------- storage

export interface StorageSnapshot {
	local: Record<string, string>;
	session: Record<string, string>;
	/** Database names only: a name is all the browser lists without opening one. */
	indexedDb: string[];
}

export const snapshotStorage = (page: Page): Promise<StorageSnapshot> =>
	page.evaluate(async () => {
		const dump = (storage: Storage) =>
			Object.fromEntries(
				Array.from({ length: storage.length }, (_, index) => {
					const key = storage.key(index) as string;
					return [key, storage.getItem(key) as string];
				})
			);
		const databases = (await indexedDB.databases?.()) ?? [];
		return {
			local: dump(localStorage),
			session: dump(sessionStorage),
			indexedDb: databases.map((database) => String(database.name)).sort()
		};
	});

/**
 * localStorage keys that the allowed live-chat heartbeat may write during a
 * run: its acknowledgement time. Only added or changed is accepted; a removed
 * key would mean the availability itself changed, which stays a failure.
 */
export const HEARTBEAT_STORAGE_KEYS: readonly string[] = [
	LIVE_CHAT_AVAILABILITY_ACK_STORAGE_KEY
];

/** Added, removed and changed keys by name; values (tokens!) are never printed. */
export const diffStorage = (
	before: StorageSnapshot,
	after: StorageSnapshot
): string[] => {
	const lines: string[] = [];
	(['local', 'session'] as const).forEach((area) => {
		const name = area === 'local' ? 'localStorage' : 'sessionStorage';
		Object.keys({ ...before[area], ...after[area] }).forEach((key) => {
			const heartbeatWrite =
				area === 'local' &&
				HEARTBEAT_STORAGE_KEYS.includes(key) &&
				key in after[area];
			if (heartbeatWrite) {
				return;
			}
			if (!(key in before[area])) {
				lines.push(`${name}: added "${key}"`);
			} else if (!(key in after[area])) {
				lines.push(`${name}: removed "${key}"`);
			} else if (before[area][key] !== after[area][key]) {
				lines.push(`${name}: changed "${key}"`);
			}
		});
	});
	before.indexedDb
		.filter((database) => !after.indexedDb.includes(database))
		.forEach((database) => lines.push(`IndexedDB: removed "${database}"`));
	after.indexedDb
		.filter((database) => !before.indexedDb.includes(database))
		.forEach((database) => lines.push(`IndexedDB: added "${database}"`));
	return lines;
};

// ------------------------------------------------------ the real controls

const STEP_TIMEOUT = 30_000;

const target = (page: Page, name: string): Locator =>
	page.locator(`[data-tour-target="${name}"]`);

const tooltip = (page: Page) => page.locator('.productTourTooltip');

/**
 * The practice controls: since the banner went, the tour card carries the
 * exit (X) while practising (`data-practice-controls`, ProductTourTooltip).
 * Visible from the first step until the practice closes.
 */
export const practiceControls = (page: Page): Locator =>
	page.locator('[data-practice-controls]');

/** The practice card must never cover the anchor it points at. */
const controlsCover = (page: Page, name: string): Promise<boolean> =>
	page.evaluate((anchorName) => {
		const element = document.querySelector(
			`[data-tour-target="${anchorName}"]`
		);
		const box = element?.getBoundingClientRect();
		const top = box
			? document.elementFromPoint(
					box.x + box.width / 2,
					box.y + box.height / 2
				)
			: null;
		return !!top?.closest('[data-practice-controls]');
	}, name);

/**
 * Clicks a tour anchor as a counsellor would. The practice card sits beside
 * the anchor and must never cover it; if it does, the run fails instead of
 * working around it.
 */
const clickTarget = async (page: Page, name: string) => {
	await expect(target(page, name)).toBeVisible();
	expect(
		await controlsCover(page, name),
		`the practice card covers the "${name}" anchor at ${page.viewportSize()?.width}px width`
	).toBe(false);
	await target(page, name).click();
};

/**
 * The tooltip shows this step (by its title and "Step n of N"); returns N.
 * `total` pins N once it is known from step 1.
 */
export const expectStep = async (
	page: Page,
	titleKey: string,
	current: number,
	total?: number
): Promise<number> => {
	await expect(
		tooltip(page).locator('.productTourTooltip__title')
	).toHaveText(exactText(titleKey), { timeout: STEP_TIMEOUT });
	const progress = tooltip(page).locator('.productTourTooltip__progress');
	await expect(progress).toHaveText(
		new RegExp(`^\\D*${current}\\D+${total ?? '\\d+'}\\s*$`)
	);
	const match = /(\d+)\D+(\d+)\s*$/.exec((await progress.innerText()) ?? '');
	return Number(match?.[2]);
};

const pressNext = (page: Page) =>
	tooltip(page)
		.getByRole('button', { name: exactText('walkthrough.step.next') })
		.click();

/** The last step's button: it writes the completion and ends the practice. */
export const finishButton = (page: Page): Locator =>
	tooltip(page).getByRole('button', {
		name: exactText('walkthrough.step.done')
	});

const SEND_BUTTON = 'enquiry.write.input.button.title';

/** Types through the real editor and presses its real send button. */
const typeAndSend = async (scope: Locator, text: string) => {
	const editor = scope
		.locator('.ProseMirror[contenteditable="true"]')
		.first();
	await editor.click();
	await editor.pressSequentially(text, { delay: 10 });
	const send = scope.getByRole('button', { name: exactText(SEND_BUTTON) });
	await expect(send).toBeEnabled();
	await send.click();
};

const mainPane = (page: Page) => page.locator('.chatStage__mainPane');

/** A text only this run could have typed, so a leak is traceable to it. */
export const typedText = (run: string, what: string) =>
	`Übungstext ${what} ${run}`;

export interface FlowRun {
	/** Everything typed into the practice: none of it may be sent. */
	typed: string[];
	/** The circle flow only: false when the tenant has calls off and no stage opened. */
	call?: boolean;
}

const INTRO_STEP = 'walkthrough.practice.step';
const introTitle = (key: string) => `${INTRO_STEP}.${key}.title`;

/** The Einführung's step count as practice (FE#2545). */
export const INTRO_PRACTICE_STEPS = 9;

/**
 * The Einführung as practice (FE#2545), steps 1 to 3: the welcome, the real
 * Anfragen list with the practice enquiry only, then a click on it.
 */
export const openThePracticeEnquiry = async (page: Page): Promise<void> => {
	const total = await expectStep(page, introTitle('intro'), 1);
	expect(total).toBe(INTRO_PRACTICE_STEPS);
	await pressNext(page);

	await expectStep(page, introTitle('enquiries'), 2, total);
	await expect(target(page, 'consultant-enquiries-list')).toBeVisible();
	// Only the practice enquiry: no real row is mixed in.
	const rows = page.locator('[data-cy="session-list-item"]');
	await expect(rows).toHaveCount(1);
	await expect(rows.first()).toContainText(
		partOfText('practiceScript.cast.asker')
	);
	await pressNext(page);

	await expectStep(page, introTitle('openEnquiry'), 3, total);
	await clickTarget(page, 'enquiry-list-item');
};

/** The practice card's X: it ends the tour and with it the practice. */
export const endFromControls = (page: Page) =>
	practiceControls(page)
		.getByRole('button', { name: exactText('walkthrough.close') })
		.click();

/**
 * The Einführung as practice from the first tooltip to the last, with the
 * real controls: the Anfragen list, the practice enquiry opened and
 * accepted, a first reply (the script answers), "Meine Beratungen", "Archiv".
 */
export const driveIntroFlow = async (
	page: Page,
	run: string
): Promise<FlowRun> => {
	const typed: string[] = [];
	const total = INTRO_PRACTICE_STEPS;
	await openThePracticeEnquiry(page);

	await expectStep(page, introTitle('accept'), 4, total);
	await clickTarget(page, 'enquiry-accept-button');

	await expectStep(page, introTitle('reply'), 5, total);
	await expect(mainPane(page)).toContainText(
		partOfText('practiceScript.asker.firstMessage'),
		{ timeout: STEP_TIMEOUT }
	);
	const reply = typedText(run, 'reply');
	typed.push(reply);
	await expect(target(page, 'session-composer')).toBeVisible();
	await typeAndSend(mainPane(page), reply);

	await expectStep(page, introTitle('answered'), 6, total);
	await expect(mainPane(page)).toContainText(
		partOfText('practiceScript.asker.reply'),
		{ timeout: STEP_TIMEOUT }
	);
	await pressNext(page);

	await expectStep(page, introTitle('mySessions'), 7, total);
	await expect(target(page, 'consultant-sessions-list')).toContainText(
		partOfText('practiceScript.cast.asker')
	);
	await pressNext(page);

	await expectStep(page, introTitle('archive'), 8, total);
	await expect(target(page, 'sessions-archive-tab')).toBeVisible();
	await pressNext(page);

	await expectStep(page, introTitle('done'), total, total);
	return { typed };
};

/**
 * A tour's card in Help → Rundgänge (FE#2545: there are no practice cards
 * any more; the Einführung and Supervision run as practice from theirs).
 */
export const topicTourCard = (page: Page, titleKey: string): Locator =>
	page.locator('li.tourOverview__card', {
		has: page.getByRole('heading', { name: exactText(titleKey) })
	});

export const topicStartButton = (card: Locator): Locator =>
	card.getByRole('button', {
		name: exactText(
			'walkthrough.overview.action.start',
			'walkthrough.overview.action.restart',
			'walkthrough.overview.action.continue'
		)
	});

const SUPERVISION_STEP = 'tour.supervision.step';

/**
 * The Supervision topic tour (FE#2545) from the first tooltip to the last:
 * accept the practice enquiry (Robin comes along), chip, row icon, a message
 * in the side room, Robin swapped for Kim, and, where the supervision chat
 * allows a call, a phone appointment with the supervisor. 12 steps, 11
 * without the appointment.
 */
export const driveSupervisionFlow = async (
	page: Page,
	run: string
): Promise<FlowRun> => {
	const typed: string[] = [];
	const title = (key: string) => `${SUPERVISION_STEP}.${key}.title`;

	const total = await expectStep(page, title('intro'), 1);
	expect([11, 12]).toContain(total);
	await pressNext(page);

	await expectStep(page, title('openEnquiry'), 2, total);
	const rows = page.locator('[data-cy="session-list-item"]');
	await expect(rows).toHaveCount(1);
	await clickTarget(page, 'enquiry-list-item');

	await expectStep(page, title('accept'), 3, total);
	await clickTarget(page, 'enquiry-accept-button');

	await expectStep(page, title('assigned'), 4, total);
	await pressNext(page);

	await expectStep(page, title('find'), 5, total);
	await expect(target(page, 'sessions-supervision-chip')).toHaveAttribute(
		'data-cy',
		'sessions-list-chip-supervision'
	);
	await pressNext(page);

	await expectStep(page, title('openPanel'), 6, total);
	await clickTarget(page, 'session-supervision-indicator');

	await expectStep(page, title('write'), 7, total);
	const panel = target(page, 'supervision-panel');
	const note = typedText(run, 'supervision');
	typed.push(note);
	await typeAndSend(panel, note);
	await expect(panel).toContainText(
		partOfText('practiceScript.supervisor.reply'),
		{ timeout: STEP_TIMEOUT }
	);
	await expect(mainPane(page)).not.toContainText(
		partOfText('practiceScript.supervisor.reply')
	);

	await expectStep(page, title('sameAccess'), 8, total);
	await pressNext(page);

	// "+" ("Supervisor verwalten") → "Wechseln" at Robin → Kim → reason → confirm.
	await expectStep(page, title('change'), 9, total);
	await clickTarget(page, 'session-supervisor-add');
	const dialog = page.getByTestId('manage-people-dialog');
	await dialog
		.locator('.managePeople__action', {
			hasText: exactText('managePeople.replace.action')
		})
		.first()
		.click();
	await dialog
		.locator('.managePeople__candidate', {
			hasText: partOfText('practiceScript.cast.secondSupervisor')
		})
		.click();
	const reason = typedText(run, 'reason');
	typed.push(reason);
	await dialog
		.getByPlaceholder(
			partOfText('managePeople.supervision.reasonPlaceholder')
		)
		.fill(reason);
	await dialog.locator('.managePeople__action--primary').click();
	await expect(dialog).toBeHidden({ timeout: STEP_TIMEOUT });

	await expectStep(page, title('calls'), 10, total);
	await pressNext(page);

	if (total === 12) {
		await expectStep(page, title('appointment'), 11, total);
		await clickTarget(page, 'supervision-panel-menu');
		await clickTarget(page, 'supervision-book-appointment');
		const booking = target(page, 'supervision-appointment-dialog');
		await expect(booking).toBeVisible();
		await expect(
			booking.getByTestId('supervision-appointment-unreachable')
		).toHaveCount(0);
		await booking.locator('[data-cy="calendar-dialog-kind-phone"]').click();
		await booking.getByTestId('calendar-appointment-save').click();
		await expect(booking).toBeHidden({ timeout: STEP_TIMEOUT });
	}

	await expectStep(page, title('done'), total, total);
	return { typed };
};

const TIMELINE_STEP = 'tour.timeline.step';

const timelineCards = (page: Page) =>
	page.locator('.notificationsCenter__card');

const timelineDetail = (page: Page) =>
	page.locator('.notificationsCenter__detail');

/**
 * The Zeitstrahl und Entwürfe exercise (FE#2545) from the first tooltip to
 * the last, with the real controls: the practice entries and the practice
 * draft on the real Zeitstrahl, "Alle als gelesen markieren", one entry, the
 * "Entwürfe" chip, the draft, "Chat öffnen", and the send button of the
 * practice conversation. Nine steps; eight when the account's display filter
 * hides the "Entwürfe" chip (that step is optional).
 */
export const driveTimelineFlow = async (
	page: Page,
	run: string
): Promise<FlowRun> => {
	const typed: string[] = [];
	const total = await expectStep(
		page,
		`${TIMELINE_STEP}.practiceIntro.title`,
		1
	);
	expect([8, 9]).toContain(total);
	const withDraftsChip = total === 9;
	await pressNext(page);

	await expectStep(page, `${TIMELINE_STEP}.timeline.title`, 2, total);
	await expect(target(page, 'timeline-page')).toBeVisible();
	// Only the practice entries and the practice draft: no real one is mixed in.
	await expect(target(page, 'timeline-draft-entry')).toBeVisible({
		timeout: STEP_TIMEOUT
	});
	if (withDraftsChip) {
		await expect(timelineCards(page)).toHaveCount(4);
	}
	// On a desktop the newest entry opens and is read: the seeker's reply.
	await expect(timelineDetail(page)).toContainText(
		partOfText('practiceScript.asker.reply'),
		{ timeout: STEP_TIMEOUT }
	);
	await pressNext(page);

	await expectStep(page, `${TIMELINE_STEP}.markAllRead.title`, 3, total);
	await clickTarget(page, 'timeline-mark-all-read');
	await expect(page.locator('.notificationsCenter__cardUnread')).toHaveCount(
		0
	);

	await expectStep(
		page,
		`${TIMELINE_STEP}.practiceOpenEntry.title`,
		4,
		total
	);
	await clickTarget(page, 'timeline-entry');
	await expect(timelineDetail(page)).toContainText(
		partOfText('practiceScript.counsellor.acceptedCaseMessage'),
		{ timeout: STEP_TIMEOUT }
	);

	let step = 5;
	if (withDraftsChip) {
		await expectStep(
			page,
			`${TIMELINE_STEP}.practiceDraftsFilter.title`,
			step,
			total
		);
		await clickTarget(page, 'timeline-chip-drafts');
		await expect(timelineCards(page)).toHaveCount(1);
		step += 1;
	}

	await expectStep(
		page,
		`${TIMELINE_STEP}.practiceOpenDraft.title`,
		step,
		total
	);
	await clickTarget(page, 'timeline-draft-entry');

	await expectStep(
		page,
		`${TIMELINE_STEP}.practiceContinue.title`,
		step + 1,
		total
	);
	await expect(target(page, 'timeline-open-action')).toHaveText(
		exactText('notifications.center.open')
	);
	await clickTarget(page, 'timeline-open-action');

	await expectStep(
		page,
		`${TIMELINE_STEP}.practiceSend.title`,
		step + 2,
		total
	);
	// The composer of the practice conversation holds the practice draft.
	await expect(target(page, 'session-composer')).toContainText(
		partOfText('practiceScript.counsellor.draft'),
		{ timeout: STEP_TIMEOUT }
	);
	const more = typedText(run, 'draft');
	typed.push(more);
	await typeAndSend(mainPane(page), ` ${more}`);
	await expect(mainPane(page)).toContainText(more, {
		timeout: STEP_TIMEOUT
	});

	await expectStep(
		page,
		`${TIMELINE_STEP}.practiceDone.title`,
		step + 3,
		total
	);
	return { typed };
};

/**
 * After the Zeitstrahl exercise: the real Zeitstrahl, opened through the
 * real navigation, shows no practice entry and not the practice draft.
 */
export const expectRealTimelineFree = async (page: Page): Promise<void> => {
	await clickTarget(page, 'nav-activity');
	await expect(target(page, 'timeline-page')).toBeVisible({
		timeout: STEP_TIMEOUT
	});
	await page
		.waitForLoadState('networkidle', { timeout: 15_000 })
		.catch(() => {});
	await page.waitForTimeout(3000);
	await expect(target(page, 'timeline-page')).not.toContainText(
		partOfText('practiceScript.counsellor.draft')
	);
	await expect(target(page, 'timeline-page')).not.toContainText(
		partOfText('practiceScript.cast.asker')
	);
};

/**
 * After the practice: the real Anfragen list, opened through the real
 * navigation, carries no practice id, no practice row and no practice name.
 */
export const expectRealEnquiriesFree = async (page: Page): Promise<void> => {
	await clickTarget(page, 'nav-enquiries');
	await expect(target(page, 'nav-enquiries')).toHaveClass(
		/navigation__item--active/
	);
	// The list loads from the real backend; there is no single "loaded" signal.
	await page
		.waitForLoadState('networkidle', { timeout: 15_000 })
		.catch(() => {});
	await page.waitForTimeout(3000);

	const found = await page.evaluate(() => {
		const hits: string[] = [];
		document
			.querySelectorAll('[data-group-id], a[href]')
			.forEach((element) => {
				const id = element.getAttribute('data-group-id') ?? '';
				const href = element.getAttribute('href') ?? '';
				const parts = [id, ...href.split('/')].map((part) => {
					try {
						return decodeURIComponent(part.split('?')[0]);
					} catch (_error) {
						return part;
					}
				});
				if (
					parts.some(
						(part) =>
							/^-[1-9]\d*$/.test(part) ||
							/practice\.invalid|^[!$@#]?practice-/i.test(part)
					)
				) {
					hits.push(
						`${element.tagName.toLowerCase()} with a practice id`
					);
				}
			});
		return hits;
	});
	expect(found, 'the real list holds practice ids').toEqual([]);
	await expect(page.locator('body')).not.toContainText(
		partOfText('practiceScript.cast.asker')
	);
};

// ------------------------------------------- the Gesprächskreis and its call

/** The tooltip shows this step; the circle flow's count depends on the tenant. */
const expectTitle = (page: Page, titleKey: string) =>
	expect(tooltip(page).locator('.productTourTooltip__title')).toHaveText(
		exactText(titleKey),
		{ timeout: STEP_TIMEOUT }
	);

const titleIs = async (page: Page, titleKey: string): Promise<boolean> =>
	exactText(titleKey).test(
		(await tooltip(page)
			.locator('.productTourTooltip__title')
			.innerText()
			.catch(() => '')) ?? ''
	);

/**
 * Instruments the page before the app loads: every getUserMedia call and the
 * tracks it handed out, every AudioContext, every Notification, and the
 * voice of every `speechSynthesis.speak` (name, lang, localService) and
 * every `cancel`. Only names and states are read back; no media leaves the
 * page.
 */
export const instrumentCallPath = (page: Page) =>
	page.addInitScript(() => {
		const probe = {
			getUserMedia: 0,
			tracks: [] as MediaStreamTrack[],
			audio: [] as AudioContext[],
			notifications: 0,
			spoken: [] as Array<{
				name: string | null;
				lang: string | null;
				localService: boolean | null;
			}>,
			cancels: 0
		};
		(
			window as unknown as { __practiceCallProbe: typeof probe }
		).__practiceCallProbe = probe;
		const devices = navigator.mediaDevices;
		if (devices?.getUserMedia) {
			const original = devices.getUserMedia.bind(devices);
			devices.getUserMedia = async (constraints) => {
				probe.getUserMedia += 1;
				const stream = await original(constraints);
				probe.tracks.push(...stream.getTracks());
				return stream;
			};
		}
		const NativeAudioContext = window.AudioContext;
		if (NativeAudioContext) {
			window.AudioContext = class extends NativeAudioContext {
				constructor(options?: AudioContextOptions) {
					super(options);
					probe.audio.push(this);
				}
			};
		}
		const synth = window.speechSynthesis;
		if (synth) {
			const speak = synth.speak.bind(synth);
			const cancel = synth.cancel.bind(synth);
			synth.speak = (utterance) => {
				probe.spoken.push({
					name: utterance.voice?.name ?? null,
					lang: utterance.voice?.lang ?? null,
					localService: utterance.voice?.localService ?? null
				});
				speak(utterance);
			};
			synth.cancel = () => {
				probe.cancels += 1;
				cancel();
			};
		}
		const NativeNotification = window.Notification;
		if (NativeNotification) {
			const Counted = function (
				this: Notification,
				title: string,
				options?: NotificationOptions
			) {
				probe.notifications += 1;
				return new NativeNotification(title, options);
			} as unknown as typeof Notification;
			Object.setPrototypeOf(Counted, NativeNotification);
			window.Notification = Counted;
		}
	});

export interface CallProbe {
	getUserMedia: number;
	tracks: Array<{ kind: string; readyState: string }>;
	audio: string[];
	notifications: number;
	/** The voice of every utterance Carimat spoke. */
	spoken: Array<{
		name: string | null;
		lang: string | null;
		localService: boolean | null;
	}>;
	cancels: number;
}

export const readCallProbe = (page: Page): Promise<CallProbe> =>
	page.evaluate(() => {
		const probe = (
			window as unknown as {
				__practiceCallProbe: {
					getUserMedia: number;
					tracks: MediaStreamTrack[];
					audio: AudioContext[];
					notifications: number;
					spoken: CallProbe['spoken'];
					cancels: number;
				};
			}
		).__practiceCallProbe;
		return {
			getUserMedia: probe.getUserMedia,
			tracks: probe.tracks.map((track) => ({
				kind: track.kind,
				readyState: track.readyState
			})),
			audio: probe.audio.map((context) => context.state),
			notifications: probe.notifications,
			spoken: probe.spoken,
			cancels: probe.cancels
		};
	});

/** Every track handed out has ended and every AudioContext is closed. */
export const expectNoLiveMedia = async (page: Page) => {
	await expect
		.poll(async () => {
			const probe = await readCallProbe(page);
			return [
				...probe.tracks.map(
					(track) => `${track.kind}:${track.readyState}`
				),
				...probe.audio.map((state) => `audio:${state}`)
			].filter((state) => !/:(ended|closed)$/.test(state));
		})
		.toEqual([]);
};

/** WebSockets the page opens; a LiveKit or Element Call socket is a failure. */
export const recordSockets = (page: Page): string[] => {
	const urls: string[] = [];
	page.on('websocket', (socket) => urls.push(socket.url()));
	return urls;
};

/** A socket or request of the real call path (LiveKit, Element Call, Matrix RTC). */
export const CALL_PATH =
	/livekit|element-call|\/service\/matrix\/calls|\/rtc\b|org\.matrix\.msc3401|sfu/i;

/** A speech or text-to-speech service: Carimat's voice must stay on the device. */
export const TTS_HOST =
	/texttospeech|speech\.googleapis|translate_tts|\/tts\b|polly\.|cognitiveservices|speech\.microsoft|speech-to-text|elevenlabs/i;

const CIRCLE_STEP = 'tour.groupCircle.step';

/** A row of the open "Weitere Funktionen" flyout, by its label. */
const flyoutRow = (page: Page, key: string): Locator =>
	page
		.locator('.sessionMenu__item', { hasText: partOfText(key) })
		.filter({ visible: true })
		.first();

/** A button of the legacy overlay (the "Chat beenden" confirmations). */
const overlayButton = (page: Page, key: string): Locator =>
	page
		.locator('.overlay__buttons')
		.getByRole('button', { name: exactText(key) });

/**
 * The Gesprächskreis practice flow (FE#2545): the real create flow; before
 * the start the Chat-Info (participants, invite actions) and "Bearbeiten"
 * with "Speichern"; the waiting room's start, then the practice call with
 * Chromium's fake camera and microphone: mute, camera off, minimise into the
 * dock, expand, leave; then the real "Chat beenden" and its success dialog.
 * Ends on the last step (its button still to press).
 */
export const driveCircleFlow = async (page: Page): Promise<FlowRun> => {
	await expectTitle(page, `${CIRCLE_STEP}.intro.title`);
	await pressNext(page);

	await expectTitle(page, `${CIRCLE_STEP}.create.title`);
	await clickTarget(page, 'groupchat-create-button');

	// Format card and topic picker only where the tenant offers formats.
	await expect(
		tooltip(page).locator('.productTourTooltip__title')
	).not.toHaveText(exactText(`${CIRCLE_STEP}.create.title`), {
		timeout: STEP_TIMEOUT
	});
	if (await titleIs(page, `${CIRCLE_STEP}.format.title`)) {
		await pressNext(page);
	}
	const pickTopic = async (scope: Locator) => {
		await scope
			.getByRole('button', {
				name: exactText('groupChat.circle.topicLabel')
			})
			.click();
		await page
			.getByRole('option', {
				name: exactText('practiceScript.names.topic')
			})
			.click();
	};
	if (await titleIs(page, `${CIRCLE_STEP}.topic.title`)) {
		const picker = target(page, 'groupchat-topic-picker');
		await pickTopic(picker);
		await picker
			.getByRole('button', {
				name: exactText('practiceScript.names.topic')
			})
			.click();
	}

	// The settings card: topic where still unset, a Beratungsstelle where
	// none is preselected; then Next.
	await expectTitle(page, `${CIRCLE_STEP}.practiceConfigure.title`);
	const card = target(page, 'groupchat-circle-settings');
	const topicButton = card.getByRole('button', {
		name: exactText('groupChat.circle.topicLabel')
	});
	if (await topicButton.isVisible().catch(() => false)) {
		await pickTopic(card);
	}
	const create = target(page, 'groupchat-circle-create');
	if (await create.isDisabled()) {
		await card.getByRole('combobox').first().click();
		await page.getByRole('option').first().click();
	}
	await pressNext(page);

	await expectTitle(page, `${CIRCLE_STEP}.practiceSettings.title`);
	await expect(create).toBeEnabled();
	await clickTarget(page, 'groupchat-circle-create');

	await expectTitle(page, `${CIRCLE_STEP}.practiceOpen.title`);
	await clickTarget(page, 'groupchat-list-item');

	// Before the start: "Weitere Funktionen" → "Informationen &
	// Einstellungen", the Chat-Info dialog route.
	await expectTitle(page, `${CIRCLE_STEP}.practiceInfo.title`);
	await clickTarget(page, 'session-menu-button');
	await flyoutRow(page, 'chatFlyout.groupChatInfo').click();

	await expectTitle(page, `${CIRCLE_STEP}.practiceParticipants.title`);
	await expect(target(page, 'groupchat-info-participants')).toBeVisible();
	await pressNext(page);

	// The invite actions are there and off (no invite token in practice);
	// the step is skipped where the Chat-Info offers none.
	if (await titleIs(page, `${CIRCLE_STEP}.practiceInvite.title`)) {
		const invite = target(page, 'groupchat-info-invite');
		for (const button of await invite.getByRole('button').all()) {
			await expect(button).toBeDisabled();
		}
		await pressNext(page);
	}

	// "Bearbeiten" → "Chat-Einstellungen": the card (Next), then the real
	// "Speichern", answered in memory; back in the list, the circle again.
	await expectTitle(page, `${CIRCLE_STEP}.practiceEditOpen.title`);
	await clickTarget(page, 'groupchat-info-edit');
	await expectTitle(page, `${CIRCLE_STEP}.practiceEdit.title`);
	await expect(target(page, 'groupchat-circle-settings')).toBeVisible();
	await pressNext(page);
	await expectTitle(page, `${CIRCLE_STEP}.practiceEditSave.title`);
	await expect(target(page, 'groupchat-circle-create')).toBeEnabled();
	await clickTarget(page, 'groupchat-circle-create');

	await expectTitle(page, `${CIRCLE_STEP}.practiceOpen.title`);
	await clickTarget(page, 'groupchat-list-item');

	// The real "Video-Call starten": the circle starts in memory and the
	// practice call opens in the same click.
	await expectTitle(page, `${CIRCLE_STEP}.practiceStart.title`);
	await target(page, 'groupchat-start-button')
		.getByRole('button', {
			name: exactText('videoCall.button.startVideoCall')
		})
		.or(page.locator('button[data-tour-target="groupchat-start-button"]'))
		.first()
		.click();

	// A tenant with calls, video calls or group video calls off gets no
	// stage: the call steps drop out and the tour goes straight to stopping
	// the circle. Both paths finish through the same "Chat beenden" flow.
	const stageTitle = `${CIRCLE_STEP}.practiceStage.title`;
	const stopTitle = `${CIRCLE_STEP}.practiceStop.title`;
	await expect
		.poll(
			async () =>
				(await titleIs(page, stageTitle)) ||
				(await titleIs(page, stopTitle)),
			{ timeout: STEP_TIMEOUT }
		)
		.toBe(true);
	const call = await titleIs(page, stageTitle);

	if (call) {
		await expectTitle(page, stageTitle);
		await expect(target(page, 'practice-call-stage')).toBeVisible();
		// Chromium's fake camera: the own preview plays.
		await expect(page.getByTestId('practice-call-own-video')).toBeVisible({
			timeout: STEP_TIMEOUT
		});
		await expect(
			page.getByTestId('practice-call-robot-tile')
		).toContainText(partOfTemplate('practice.callStage.robotName'));
		await expect(page.getByTestId('practice-call-caption')).toContainText(
			partOfTemplate('practice.callStage.line1'),
			{ timeout: STEP_TIMEOUT }
		);
		await expect(page.locator('.element-call-iframe')).toHaveCount(0);
		await pressNext(page);

		await expectTitle(page, `${CIRCLE_STEP}.practiceMute.title`);
		await clickTarget(page, 'practice-call-mute');
		await expect(target(page, 'practice-call-mute')).toHaveAttribute(
			'aria-pressed',
			'true'
		);

		await expectTitle(page, `${CIRCLE_STEP}.practiceCamera.title`);
		await clickTarget(page, 'practice-call-camera');
		await expect(page.getByTestId('practice-call-own-video')).toHaveCount(
			0
		);

		await expectTitle(page, `${CIRCLE_STEP}.practiceMinimise.title`);
		await clickTarget(page, 'practice-call-minimise');

		await expectTitle(page, `${CIRCLE_STEP}.practiceExpand.title`);
		await expect(target(page, 'practice-call-dock')).toBeVisible();
		await expect(target(page, 'practice-call-stage')).toHaveCount(0);
		await clickTarget(page, 'practice-call-expand');

		await expectTitle(page, `${CIRCLE_STEP}.practiceLeave.title`);
		await clickTarget(page, 'practice-call-leave');
	}

	// The real "Chat beenden": the flyout row, the confirmation; the stop is
	// answered in memory.
	await expectTitle(page, stopTitle);
	await expect(target(page, 'practice-call-stage')).toHaveCount(0);
	await expect(target(page, 'practice-call-dock')).toHaveCount(0);
	await expectNoLiveMedia(page);
	await clickTarget(page, 'session-menu-button');
	await flyoutRow(page, 'chatFlyout.stopGroupChat').click();
	await overlayButton(
		page,
		'groupChat.stopChat.securityOverlay.button1Label'
	).click();

	// The success dialog: "Zur Übersicht", never "Abmelden". The stop step
	// waits for it, so the done step never opens behind the dialog.
	await overlayButton(
		page,
		'groupChat.stopChat.successOverlay.button1Label'
	).click();
	await expect(page.locator('.overlay__buttons')).toHaveCount(0);
	await expectTitle(page, `${CIRCLE_STEP}.practiceDone.title`);
	return { typed: [], call };
};
