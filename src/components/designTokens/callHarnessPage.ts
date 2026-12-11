/**
 * Whether a fetched page is one of ORISO-ElementCall's proof pages
 * (`harness/*.html`) and not the dev server's fallback for a missing file,
 * which answers 200 as well. Every proof page's title starts with "ORISO";
 * "visual proof" is not on all of them (the call glass page says "every
 * surface, every look"), so it is no marker.
 */
export const isCallProofPage = (html: string): boolean =>
	/<title>\s*ORISO\b/i.test(html);
