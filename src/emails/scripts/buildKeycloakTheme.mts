import { assertAppLocaleCoverage } from './appLocaleCoverage';
/**
 * Emits the Keycloak e-mail theme from the design system.
 *
 *   npm run emails:keycloak
 *
 * Keycloak is the one consumer that cannot take the generated templates as they
 * are, for two reasons:
 *
 *  1. It resolves copy through its own message bundle
 *     (`messages_<lang>.properties`) and picks the language itself. A template
 *     with the German copy baked in would need a second template for English,
 *     and Keycloak has no mechanism to choose between them.
 *  2. It supplies its own model variables — `otp`, `ttl`, `link`,
 *     `linkExpiration` — rather than the placeholder names the rest of the
 *     platform uses.
 *
 * So this emits the *skeleton* from the kit and the *copy* into Keycloak's
 * bundle: one source of truth for both, and Keycloak's locale switching still
 * works. The alternative — hand-writing the FTL to look like the design system
 * — is what produced the four different skeletons this epic exists to remove.
 *
 * Output: `src/emails/dist/keycloak/email/{html,text,messages}` — the exact
 * shape of a Keycloak theme's email directory, so it can be copied in whole.
 */

import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	EMAIL_CONTENT,
	EMAIL_LANGUAGE_LOCALES,
	EMAIL_LOCALE_LANG,
	EMAIL_LOCALE_RELEASE,
	EmailId,
	EmailLocale
} from '../index';
import {
	EmailContent,
	renderEmailHtml,
	renderEmailText
} from '../kit/emailTemplate';
import {
	emailLogoCell,
	emailLogoCellFallbackCss,
	emailLogoLockup
} from '../kit/emailAtoms';
import {
	emailColor,
	emailDefaultBrand,
	emailRadius
} from '../kit/emailTokens';
import {
	APP_BASE_URL_ENV,
	KEYCLOAK_LINK_PATHS,
	LOGO_URL_ENV,
	TENANT_LOGO_PATH,
	findHardcodedUrls,
	keycloakLinkProperties,
	keycloakLogoProperty
} from '../kit/keycloakThemeLinks';
import { assertKeycloakMessageParity } from './keycloakMessageParity';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '../dist/keycloak/email');

/**
 * Brand values and legal links become theme properties.
 *
 * An operator has to be able to set brand values without editing a generated
 * file, and `${properties.x}` reading from `theme.properties` is Keycloak's own
 * mechanism for exactly that. The logo is the exception: it is the recipient's
 * Träger logo where there is one (see `logoHeader`), and otherwise the platform
 * logo from the container's `ORISO_LOGO_URL`.
 *
 * Links are not brand values: they point at this environment's app, so they
 * come from the container's `ORISO_APP_BASE_URL` (see keycloakThemeLinks). A
 * host written here would be every environment's host (ORISO-Helm#366).
 */
const themeDefaults: Record<string, string> = {
	orisoOrgAddress: '',
	orisoContactLine: '',
	// Neutral installation default (ADR-026, TenantService#328 decision 1): a
	// mail whose Träger and platform have no usable colour is black, not the
	// colour of whichever Träger the design was first drawn for.
	orisoPrimaryColor: '#000000',
	orisoAccentColor: '#000000'
};

/**
 * Brand colour keys Keycloak fills per recipient.
 *
 * ORISO-Keycloak's `OrisoEmailTemplateProvider` (the default e-mail template
 * provider, so the OTP mail *and* Keycloak's own flows such as password reset)
 * puts the recipient's usable Träger colour — else the platform's — into the
 * model as `orisoBrandColor`, and the button label colour derived from it as
 * `orisoBrandLabelColor` (ORISO-UserService#1809). Without them the theme
 * defaults apply.
 */
const BRAND_COLOR_KEYS = new Set(['orisoPrimaryColor', 'orisoAccentColor']);
const BRAND_LABEL_DEFAULT = emailColor.onPrimary;

const requiredThemeProperties: Record<string, string> = {
	orisoPlatformName: '${env.EMAIL_BRANDING_NAME}',
	orisoOrgName: '${env.EMAIL_LEGAL_ORGANISATION_NAME}'
};

const themeProperty = (placeholder: string) =>
	`oriso${placeholder.charAt(0).toUpperCase()}${placeholder.slice(1)}`;

/**
 * A theme-property lookup with defaults only for optional visual values.
 *
 * `theme.properties` is an *override*, not a requirement: the Helm chart mounts
 * `email/{html,messages,text}` and no theme.properties at all, so a template
 * that depended on it would render a button with an empty `background-color` —
 * that is, no button. The parentheses matter too: `${properties.x!''}` defaults
 * only the last step and dies if `properties` itself is missing.
 *
 * Links and installation names have no fallback: missing configuration must
 * fail the render rather than emit a wrong URL or legal identity.
 */
const themeLookup = (placeholder: string): string => {
	const key = themeProperty(placeholder);
	if (key in KEYCLOAK_LINK_PATHS) {
		return `properties.${key}`;
	}
	if (key in requiredThemeProperties) {
		return `properties.${key}`;
	}
	const fallback = (themeDefaults[key] ?? '').replace(/'/g, "\\'");
	const lookup = `(properties.${key})!'${fallback}'`;
	return BRAND_COLOR_KEYS.has(key) ? `(orisoBrandColor)!(${lookup})` : lookup;
};

/**
 * The button label follows the brand colour too: white on a dark fill, a dark
 * tone on a light one (e.g. a yellow Träger), as `orisoBrandLabelColor`.
 *
 * The kit draws the label in the fixed `emailColor.onPrimary`; only Keycloak
 * knows the fill per recipient, so only this build swaps it, and it fails if
 * the kit's button no longer matches.
 */
const BUTTON_LABEL_STYLE = `color:${emailColor.onPrimary};text-decoration:none;border-radius:${emailRadius.pill}px;`;
const withBrandLabel = (html: string, buttons: number): string => {
	const found = html.split(BUTTON_LABEL_STYLE).length - 1;
	if (found !== buttons) {
		throw new Error(
			`Keycloak theme: expected ${buttons} button label(s) styled ` +
				`"${BUTTON_LABEL_STYLE}", found ${found}; update withBrandLabel.`
		);
	}
	return html
		.split(BUTTON_LABEL_STYLE)
		.join(
			`color:\${(orisoBrandLabelColor)!'${BRAND_LABEL_DEFAULT}'};text-decoration:none;border-radius:${emailRadius.pill}px;`
		);
};

/** Which mails Keycloak sends, and what it calls the values they need. */
const TEMPLATES: {
	id: EmailId;
	file: string;
	/** Prefix for this template's message keys. */
	name: string;
	/**
	 * The key the *sender* looks up for the subject. Not ours to choose: the
	 * vendored OTP SPI calls `send("emailSubject", …)` and Keycloak's own reset
	 * flow uses `passwordResetSubject`. Renaming either loses the subject line.
	 */
	subjectKey: string;
	/** `{{kit placeholder}}` → FreeMarker expression Keycloak provides. */
	variables: Record<string, string>;
	/** Drop the call to action — see `einmalcode` below. */
	dropCta?: boolean;
}[] = [
	{
		id: 'einmalcode',
		file: 'otp-email',
		name: 'orisoOtp',
		subjectKey: 'emailSubject',
		// No button: the recipient is already in the window that asked for the
		// code, and a link back to the login screen would compete with the flow
		// they are halfway through.
		dropCta: true,
		variables: {
			otpCode: '${otp}',
			// Keycloak passes the code's lifetime in minutes as `ttl`.
			expiryMinutes: '${ttl}'
		}
	},
	{
		id: 'passwort-zuruecksetzen',
		file: 'password-reset',
		name: 'orisoReset',
		subjectKey: 'passwordResetSubject',
		variables: {
			resetUrl: '${link}',
			expiryHours: '${linkExpirationFormatter(linkExpiration)}'
		}
	}
];

/**
 * The message key for each string of the content model.
 *
 * Namespaced per template: Keycloak resolves one bundle for the whole theme, so
 * unprefixed keys would let the second template silently overwrite the first.
 */
const keysFor = (name: string, subjectKey: string) => ({
	subject: subjectKey,
	headline: `${name}Headline`,
	paragraph: (index: number) => `${name}Body${index + 1}`,
	panelLabel: (index: number) => `${name}PanelLabel${index + 1}`,
	codeLabel: `${name}CodeLabel`,
	ctaLabel: `${name}CtaLabel`,
	footnote: `${name}Footnote`,
	assurance: `${name}Assurance`,
	offeredBy: `${name}OfferedBy`,
	footerLink: (index: number) => `${name}FooterLink${index + 1}`,
	automatedNote: `${name}AutomatedNote`
});

type Keys = ReturnType<typeof keysFor>;

/** A sentinel the renderer will escape-safely carry through to the output. */
const marker = (key: string) => `@@${key}@@`;

/**
 * The content model with every human string swapped for a marker.
 *
 * Rendering *this* gives the skeleton; the real content gives the properties
 * files. Both come from the same object, so a copy change lands in both.
 */
const keyed = (
	content: EmailContent,
	KEYS: Keys,
	dropCta: boolean
): EmailContent => ({
	subject: marker(KEYS.subject),
	preheader: '',
	headline: marker(KEYS.headline),
	paragraphs: content.paragraphs.map((_, i) => marker(KEYS.paragraph(i))),
	panel: content.panel?.map((row, i) => ({
		label: marker(KEYS.panelLabel(i)),
		value: row.value
	})),
	code: content.code
		? { label: marker(KEYS.codeLabel), value: content.code.value }
		: undefined,
	cta:
		content.cta && !dropCta
			? { label: marker(KEYS.ctaLabel), href: content.cta.href }
			: undefined,
	footnote: content.footnote ? marker(KEYS.footnote) : undefined,
	assurance: marker(KEYS.assurance),
	footer: {
		offeredBy: marker(KEYS.offeredBy),
		links: content.footer.links.map((link, i) => ({
			label: marker(KEYS.footerLink(i)),
			href: link.href
		})),
		automatedNote: marker(KEYS.automatedNote)
	}
});

/** Every message key with its value, for one locale. */
const messages = (
	content: EmailContent,
	KEYS: Keys,
	dropCta: boolean
): Record<string, string> => {
	const out: Record<string, string> = {
		[KEYS.subject]: content.subject,
		[KEYS.headline]: content.headline,
		[KEYS.assurance]: content.assurance,
		[KEYS.offeredBy]: content.footer.offeredBy,
		[KEYS.automatedNote]: content.footer.automatedNote
	};
	content.paragraphs.forEach((text, i) => {
		out[KEYS.paragraph(i)] = text;
	});
	content.panel?.forEach((row, i) => {
		out[KEYS.panelLabel(i)] = row.label;
	});
	if (content.code) {
		out[KEYS.codeLabel] = content.code.label;
	}
	if (content.cta && !dropCta) {
		out[KEYS.ctaLabel] = content.cta.label;
	}
	if (content.footnote) {
		out[KEYS.footnote] = content.footnote;
	}
	content.footer.links.forEach((link, i) => {
		out[KEYS.footerLink(i)] = link.label;
	});
	return out;
};

/**
 * The header: the logo beside the brand name. The logo is the recipient's
 * Träger logo, else the platform logo, else absent, and the name stands alone.
 *
 * Keycloak hands every template the recipient as `user`; `user.attributes`
 * holds the first value of each user attribute, among them UserService's
 * `tenantId`. Only a positive integer counts: 0 is the platform tenant and
 * anything else must not reach a URL. Mail clients block `data:` images, so
 * the logo is always an absolute URL, and only one beneath the HTTPS app
 * origin — a foreign host would learn who opened the mail and when. Whether
 * the image then loads is up to TenantService; the name is already there, so
 * the logo is decorative (`alt=""`) and a failed one leaves nothing behind.
 */
const logoHeader = (): string => {
	const app = 'properties.orisoAppUrl';
	const platformLogo = `(${themeLookup('logoUrl')})`;
	const resolve =
		"<#assign orisoLogoSrc = ''>" +
		`<#if (${app})?starts_with("https://")>` +
		'<#if ((user.attributes.tenantId)!\'\')?matches("[1-9][0-9]{0,18}")>' +
		`<#assign orisoLogoSrc = ${app} + ${TENANT_LOGO_PATH(
			'user.attributes.tenantId'
		)}>` +
		`<#elseif ${platformLogo}?starts_with(${app} + "/")>` +
		`<#assign orisoLogoSrc = ${platformLogo}>` +
		'</#if></#if>';
	const cell = emailLogoCell({
		...emailDefaultBrand,
		// eslint-disable-next-line no-template-curly-in-string -- FreeMarker, not JS
		logoUrl: '${orisoLogoSrc}'
	});
	return (
		resolve +
		emailLogoLockup(emailDefaultBrand)
			.split(emailLogoCell(emailDefaultBrand))
			.join(`<#if orisoLogoSrc?has_content>${cell}</#if>`)
	);
};

const withLogoHeader = (html: string): string => {
	const lockup = emailLogoLockup(emailDefaultBrand);
	const headEnd = '</style>\n</head>';
	if (!html.includes(lockup) || !html.includes(headEnd)) {
		throw new Error(
			'Keycloak theme: the kit no longer renders the logo lockup or the head ' +
				'<style> this build rewrites; update logoHeader.'
		);
	}
	return html
		.split(lockup)
		.join(logoHeader())
		.replace(headEnd, `  ${emailLogoCellFallbackCss()}\n${headEnd}`);
};

/** Turns kit placeholders and copy markers into what Keycloak understands. */
const finish = (
	source: string,
	variables: Record<string, string>,
	messageArgs: Record<string, string[]>,
	freemarkerEscape: boolean
): string => {
	let out = source;
	if (freemarkerEscape) {
		out = withLogoHeader(out);
	}

	// Kit placeholder → the expression Keycloak actually provides.
	for (const [placeholder, expression] of Object.entries(variables)) {
		out = out.split(`{{${placeholder}}}`).join(expression);
	}

	// Everything still in `{{…}}` is a brand value or a legal link, which an
	// operator sets in theme.properties.
	out = out.replace(
		/\{\{\s*([\w.]+)\s*\}\}/g,
		(_, placeholder: string) => `\${${themeLookup(placeholder)}}`
	);

	// Marker → message lookup, carrying whatever theme properties that string
	// interpolates. The bundle's markup is trusted; configured names are escaped.
	out = out.replace(/@@([A-Za-z0-9]+)@@/g, (_, key: string) => {
		const args = (messageArgs[key] ?? [])
			.map((expression) => {
				// Message bundle markup is trusted, but configured names are not.
				// Escape them before the complete message is inserted as HTML.
				const brandName = Object.keys(requiredThemeProperties).some(
					(property) => expression === `properties.${property}`
				);
				return `, ${freemarkerEscape && brandName ? `${expression}?esc?markup_string` : expression}`;
			})
			.join('');
		const call = `msg("${key}"${args})`;
		return freemarkerEscape ? `\${${call}?no_esc}` : `\${${call}}`;
	});

	return out;
};

/**
 * Splits a copy string into a MessageFormat pattern and the theme properties it
 * needs as arguments.
 *
 * A `.properties` value cannot reference `${properties.x}`, so
 * "{{platformName}} ist ein Angebot von {{orgName}}." becomes the pattern
 * "{0} ist ein Angebot von {1}." plus the two property names, and the template
 * calls `msg(key, properties.orisoPlatformName, properties.orisoOrgName)`.
 */
const toMessageFormat = (
	value: string,
	variables: Record<string, string>
): { pattern: string; args: string[] } => {
	const args: string[] = [];
	// MessageFormat treats a single quote as an escape character, so any
	// apostrophe in the copy has to be doubled or the rest of the string
	// disappears.
	const pattern = value
		.replace(/'/g, "''")
		.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, placeholder: string) => {
			// A placeholder in a copy string is either a value Keycloak passes
			// in — `${otp}`, `${link}` — or a theme property. Getting this wrong
			// turns a link expiry into a blank.
			const expression =
				variables[placeholder] !== undefined
					? variables[placeholder].replace(/^\$\{(.*)\}$/, '$1')
					: themeLookup(placeholder);
			const existing = args.indexOf(expression);
			if (existing >= 0) {
				return `{${existing}}`;
			}
			args.push(expression);
			return `{${args.length - 1}}`;
		});
	return { pattern, args };
};

/** Escapes a value for a Java `.properties` file. */
const propertiesValue = (value: string): string =>
	value
		.replace(/\\/g, '\\\\')
		.replace(/\n/g, '\\n')
		.replace(/:/g, '\\:')
		.replace(/=/g, '\\=');

/** One bundle per App language. Review status is recorded in catalogue.json;
 * pending human language review does not suppress generated files. */
const KEYCLOAK_LOCALES: { locale: EmailLocale; lang: string }[] =
	EMAIL_LANGUAGE_LOCALES.map((locale) => ({
		locale,
		lang: EMAIL_LOCALE_LANG[locale]
	}));

const run = async () => {
	assertAppLocaleCoverage();
	await rm(outDir, { recursive: true, force: true });
	await mkdir(path.join(outDir, 'html'), { recursive: true });
	await mkdir(path.join(outDir, 'text'), { recursive: true });
	await mkdir(path.join(outDir, 'messages'), { recursive: true });

	const bundles: Record<string, Record<string, string>> = {};
	const messageArgs: Record<string, string[]> = {};
	const pending: {
		template: (typeof TEMPLATES)[number];
		skeleton: EmailContent;
		options: { brand: typeof emailDefaultBrand; lang: string };
	}[] = [];
	let written = 0;

	// The argument list per key comes from the German copy; the English copy
	// interpolates the same properties in the same order, and the build fails
	// below if it ever does not.

	for (const template of TEMPLATES) {
		// The skeleton is language-independent: the copy is looked up at render
		// time, so one file serves every locale Keycloak knows.
		const KEYS = keysFor(template.name, template.subjectKey);
		const sourceMessages = messages(
			EMAIL_CONTENT['de-sie'][template.id],
			KEYS,
			template.dropCta === true
		);
		const skeleton = keyed(
			EMAIL_CONTENT['de-sie'][template.id],
			KEYS,
			template.dropCta === true
		);
		const options = {
			brand: emailDefaultBrand,
			lang: '${locale.language}'
		};

		pending.push({ template, skeleton, options });

		for (const { locale, lang } of KEYCLOAK_LOCALES) {
			const raw = messages(
				EMAIL_CONTENT[locale][template.id],
				KEYS,
				template.dropCta === true
			);
			assertKeycloakMessageParity(
				sourceMessages,
				raw,
				locale,
				template.id
			);
			const converted: Record<string, string> = {};
			for (const [key, value] of Object.entries(raw)) {
				const { pattern, args } = toMessageFormat(
					value,
					template.variables
				);
				converted[key] = pattern;
				const known = messageArgs[key];
				if (known === undefined) {
					messageArgs[key] = args;
				} else if (known.join() !== args.join()) {
					throw new Error(
						`Keycloak bundle: "${key}" interpolates ` +
							`[${args.join(', ')}] in ${lang} but ` +
							`[${known.join(', ')}] elsewhere — the argument ` +
							'order has to match across locales.'
					);
				}
			}
			bundles[lang] = { ...bundles[lang], ...converted };
		}
	}

	for (const { template, skeleton, options } of pending) {
		await writeFile(
			path.join(outDir, 'html', `${template.file}.ftl`),
			// The output format has to be declared: `?no_esc` is a syntax error
			// unless FreeMarker knows it is producing markup, and whether the
			// surrounding Configuration sets one is not ours to assume.
			'<#ftl output_format="HTML">\n' +
				finish(
					withBrandLabel(
						renderEmailHtml(skeleton, options),
						skeleton.cta ? 1 : 0
					),
					template.variables,
					messageArgs,
					true
				),
			'utf8'
		);
		await writeFile(
			path.join(outDir, 'text', `${template.file}.ftl`),
			'<#ftl output_format="plainText">\n' +
				finish(
					// A fixed rule: the underline in the text part is sized from
					// the headline, and here the headline is a marker.
					renderEmailText(skeleton, options).replace(
						/^=+$/m,
						'='.repeat(40)
					),
					template.variables,
					messageArgs,
					false
				),
			'utf8'
		);
		written += 2;
	}

	for (const { lang, locale } of KEYCLOAK_LOCALES) {
		const body = Object.entries(bundles[lang])
			.map(([key, value]) => `${key}=${propertiesValue(value)}`)
			.join('\n');
		await writeFile(
			path.join(outDir, 'messages', `messages_${lang}.properties`),
			`# Generated from the ORISO e-mail design system — do not edit by hand.\n` +
				`# Run 'npm run emails:keycloak' in ORISO-Frontend after changing the copy.\n` +
				`# Human language review: ${EMAIL_LOCALE_RELEASE[locale]}.\n` +
				`${body}\n`,
			'utf8'
		);
		written += 1;
	}

	await writeFile(
		path.join(outDir, 'theme.properties'),
		'parent=base\n' +
			'# Generated from the ORISO e-mail design system — do not edit by hand.\n' +
			`locales=${KEYCLOAK_LOCALES.map(({ lang }) => lang).join(',')}\n` +
			`# Human language review pending: ${KEYCLOAK_LOCALES.filter(
				({ locale }) => EMAIL_LOCALE_RELEASE[locale] !== 'released'
			)
				.map(({ lang }) => lang)
				.join(', ')}.\n` +
			'# Required installation names; the image refuses to start without them.\n' +
			Object.entries(requiredThemeProperties)
				.map(([key, value]) => `${key}=${value}`)
				.join('\n') +
			'\n' +
			'# Optional brand defaults; an operator may override them in the image.\n' +
			Object.entries(themeDefaults)
				.map(([key, value]) => `${key}=${value}`)
				.join('\n') +
			'\n' +
			`# Platform logo for recipients without a Träger; empty means none.\n` +
			`# Keycloak substitutes \${env.${LOGO_URL_ENV}:} from the container environment.\n` +
			Object.entries(keycloakLogoProperty())
				.map(([key, value]) => `${key}=${value}`)
				.join('\n') +
			'\n' +
			`# Links: Keycloak substitutes \${env.${APP_BASE_URL_ENV}} from the container\n` +
			'# environment. No default on purpose; the image refuses to start without it.\n' +
			Object.entries(keycloakLinkProperties())
				.map(([key, value]) => `${key}=${value}`)
				.join('\n') +
			'\n',
		'utf8'
	);
	written += 1;

	// Last line of defence for the rule above: a host or URL default in the
	// output fails the build instead of shipping to every environment.
	const outputFiles = ['theme.properties'].concat(
		...(await Promise.all(
			['html', 'text', 'messages'].map(async (dir) =>
				(await readdir(path.join(outDir, dir))).map((name) =>
					path.join(dir, name)
				)
			)
		))
	);
	const violations = findHardcodedUrls(
		await Promise.all(
			outputFiles.map(async (name) => ({
				name,
				content: await readFile(path.join(outDir, name), 'utf8')
			}))
		)
	);
	if (violations.length > 0) {
		throw new Error(
			'Keycloak theme: generated output names the production host or a literal URL ' +
				`(${violations.join(', ')}). Links must derive from ` +
				`${APP_BASE_URL_ENV}.`
		);
	}

	// eslint-disable-next-line no-console
	console.log(
		`emails: wrote ${written} Keycloak theme files to ${path.relative(
			process.cwd(),
			outDir
		)}`
	);
};

run().catch((error) => {
	// eslint-disable-next-line no-console
	console.error(error);
	process.exitCode = 1;
});
