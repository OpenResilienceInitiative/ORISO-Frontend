// Real-browser layout checks shared by the entry room and in-app stage.
const fail = (message: string): never => {
	throw new Error(`overdue clock: ${message}`);
};

/** Waits for the overdue row to be in the DOM (the clock ticks in a timer). */
const overdueRow = async (root: HTMLElement): Promise<HTMLElement> => {
	for (let attempt = 0; attempt < 50; attempt++) {
		const row = root.querySelector<HTMLElement>(
			'.waitingClock__timerOverdue'
		);
		if (row) {
			return row;
		}
		await new Promise((resolve) => {
			setTimeout(resolve, 20);
		});
	}
	return fail('no .waitingClock__timerOverdue rendered');
};

export const expectOverdueClockOnOneRow = async (
	root: HTMLElement,
	digits: 2 | 3 | 4 = 2
) => {
	const row = await overdueRow(root);
	const reading = row.lastElementChild;
	if (
		!reading ||
		!new RegExp(`^[0-9]{${digits}}:[0-9]{2}$`).test(
			reading.textContent ?? ''
		)
	) {
		return fail('expected exact elapsed minutes and seconds');
	}
	const rect = row.getBoundingClientRect();
	const dial = row.closest('.waitingClock__dial')!.getBoundingClientRect();
	const timer = row.closest('[role="timer"]')!.getBoundingClientRect();
	if (
		// A browser may return one rectangle per text node (mm, colon, ss).
		Array.from(reading.getClientRects()).some(
			(part) =>
				Math.abs(part.top - reading.getBoundingClientRect().top) > 1
		) ||
		rect.left < dial.left ||
		rect.right > dial.right ||
		dial.left < timer.left - 1 ||
		dial.right > timer.right + 1 ||
		dial.bottom > timer.bottom + 1
	) {
		fail('the elapsed time or the dial overflows its container');
	}
};

const channel = (value: number) =>
	value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

/** Relative luminance of a computed `rgb(...)` / `rgba(...)` colour. */
const luminance = (colour: string) => {
	const parts = colour.match(/[\d.]+/g);
	if (!parts || parts.length < 3) {
		return fail(`cannot read the colour "${colour}"`);
	}
	const [r, g, b] = parts.slice(0, 3).map((n) => channel(Number(n) / 255));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string) => {
	const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (high + 0.05) / (low + 0.05);
};

/** Resolves a colour token through an element, so themes and fallbacks apply. */
const token = (element: HTMLElement, name: string) => {
	const probe = element.ownerDocument.createElement('span');
	probe.style.color = `var(${name})`;
	element.appendChild(probe);
	const value =
		element.ownerDocument.defaultView!.getComputedStyle(probe).color;
	probe.remove();
	return value;
};

export const expectRingVisible = async (root: HTMLElement, minimum = 3) => {
	const ring = root.querySelector<SVGCircleElement>(
		'.waitingClock__ink circle'
	);
	const dial = root.querySelector<HTMLElement>('.waitingClock__dial');
	if (!ring || !dial) return fail('missing dial');
	const style = root.ownerDocument.defaultView!.getComputedStyle(ring);
	if (style.fill !== 'none') fail('solid ring covers the time');
	const ratio = contrast(style.stroke, token(dial, '--m3-surface'));
	if (ratio < minimum) fail(`ring contrast ${ratio.toFixed(2)}:1`);
};

/** Nothing of the clock is drawn on top of the caption below it. */
export const expectCaptionClear = async (root: HTMLElement) => {
	const row = await overdueRow(root);
	const caption = root.querySelector<HTMLElement>(
		'.waitingClock__overdueCaption'
	);
	if (!caption) {
		fail('no .waitingClock__overdueCaption rendered');
		return;
	}
	const captionTop = caption.getBoundingClientRect().top;
	const rowBottom = row.getBoundingClientRect().bottom;
	if (captionTop < rowBottom - 1) {
		fail(
			`the clock (bottom ${rowBottom}) overlaps the caption (top ${captionTop})`
		);
	}
};
