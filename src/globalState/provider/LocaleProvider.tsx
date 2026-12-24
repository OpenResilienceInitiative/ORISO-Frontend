import * as React from 'react';
import { useContext, useEffect, useMemo, useState } from 'react';
import i18n, { FALLBACK_LNG, init } from '../../i18n';
import { InformalContext } from './InformalProvider';
import { useAppConfig } from '../../hooks/useAppConfig';
import { setValueInCookie } from '../../components/sessionCookie/accessSessionCookie';
import { useTenant } from './TenantProvider';
import useTenantTheming from '../../utils/useTenantTheming';
import { LocaleContext, TLocaleContext } from '../context/LocaleContext';
import { tenantLanguages } from '../../utils/tenantLanguages';

/**
 * Legacy key (#2654). It was written on every load, so it holds whatever
 * language was last active in this browser — picked by a person, an E2E run
 * or an agent — and must no longer override the browser language. It is
 * neither read nor written any more and is removed on load.
 */
export const STORAGE_KEY_LOCALE = 'locale';
/** A language the person picked explicitly; survives reloads (#2654). */
export const STORAGE_KEY_LOCALE_CHOICE = 'localeChoice';
// #1844: a language the person picked in a switcher during this tab session,
// as opposed to one detected from the browser.
const STORAGE_KEY_LOCALE_CHOSEN = 'localeChosen';

/**
 * Records an explicit language pick (switcher or profile setting). Only an
 * explicit pick is remembered; a plain load never persists a language.
 */
export const markLocaleChosen = (locale: string) => {
	try {
		sessionStorage.setItem(STORAGE_KEY_LOCALE_CHOSEN, locale);
		localStorage.setItem(STORAGE_KEY_LOCALE_CHOICE, locale);
	} catch {
		// Storage can be blocked; the choice then only lasts for this screen.
	}
};

export const getChosenLocale = (): string | null => {
	try {
		return sessionStorage.getItem(STORAGE_KEY_LOCALE_CHOSEN);
	} catch {
		return null;
	}
};

const getRememberedLocale = (): string | null => {
	try {
		return localStorage.getItem(STORAGE_KEY_LOCALE_CHOICE);
	} catch {
		return null;
	}
};

const dropLegacyLocale = () => {
	try {
		localStorage.removeItem(STORAGE_KEY_LOCALE);
	} catch {
		// Nothing to clean up when storage is blocked.
	}
};

/**
 * The first entry of the browser's language list the app offers, in the
 * person's order. i18next's own detection prefers an exact code match
 * anywhere in the list over a language-only match, so for "de-DE, en-US, ru"
 * it settles on "ru" (#2654).
 */
const detectBrowserLocale = (supported: string[]): string | null => {
	const offered = supported.filter((lng) => !lng.includes('@'));
	const browser =
		typeof navigator === 'undefined'
			? []
			: navigator.languages?.length
				? navigator.languages
				: [navigator.language];
	for (const code of browser) {
		if (!code) continue;
		const lower = code.toLowerCase();
		const match =
			offered.find((lng) => lng.toLowerCase() === lower) ??
			offered.find((lng) => lng.toLowerCase() === lower.split(/[-_]/)[0]);
		if (match) {
			return match;
		}
	}
	return null;
};

/**
 * The language to show after (re-)initialisation, in this order:
 * the one already active (a tenant switch keeps it), an explicit pick,
 * the first offered browser language, what i18next settled on, the fallback.
 */
const pickLocale = (
	current: string | null,
	supported: string[],
	detected: string | undefined
): string => {
	if (current && supported.includes(current)) {
		return current;
	}
	const remembered = getRememberedLocale();
	if (remembered && supported.includes(remembered)) {
		return remembered;
	}
	return detectedLocale(supported, detected);
};

/** What the app shows when nobody has picked a language. */
const detectedLocale = (
	supported: string[],
	detected: string | undefined
): string => {
	const browser = detectBrowserLocale(supported);
	if (browser) {
		return browser;
	}
	// i18n.language carries the informal suffix once a variant was applied.
	const settled = [detected?.split('@')[0], FALLBACK_LNG].find(
		(lng) => lng && supported.includes(lng)
	);
	// A Träger without German: its first language (#1257).
	return settled ?? supported[0] ?? FALLBACK_LNG;
};

/**
 * `init` reconfigures the shared i18n singleton. A tenant switch can start a
 * second initialisation while the first is pending, and the singleton keeps
 * whichever finished last — so the calls are queued: the newest one is always
 * the last to touch it.
 */
let i18nInitQueue: Promise<unknown> = Promise.resolve();

const queueI18nInit = (
	...args: Parameters<typeof init>
): ReturnType<typeof init> => {
	const run = i18nInitQueue.then(() => init(...args));
	i18nInitQueue = run.catch(() => undefined);
	return run;
};

export function LocaleProvider(props) {
	const settings = useAppConfig();
	const isLoading = useTenantTheming({ ownsPalette: false });
	const tenant = useTenant();
	const [initialized, setInitialized] = useState(false);
	// Which tenant language set the current list was built from. Signing in
	// swaps the tenant inside this provider, and the list has to follow —
	// otherwise a counsellor keeps the languages of the login screen's tenant.
	const [appliedLanguages, setAppliedLanguages] = useState<string | null>(
		null
	);
	const [initLocale, setInitLocale] = useState(null);
	const { informal } = useContext(InformalContext);
	const [locales, setLocales] = useState([]);
	const [locale, setLocale] = useState<string | null>(null);
	const localeRef = React.useRef<string | null>(null);
	localeRef.current = locale;

	// "No list" and an empty list are different answers (#1257).
	const activeLanguagesKey = JSON.stringify(
		tenant?.settings?.activeLanguages ?? null
	);

	useEffect(() => {
		// If using the tenant service we should load first the tenant because we need the
		// active languages from the server to apply it on loading
		if (settings.useTenantService && isLoading) {
			return;
		}
		if (initialized && appliedLanguages === activeLanguagesKey) {
			return;
		}

		// A tenant switch supersedes a pending initialisation: its answer
		// describes the previous Träger's languages and must not be committed.
		let isCurrent = true;

		const offered = tenantLanguages(
			tenant?.settings?.activeLanguages,
			FALLBACK_LNG
		);

		queueI18nInit(
			{
				...settings.i18n,
				// German stays loaded as i18next's fallback for missing
				// keys, also where the Träger does not offer it.
				...(offered && {
					supportedLngs: [...new Set([...offered, FALLBACK_LNG])]
				})
			},
			settings.translation
		)
			.then((resolved) => {
				if (!isCurrent) {
					return;
				}
				// Weblate may report further languages; the Träger's list
				// still decides what is offered (#1257).
				const supportedLanguages = offered
					? resolved.filter((lng) => offered.includes(lng))
					: resolved;
				setLocales(supportedLanguages);
				setAppliedLanguages(activeLanguagesKey);
				// What the browser alone would show; Login compares against it
				// to tell a picked language from a detected one (#1844).
				setInitLocale(
					detectedLocale(supportedLanguages, i18n.language)
				);
				dropLegacyLocale();
				const locale = pickLocale(
					localeRef.current,
					supportedLanguages,
					i18n.language
				);

				setValueInCookie('lang', locale);
				setLocale(locale);
				setInitialized(true);
			})
			// A rejected initialisation must not leave the previous Träger's
			// language list standing: the counsellor would be offered
			// languages that belong to someone else's Träger. Fall back to
			// what the app itself is configured for, which is the most this
			// can honestly claim when the tenant's own list never loaded.
			.catch(() => {
				if (!isCurrent) {
					return;
				}
				// i18next types supportedLngs as `false | readonly string[]`.
				const configured = settings.i18n?.supportedLngs;
				const fallbackLanguages = (
					Array.isArray(configured) ? configured : [FALLBACK_LNG]
				).filter((lng: string) => lng.indexOf('@informal') < 0);
				setLocales(fallbackLanguages);
				setAppliedLanguages(activeLanguagesKey);
				setInitialized(true);
			});

		return () => {
			isCurrent = false;
		};
		// activeLanguagesKey is the stable derivation of the tenant's language
		// array; depending on the array itself would re-init on every new
		// object identity.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		activeLanguagesKey,
		appliedLanguages,
		initialized,
		isLoading,
		settings.i18n,
		settings.translation,
		settings.useTenantService
	]);

	const languagesReady =
		initialized &&
		(!settings.useTenantService ||
			(!isLoading && appliedLanguages === activeLanguagesKey));

	const selectableLocales = useMemo(() => {
		return languagesReady
			? locales.filter((lng) => lng.indexOf('@informal') < 0)
			: [];
	}, [languagesReady, locales]);

	useEffect(() => {
		if (!languagesReady) {
			return;
		}

		if (locale) {
			let lngCode = `${locale}${informal ? '@informal' : ''}`;
			if (!locales.includes(lngCode)) {
				// If language is x@informal try if only x exists
				lngCode = locale;
				if (!locales.includes(lngCode)) {
					// else fallback to default lng
					lngCode = FALLBACK_LNG;
				}
			}
			i18n.changeLanguage(lngCode);
			// Deliberately not persisted: only an explicit pick is remembered
			// (markLocaleChosen), otherwise the browser language decides.
			document.documentElement.lang = locale;
			setValueInCookie('lang', locale);
		}
	}, [locale, informal, locales, languagesReady]);

	const handleOnSetLocale = React.useCallback(
		(lng) => {
			if (languagesReady && locales?.includes?.(lng)) {
				setLocale(lng);
			}
		},
		[languagesReady, locales]
	);

	// Only the initial load blocks mounting. During sign-in the router and
	// in-flight registration callback must survive tenant resolution (#1475).
	// Withhold stale language choices instead of unmounting the whole app.
	if (!initialized) {
		return null;
	}

	return (
		<LocaleContext.Provider
			value={{
				locale,
				initLocale,
				setLocale: handleOnSetLocale,
				locales: languagesReady ? locales : [],
				selectableLocales
			}}
		>
			{props.children}
		</LocaleContext.Provider>
	);
}

export const useLocaleData = (): TLocaleContext => {
	return useContext(LocaleContext) || ({} as TLocaleContext);
};
