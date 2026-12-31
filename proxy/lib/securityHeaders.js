/**
 * Browser headers for the app. Keep the inline bootstrap scripts in app.html
 * working while restricting event attributes, embedded objects and base URLs.
 *
 * Only /theme-demo may be framed from another origin: the admin's Theme Builder
 * previews it there (ORISO-Admin#907). Its origins are opt-in, so a missing or
 * wrong setting means same-origin only.
 */

// Scheme, host and port only: no wildcard, path, quote or ";" reaches the header.
const ORIGIN = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/;

const parseOrigins = (setting = '') => {
	const values = setting.split(/[\s,]+/).filter(Boolean);
	const origins = values.filter((value) => ORIGIN.test(value));
	if (origins.length < values.length) {
		console.warn(
			`FRONTEND_THEME_PREVIEW_ORIGINS: ignored ${values.length - origins.length} value(s) that are not an exact http(s) origin.`
		);
	}
	return origins;
};

const securityHeaders = (previewOriginsSetting) => {
	const previewOrigins = parseOrigins(previewOriginsSetting);

	return (req, res, next) => {
		// Mirrors isThemePreviewRoute in src/utils/theme/applyTenantTheme.ts.
		const origins = /^\/theme-demo\/*$/.test(req.path)
			? previewOrigins
			: [];

		res.setHeader(
			'Content-Security-Policy',
			[
				"base-uri 'self'",
				"object-src 'none'",
				"script-src-attr 'none'",
				['frame-ancestors', "'self'", ...origins].join(' ')
			].join('; ')
		);
		// X-Frame-Options cannot name other origins.
		if (origins.length === 0) {
			res.setHeader('X-Frame-Options', 'SAMEORIGIN');
		}
		res.setHeader('X-Content-Type-Options', 'nosniff');
		// Match the app.html fallback from the first response, including invite links.
		res.setHeader('Referrer-Policy', 'same-origin');
		next();
	};
};

module.exports = { securityHeaders };
