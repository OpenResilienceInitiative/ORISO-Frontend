/**
 * Floating phone/tablet bar contract for Storybook play functions (FE#2927,
 * building on #2744).
 *
 * Below 900 px the navigation is a floating capsule. The page scrolls
 * underneath it, so the strips beside the capsule show content, not an
 * empty band. The scroll area behind the bar keeps a bottom clearance, so
 * its last item can always scroll clear of the bar.
 *
 * The rule lives in `src/components/app/mobileNavigation.scss`. Use it in a
 * story whose rows fill the screen, so the scroll area behind the bar
 * overflows.
 */
import { expect, waitFor } from 'storybook/test';

const barOf = (canvasElement: HTMLElement) =>
	waitFor(() => {
		const bar = canvasElement.ownerDocument.querySelector<HTMLElement>(
			'.navigation__mobileBar'
		);
		expect(bar).not.toBeNull();
		expect(bar!.getBoundingClientRect().height).toBeGreaterThan(0);
		return bar!;
	});

const scrollsVertically = (element: Element) =>
	/(auto|scroll)/.test(getComputedStyle(element).overflowY);

/**
 * The bar floats over the page: beside the capsule the page shows through,
 * the rows of the scroll area behind it pass under the bar, and once
 * scrolled to its end, its content stops above the bar.
 */
export async function expectContentUnderFloatingNav(
	canvasElement: HTMLElement
) {
	const bar = await barOf(canvasElement);
	const wrapper = bar.closest<HTMLElement>('.navigation__wrapper')!;
	await waitFor(() =>
		expect(getComputedStyle(wrapper).position).toBe('absolute')
	);
	const doc = canvasElement.ownerDocument;
	const view = doc.defaultView!;
	const box = bar.getBoundingClientRect();
	const y = box.top + box.height / 2;

	// 1. Beside the capsule: the page, not the bar's band and not the bare
	//    shell. (A floating wrapper ignores the pointer, so it is never hit;
	//    a wrapper still in the flow would be.)
	const shell = wrapper.closest('.app__wrapper');
	const beside = [2, view.innerWidth - 2].map((x) =>
		doc.elementFromPoint(x, y)
	);
	for (const hit of beside) {
		await expect(hit).not.toBeNull();
		await expect(hit!.closest('.navigation__wrapper')).toBeNull();
		await expect(hit).not.toBe(shell);
	}

	// 2. Behind the bar lies a scroll area whose rows pass under it: the
	//    innermost one reaching under the bar's middle. A frame that only
	//    shows its own padding there stops above the bar (FE#2927, Meine
	//    Termine), so the area must hold more rows than it shows.
	const reaching = [...doc.querySelectorAll<HTMLElement>('*')].filter(
		(element) => {
			if (!scrollsVertically(element)) return false;
			if (element.closest('.navigation__wrapper')) return false;
			const rect = element.getBoundingClientRect();
			return rect.top < box.top && rect.bottom > y;
		}
	);
	const area = reaching.find(
		(element) =>
			!reaching.some(
				(other) => other !== element && element.contains(other)
			)
	);
	await expect(area).toBeDefined();
	await expect(area!.scrollHeight).toBeGreaterThan(area!.clientHeight);
	const areaBox = area!.getBoundingClientRect();

	// 3. Its end clears the bar: the bottom padding covers what the bar
	//    hides, so the last item can scroll fully above it.
	const clearance = Number.parseFloat(getComputedStyle(area!).paddingBottom);
	await expect(areaBox.bottom - clearance).toBeLessThanOrEqual(box.top + 1);
	const before = area!.scrollTop;
	area!.scrollTop = area!.scrollHeight;
	// Its own rows; nested scroll areas clip theirs.
	const rows = [...area!.children].filter(
		(element) => element.getClientRects().length > 0
	);
	await expect(rows.length).toBeGreaterThan(0);
	const last = rows.reduce(
		(lowest, element) =>
			Math.max(lowest, element.getBoundingClientRect().bottom),
		0
	);
	await expect(last).toBeLessThanOrEqual(box.top + 1);
	area!.scrollTop = before;
}

/** An open chat card keeps the bar in the flow, below its own controls. */
export async function expectNavInFlow(canvasElement: HTMLElement) {
	const bar = await barOf(canvasElement);
	const wrapper = bar.closest<HTMLElement>('.navigation__wrapper')!;
	await waitFor(() =>
		expect(getComputedStyle(wrapper).position).not.toBe('absolute')
	);
	// In the flow: nothing of the page lies under the bar.
	const shell = wrapper.closest<HTMLElement>('.app__wrapper')!;
	for (const child of shell.children) {
		if (child === wrapper || child.getClientRects().length === 0) continue;
		await expect(child.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			wrapper.getBoundingClientRect().top + 1
		);
	}
}
