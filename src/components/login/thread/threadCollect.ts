import type {
	ThreadGlyph,
	ThreadPicture,
	ThreadRect,
	ThreadScene
} from './threadScene';

const px = (value: string) => parseFloat(value) || 0;
const clear = (color: string) =>
	!color ||
	color === 'transparent' ||
	/^rgba\(.*,\s*0\)$/.test(color) ||
	/\/\s*0\)$/.test(color);

const rectOf = (node: Element, r = 0): ThreadRect => {
	const b = node.getBoundingClientRect();
	return { x: b.left, y: b.top, w: b.width, h: b.height, r };
};

const textRect = (node: Element): ThreadRect | null => {
	const range = document.createRange();
	range.selectNodeContents(node);
	const b = range.getBoundingClientRect();
	return b.width
		? { x: b.left, y: b.top, w: b.width, h: b.height, r: 0 }
		: null;
};

/** The first solid colour behind `node`. */
const backOf = (node: Element | null): string => {
	for (let n = node; n; n = n.parentElement) {
		const { backgroundColor } = getComputedStyle(n);
		if (!clear(backgroundColor)) return backgroundColor;
	}
	return '#fff';
};

/** The brand colour; the button itself is grey while it is disabled. */
function primaryInk(press: Element, fill: string) {
	const probe = document.createElement('i');
	probe.style.cssText =
		'display:none;color:rgb(165, 0, 10);color:var(--m3-primary, rgb(165, 0, 10))';
	press.after(probe);
	const primary = getComputedStyle(probe).color;
	probe.remove();
	return press.matches(':disabled') || clear(fill) ? primary : fill;
}

/**
 * Reads the login page once, after the press: where the button, the fields
 * and the words stand, and in which colours. Only measures, changes nothing.
 */
export function collectThreadScene(
	root: HTMLElement,
	picture: ThreadPicture = 'signIn'
): ThreadScene | null {
	const width = window.innerWidth;
	const height = window.innerHeight;
	const press = root.querySelector('.loginForm__actions button');
	if (!press) return null;
	const pressStyle = getComputedStyle(press);
	const button = rectOf(press, px(pressStyle.borderTopLeftRadius));
	const seen = (r: ThreadRect | null): r is ThreadRect =>
		!!r &&
		r.w > 4 &&
		r.h > 4 &&
		r.y + r.h > 0 &&
		r.y < height &&
		r.x + r.w > 0 &&
		r.x < width;

	const pane = root.querySelector('.loginForm__pane--login') ?? root;
	const codeInput = pane.querySelector<HTMLInputElement>(
		'.loginForm__otp--active input'
	);
	const codeRow = codeInput?.closest('.loginForm__otp');
	const outlines = [
		...(picture === 'code' ? codeRow : pane)!.querySelectorAll('fieldset')
	]
		.flatMap((node) => {
			const rect = rectOf(
				node,
				px(getComputedStyle(node).borderTopLeftRadius)
			);
			// A fieldset draws its top line through the middle of its legend.
			const notch = node.querySelector('legend');
			const lead = (notch?.getBoundingClientRect().height ?? 0) / 2;
			const line = { ...rect, y: rect.y + lead, h: rect.h - lead };
			// The code field waits folded behind the button until it is needed.
			return seen(line) && line.y + line.h <= button.y + 1
				? [{ rect: line, notch }]
				: [];
		})
		.sort((a, b) => b.rect.y - a.rect.y);
	const notches = outlines
		.map(({ rect, notch }) => {
			const b = notch?.getBoundingClientRect();
			return b && b.width > 2
				? { x: b.left, y: rect.y - 9, w: b.width, h: 18, r: 0 }
				: null;
		})
		.filter((r): r is ThreadRect => !!r);
	// Hints and links between the fields and the button: the thread passes
	// behind them.
	const lines = document.createRange();
	for (const block of pane.querySelectorAll(
		'.loginForm__otp--active, .loginForm__error'
	)) {
		const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
		for (let text = walker.nextNode(); text; text = walker.nextNode()) {
			if (
				!text.nodeValue?.trim() ||
				text.parentElement?.closest('label, fieldset')
			)
				continue;
			lines.selectNodeContents(text);
			for (const b of lines.getClientRects()) {
				// Close under a field: its outline still shows.
				const from = outlines.reduce((y, { rect }) => {
					const end = rect.y + rect.h + 2;
					return end > y && end < b.bottom ? end : y;
				}, b.top - 4);
				notches.push({
					x: b.left - 5,
					y: from,
					w: b.width + 10,
					h: b.bottom + 4 - from,
					r: 0
				});
			}
		}
	}

	const title = pane.querySelector('.loginForm__headline h2');
	const heading = title && textRect(title);
	const stage = [
		...root.querySelectorAll('.stageLayout__stage, .stageMobileHero')
	].flatMap((node) => {
		const rect = rectOf(node);
		return seen(rect) ? [rect] : [];
	});
	const onStage = (r: ThreadRect) =>
		stage.some(
			(s) => r.x + r.w / 2 < s.x + s.w && r.y + r.h / 2 < s.y + s.h
		);
	const pill = [
		...root.querySelectorAll(
			'.stageLayout__header a, .stageMobileHero .localeSwitchPill'
		)
	]
		.map((node) => rectOf(node, 999))
		.find(seen);
	const claimNode = [
		...root.querySelectorAll('.stage__claim, .stageMobileHero__claim')
	].find((node) => seen(rectOf(node)));
	const titleNode = [
		...root.querySelectorAll('.stage__title, .stageMobileHero__headline')
	].find((node) => seen(rectOf(node)));
	const claim = textRect(claimNode ?? titleNode ?? root);
	const lockNode = pane.querySelector('.loginForm__securityTeaserIcon');
	const lock = lockNode && rectOf(lockNode);

	const codeBox = codeInput && rectOf(codeInput);
	const codeStyle = codeInput && getComputedStyle(codeInput);

	const glyphs: ThreadGlyph[] = [];
	const seals: ThreadScene['seals'] = [];
	const measure = new OffscreenCanvas(1, 1).getContext('2d')!;
	for (const input of pane.querySelectorAll<HTMLInputElement>('input')) {
		const box = rectOf(input);
		if (!input.value || !seen(box) || box.y + box.h > button.y) continue;
		const style = getComputedStyle(input);
		measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		measure.letterSpacing =
			style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
		const shown =
			input.type === 'password'
				? '•'.repeat(input.value.length)
				: input.value;
		const back = backOf(input);
		const size = px(style.fontSize);
		let x = box.x + px(style.paddingLeft);
		seals.push({
			x,
			y: box.y + box.h / 2,
			size,
			color: style.color
		});
		for (const ch of shown) {
			const w = measure.measureText(ch).width;
			if (x + w > box.x + box.w) break;
			glyphs.push({
				x,
				y: box.y + box.h / 2 - size * 0.62,
				w,
				h: size * 1.24,
				size,
				weight: style.fontWeight,
				color: style.color,
				back,
				typed: true
			});
			x += w;
		}
	}
	const range = document.createRange();
	// Not the headline: a digit in letters that large reads as a mistake.
	for (const node of pane.querySelectorAll(
		'.loginForm__securityTeaser, .loginForm__actions ~ * button'
	)) {
		const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
		for (let text = walker.nextNode(); text; text = walker.nextNode()) {
			const parent = text.parentElement!;
			const style = getComputedStyle(parent);
			const value = text.nodeValue ?? '';
			const back = backOf(parent);
			for (let i = 0; i < value.length; i++) {
				if (!value[i].trim()) continue;
				range.setStart(text, i);
				range.setEnd(text, i + 1);
				const b = range.getBoundingClientRect();
				const rect = {
					x: b.left,
					y: b.top,
					w: b.width,
					h: b.height,
					r: 0
				};
				if (!b.width || !seen({ ...rect, w: 9, h: 9 })) continue;
				glyphs.push({
					...rect,
					size: px(style.fontSize),
					weight: style.fontWeight,
					color: style.color,
					back
				});
			}
		}
	}

	return {
		width,
		height,
		button,
		code:
			codeBox && codeStyle
				? {
						x: codeBox.x + px(codeStyle.paddingLeft),
						y: codeBox.y + codeBox.h / 2,
						size: px(codeStyle.fontSize)
					}
				: null,
		fields: outlines.map(({ rect }) => rect),
		notches,
		seals,
		heading: seen(heading ?? null) ? heading! : null,
		pill: pill ?? null,
		claim: seen(claim) && onStage(claim) ? claim : null,
		lock: seen(lock ?? null) ? lock! : null,
		stage,
		glyphs,
		ink: primaryInk(press, pressStyle.backgroundColor),
		stageInk: '#fff'
	};
}
