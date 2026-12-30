// The standing login page as plain data, so app.html can repaint it before any
// script of the app has loaded. Public words, lines, icons and logos only:
// what a person typed, and any message about them, never leaves the page.

interface Place {
	/** CSS pixels in the viewport. */
	x: number;
	y: number;
	w: number;
	h: number;
	/** Opacity, when not 1. */
	o?: number;
}

type PagePart =
	| (Place & {
			k: 'text';
			t: string;
			/** Font size, weight and colour. */
			f: number;
			b: string;
			c: string;
			/** Letter spacing. */
			s?: number;
			u?: 1;
	  })
	| (Place & {
			k: 'box';
			r: number;
			/** Fill, line colour, line width. */
			c?: string;
			l?: string;
			lw?: number;
	  })
	| (Place & {
			k: 'icon';
			p: {
				d: string;
				m: number[];
				c?: string;
				s?: string;
				sw?: number;
			}[];
	  })
	| (Place & { k: 'image'; src: string; q?: string });

export interface LoginPagePicture {
	width: number;
	height: number;
	parts: PagePart[];
}

const MAX_PARTS = 120;
const MAX_PATH_CHARS = 120_000;
const MAX_IMAGE_CHARS = 200_000;

// Personal or passing: messages, hints about an account, typed values. The
// stage's title and claim cross with the curtain itself.
const LEFT_OUT = [
	'input',
	'textarea',
	'canvas',
	'[role="status"]',
	'[role="alert"]',
	'.sr-only',
	'.loginForm__error',
	'.loginForm__notice',
	'.loginForm__magicLinkInfo',
	'.loginForm__pane--info',
	'.twoFactorAuthResendMail__status',
	'.twoFactorAuthResendMail__hint',
	'.stage__title',
	'.stage__claim',
	'.stageMobileHero__headline',
	'.stageMobileHero__claim',
	'.stageMobileHero__ring'
].join();
/** app.html paints these surfaces itself. */
const SURFACES =
	'.stageLayout, .stageLayout__stage, .stageMobileHero, .stageLayout__contentWrapper';

const px = (value: string) => parseFloat(value) || 0;
const tenth = (value: number) => Math.round(value * 10) / 10;
const painted = (color: string) =>
	color !== 'transparent' &&
	!/^rgba\(.*,\s*0\)$/.test(color) &&
	!/\/\s*0\)$/.test(color);

const placeOf = (b: DOMRect, opacity: number): Place => ({
	x: tenth(b.x),
	y: tenth(b.y),
	w: tenth(b.width),
	h: tenth(b.height),
	...(opacity < 1 && { o: tenth(opacity) })
});

/** The lines a text node breaks into, each with its own place. */
function linesOf(node: Text): { t: string; box: DOMRect }[] {
	const range = document.createRange();
	range.selectNodeContents(node);
	const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
	const value = node.data;
	if (range.getClientRects().length < 2)
		return [{ t: clean(value), box: range.getBoundingClientRect() }];
	const lines: { from: number; to: number; y: number }[] = [];
	for (let i = 0; i < value.length; i++) {
		if (!value[i].trim()) continue;
		range.setStart(node, i);
		range.setEnd(node, i + 1);
		const { y, height } = range.getBoundingClientRect();
		const line = lines.at(-1);
		if (line && Math.abs(line.y - y) < height / 2) line.to = i + 1;
		else lines.push({ from: i, to: i + 1, y });
	}
	return lines.map(({ from, to }) => {
		range.setStart(node, from);
		range.setEnd(node, to);
		return {
			t: clean(value.slice(from, to)),
			box: range.getBoundingClientRect()
		};
	});
}

function iconOf(svg: SVGSVGElement, place: Place): PagePart | null {
	const p: Extract<PagePart, { k: 'icon' }>['p'] = [];
	for (const node of svg.querySelectorAll<SVGGraphicsElement>('path, use')) {
		if (node.closest('defs, clipPath, mask, symbol')) continue;
		const source =
			node instanceof SVGUseElement
				? svg.querySelector(node.href.baseVal || 'none')
				: node;
		const d = source?.getAttribute('d');
		const matrix = node.getCTM();
		if (!d || !matrix) continue;
		const { fill, stroke, strokeWidth } = getComputedStyle(node);
		const c = fill.startsWith('rgb') && painted(fill) ? fill : undefined;
		const s =
			stroke.startsWith('rgb') && painted(stroke) ? stroke : undefined;
		if (!c && !s) continue;
		const { a, b, c: skew, d: scale, e, f } = matrix;
		p.push({
			d,
			m: [a, b, skew, scale, e, f].map(
				(value) => Math.round(value * 1e4) / 1e4
			),
			...(c && { c }),
			...(s && { s, sw: px(strokeWidth) })
		});
	}
	return p.length ? { ...place, k: 'icon', p } : null;
}

/**
 * Reads the page as it stands. Only measures, changes nothing.
 * `threadGoesOn`: the thread stands in for the button on the next page too.
 */
export function captureLoginPage(
	root: HTMLElement,
	threadGoesOn: boolean
): LoginPagePicture {
	const width = window.innerWidth;
	const height = window.innerHeight;
	// A text may name the person. Passwords and codes are never read here.
	const typed = [
		...root.querySelectorAll<HTMLInputElement>(
			'input:not([type="password"], [autocomplete="current-password"], [autocomplete="one-time-code"])'
		)
	].flatMap(({ value }) => {
		const words = value.trim().toLowerCase();
		return words.length > 2 ? [words] : [];
	});
	const parts: PagePart[] = [];
	let pathChars = 0;

	const walk = (node: Element, above: number, underlined: boolean) => {
		if (node.matches(LEFT_OUT) || parts.length >= MAX_PARTS) return;
		if (threadGoesOn && node.matches('.loginForm__actions')) return;
		const style = getComputedStyle(node);
		const opacity = above * Number(style.opacity || 1);
		if (style.display === 'none' || opacity < 0.02) return;
		const underline =
			underlined || style.textDecorationLine.includes('underline');
		const box = node.getBoundingClientRect();
		const inView =
			box.width > 0 &&
			box.bottom > 0 &&
			box.top < height &&
			box.right > 0 &&
			box.left < width;
		if (inView && style.visibility === 'visible') {
			const place = placeOf(box, opacity);
			if (node instanceof SVGSVGElement) {
				const icon = iconOf(node, place);
				pathChars +=
					icon?.k === 'icon'
						? icon.p.reduce((sum, { d }) => sum + d.length, 0)
						: 0;
				if (icon && pathChars < MAX_PATH_CHARS) parts.push(icon);
				return;
			}
			if (node instanceof HTMLImageElement) {
				if (node.src.length < MAX_IMAGE_CHARS)
					parts.push({
						...place,
						k: 'image',
						src: node.src,
						...(style.filter !== 'none' && { q: style.filter })
					});
				return;
			}
			if (!node.matches(SURFACES)) {
				// A fieldset draws its top line through the middle of its legend.
				const legend = node.matches('fieldset')
					? node.querySelector('legend')?.getBoundingClientRect()
					: undefined;
				const lead = (legend?.height ?? 0) / 2;
				const lw =
					style.borderTopStyle === 'none'
						? 0
						: px(style.borderTopWidth);
				const line =
					lw > 0 &&
					style.borderBottomStyle !== 'none' &&
					px(style.borderBottomWidth) > 0 &&
					painted(style.borderTopColor);
				const fill = painted(style.backgroundColor);
				// A rule: one border only, above or below.
				const below = px(style.borderBottomWidth);
				if (!line && (lw > 0 || below > 0)) {
					const color = lw
						? style.borderTopColor
						: style.borderBottomColor;
					if (painted(color))
						parts.push({
							...place,
							y: tenth(lw ? place.y : place.y + place.h - below),
							h: lw || below,
							k: 'box',
							r: 0,
							c: color
						});
				}
				if (fill || line)
					parts.push({
						...place,
						y: tenth(place.y + lead),
						h: tenth(place.h - lead),
						k: 'box',
						r: px(style.borderTopLeftRadius),
						...(fill && { c: style.backgroundColor }),
						...(line && { l: style.borderTopColor, lw })
					});
				if (line && legend && legend.width > 2) {
					const back = getComputedStyle(
						node.closest('.MuiOutlinedInput-root') ?? node
					).backgroundColor;
					if (painted(back))
						parts.push({
							x: tenth(legend.x),
							y: tenth(box.y + lead - 1),
							w: tenth(legend.width),
							h: lw + 2,
							k: 'box',
							r: 0,
							c: back
						});
				}
			}
		}
		for (const child of node.childNodes) {
			if (child instanceof Element) walk(child, opacity, underline);
			else if (
				child instanceof Text &&
				child.data.trim() &&
				inView &&
				style.visibility === 'visible' &&
				!node.matches('legend, legend *')
			) {
				const scale =
					node instanceof HTMLElement &&
					node.offsetHeight &&
					style.display !== 'inline'
						? box.height / node.offsetHeight
						: 1;
				for (const { t, box: at } of linesOf(child)) {
					const words = t.toLowerCase();
					if (
						!t ||
						!at.width ||
						typed.some((value) => words.includes(value))
					)
						continue;
					const s = px(style.letterSpacing);
					parts.push({
						...placeOf(at, opacity),
						k: 'text',
						t:
							style.textTransform === 'uppercase'
								? t.toUpperCase()
								: t,
						f: tenth(px(style.fontSize) * scale),
						b: style.fontWeight,
						c: style.color,
						...(s && { s }),
						...(underline && { u: 1 as const })
					});
				}
			}
		}
	};
	walk(root, 1, false);
	return { width, height, parts: parts.slice(0, MAX_PARTS) };
}
