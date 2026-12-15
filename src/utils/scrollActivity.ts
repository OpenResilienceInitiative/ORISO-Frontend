// Scroll does not bubble. Capture also covers dialogs mounted outside the app root.
export function installScrollActivity(doc: Document) {
	const timers = new Map<HTMLElement, number>();
	const markScrolling = (event: Event) => {
		// Viewport scrolling fires on Document, but the root element paints its scrollbar.
		const target =
			event.target === doc ? doc.documentElement : event.target;
		if (!(target instanceof HTMLElement)) return;
		const previous = timers.get(target);
		if (previous === undefined) {
			target.setAttribute('data-oriso-scrolling', '');
		} else {
			window.clearTimeout(previous);
		}
		timers.set(
			target,
			window.setTimeout(() => {
				target.removeAttribute('data-oriso-scrolling');
				timers.delete(target);
			}, 800)
		);
	};

	doc.addEventListener('scroll', markScrolling, true);
	return () => {
		doc.removeEventListener('scroll', markScrolling, true);
		timers.forEach((timer, element) => {
			window.clearTimeout(timer);
			element.removeAttribute('data-oriso-scrolling');
		});
		timers.clear();
	};
}
