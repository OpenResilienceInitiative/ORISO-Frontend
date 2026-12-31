/**
 * The waiting room stays on screen through the document load that follows
 * registering (#3017). Before, the app painted nothing until settings, tenant
 * and topics had answered: 3 to 16 s of empty page on Dev between two
 * "Almost there." screens.
 *
 * Right before the load, `Registration` stores a still of its page: the
 * markup, the CSS rules that style it and the frames its canvases show.
 * `app.html` paints the still on the new document's first frame, before any
 * script or request, and `PostRegistrationHandover` takes it down on its own
 * first frame. The load itself stays (#1208, #1402).
 */
export const REGISTRATION_STILL_STORAGE_KEY = 'oriso.registrationStill';
/** The box `app.html` paints the still in. It stands in for `body`. */
export const REGISTRATION_STILL_ID = 'registrationHandoverStill';
const STYLE_ID = `${REGISTRATION_STILL_ID}Style`;

/** A rule for a pseudo-element applies when its element is on the page. */
const PSEUDO_ELEMENT =
	/::?(?:before|after|first-line|first-letter|marker|placeholder|selection|backdrop|-webkit-[\w-]+|-moz-[\w-]+)/g;
const BODY_SELECTOR = /(^|[\s,>+~(])body(?![\w-])/g;
/** The still keeps the page's test hooks under this name, for the CSS that
 * selects by them (the waiting room's version line). */
const STILL_HOOK = 'data-still-cy';

const appliesTo = (selector: string, page: Element) => {
	/* `:is(*)`, not nothing: the build writes the base rule as
	   `*,:after,:before{box-sizing:inherit}`, and `*,,` is no selector. */
	const own = selector.replace(PSEUDO_ELEMENT, ':is(*)');
	try {
		return (
			[page, document.documentElement, document.body].some((element) =>
				element.matches(own)
			) || page.querySelector(own) !== null
		);
	} catch {
		return false;
	}
};

const isStyleRule = (rule: CSSRule): rule is CSSStyleRule =>
	'selectorText' in rule;
/** @media, @supports, @container: kept for the rules inside that apply. */
const isConditionRule = (rule: CSSRule): rule is CSSConditionRule =>
	'cssRules' in rule && ('media' in rule || 'conditionText' in rule);

const rulesFor = (rules: CSSRuleList, page: Element): string => {
	let css = '';
	for (const rule of Array.from(rules)) {
		if (isStyleRule(rule)) {
			if (appliesTo(rule.selectorText, page))
				css += `${rule.selectorText.replace(BODY_SELECTOR, `$1#${REGISTRATION_STILL_ID}`).replace(/\[data-cy(?![\w-])/g, `[${STILL_HOOK}`)}{${rule.style.cssText}}`;
		} else if (isConditionRule(rule)) {
			const inner = rulesFor(rule.cssRules, page);
			if (inner)
				css += `${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${inner}}`;
		} else {
			// Keyframes, font faces: small, and the still may use them.
			css += rule.cssText;
		}
	}
	return css;
};

const stillMarkup = (page: Element, withFrames: boolean) => {
	const clone = page.cloneNode(true);
	if (!(clone instanceof Element)) return '';
	// The app's own elements carry these ids and test hooks from its first frame.
	for (const element of [
		clone,
		...clone.querySelectorAll('[id],[data-cy]')
	]) {
		element.removeAttribute('id');
		const hook = element.getAttribute('data-cy');
		if (hook !== null) element.setAttribute(STILL_HOOK, hook);
		element.removeAttribute('data-cy');
	}
	// No typed value goes into storage, should a field ever be on this screen.
	for (const field of clone.querySelectorAll('input, textarea')) {
		field.removeAttribute('value');
		field.textContent = '';
	}
	const live = page.querySelectorAll('canvas');
	clone.querySelectorAll('canvas').forEach((canvas, index) => {
		let frame = '';
		try {
			if (withFrames) frame = live[index].toDataURL();
		} catch {
			// A tainted canvas has no frame to give.
		}
		if (!frame?.startsWith('data:image/')) {
			canvas.remove();
			return;
		}
		const image = document.createElement('img');
		for (const { name, value } of Array.from(canvas.attributes))
			image.setAttribute(name, value);
		image.alt = '';
		image.src = frame;
		canvas.replaceWith(image);
	});
	return clone.outerHTML;
};

/** Right before the document load that follows registering. */
export const persistRegistrationHandoverStill = () => {
	const page = document.querySelector('.app__container');
	if (!page) return;
	const { body, documentElement } = document;
	const css =
		Array.from(document.styleSheets)
			.map((sheet) => {
				try {
					return rulesFor(sheet.cssRules, page);
				} catch {
					return ''; // a cross-origin sheet
				}
			})
			.join('') +
		/* The page's entrance animations are over: started again, the
		   heading would fade in a second time. Endless ones go on. */
		`#${REGISTRATION_STILL_ID} *,#${REGISTRATION_STILL_ID} ::before,#${REGISTRATION_STILL_ID} ::after{animation-delay:-60s!important}`;
	const attributes = Object.fromEntries(
		Array.from(body.attributes)
			.filter(({ name }) => name === 'class' || name.startsWith('data-'))
			.map(({ name, value }) => [name, value])
	);
	// The tenant's colours sit on <html>, a dark scheme's on <body>.
	const style =
		Array.from(documentElement.style)
			.filter((name) => name.startsWith('--'))
			.map(
				(name) =>
					`${name}:${documentElement.style.getPropertyValue(name)};`
			)
			.join('') + body.style.cssText;
	const save = (withFrames: boolean) =>
		sessionStorage.setItem(
			REGISTRATION_STILL_STORAGE_KEY,
			JSON.stringify({
				at: Date.now(),
				html: stillMarkup(page, withFrames),
				css,
				attributes,
				style
			})
		);
	try {
		save(true);
	} catch {
		try {
			save(false); // over quota with the canvas frames
		} catch {
			// The load then shows the empty page it always did.
		}
	}
};

/** The app's waiting room is on screen: the still has done its job. */
export const removeRegistrationHandoverStill = () => {
	const still = document.getElementById(REGISTRATION_STILL_ID);
	document.getElementById(STYLE_ID)?.remove();
	if (!still) return;
	still.remove();
	/* The waiting room taking over is the one the still showed: its entrance
	   animations would fade the heading in a second time. */
	const page = document.querySelector('.app__container');
	// jsdom has no Web Animations.
	for (const animation of page?.getAnimations?.({ subtree: true }) ?? []) {
		if (animation.effect?.getComputedTiming().endTime !== Infinity)
			animation.finish();
	}
};
