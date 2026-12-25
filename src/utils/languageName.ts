/**
 * A language code as a reader of `uiLang` names it ("en" → "Englisch"), or the
 * bare code where the browser cannot name it.
 *
 * `Intl.DisplayNames` keeps this out of the catalogues: naming every authored
 * language in every UI language by hand would go stale the first time a Träger
 * writes in one nobody listed.
 */
export const languageName = (code: string, uiLang?: string): string => {
	try {
		// "de@informal" is the app's informal German, no locale Intl knows.
		const locale = (uiLang || 'de').split('@')[0] || 'de';
		const name = new Intl.DisplayNames([locale], {
			type: 'language'
		}).of(code);
		// "anglais", "английский": a label starts with a capital.
		return name ? name.charAt(0).toLocaleUpperCase() + name.slice(1) : code;
	} catch {
		return code;
	}
};
