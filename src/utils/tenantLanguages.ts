/**
 * The languages a Träger lets the app offer (#1257), or null when the tenant
 * says nothing about languages and the app configuration applies.
 *
 * An empty list means German. The informal German catalogue is a variant of
 * German, so it comes and goes with `de`.
 */
export const tenantLanguages = (
	activeLanguages: readonly string[] | null | undefined,
	fallbackLng: string
): string[] | null => {
	if (!activeLanguages) {
		return null;
	}
	const chosen = activeLanguages.filter((lng) => !lng.includes('@'));
	const languages = [...new Set(chosen.length ? chosen : [fallbackLng])];
	return languages.includes('de') ? [...languages, 'de@informal'] : languages;
};
