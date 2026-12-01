/**
 * CSS custom property on <html> with the practice tour card's rendered
 * height. On narrow screens the card sits at the bottom edge while a practice
 * dialog is open, and the dialog container keeps this much room free
 * (productTour.styles.scss), so the dialog never slides under the card.
 */
export const PRACTICE_CARD_BLOCK_SIZE = '--practice-card-block-size';

/** Publishes the card's height until the returned stop function runs. */
export const observePracticeCardBlockSize = (
	card: HTMLElement
): (() => void) => {
	const root = document.documentElement;
	const publish = () =>
		root.style.setProperty(
			PRACTICE_CARD_BLOCK_SIZE,
			`${Math.ceil(card.getBoundingClientRect().height)}px`
		);
	publish();
	const observer =
		typeof ResizeObserver === 'undefined'
			? null
			: new ResizeObserver(publish);
	observer?.observe(card);
	return () => {
		observer?.disconnect();
		root.style.removeProperty(PRACTICE_CARD_BLOCK_SIZE);
	};
};
