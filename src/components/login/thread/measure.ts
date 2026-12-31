/** What the thread and the page picture both read from computed styles. */
export const px = (value: string) => parseFloat(value) || 0;

export const tenth = (value: number) => Math.round(value * 10) / 10;

export const painted = (color: string) =>
	!!color &&
	color !== 'transparent' &&
	!/^rgba\(.*,\s*0\)$/.test(color) &&
	!/\/\s*0\)$/.test(color);

/** A fieldset draws its top line through the middle of its legend. */
export const legendLead = (fieldset: Element) =>
	(fieldset.querySelector('legend')?.getBoundingClientRect().height ?? 0) / 2;
