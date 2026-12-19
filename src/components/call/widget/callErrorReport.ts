import { type IWidgetApiRequestData } from 'matrix-widget-api';

import {
	apiPostError,
	ERROR_LEVEL_ERROR,
	ERROR_LEVEL_WARN,
	type TError
} from '../../../api/apiPostError';

/**
 * What Element Call tells the host when a call ends on its error page
 * (`org.oriso.call.error`, ORISO-ElementCall): its `ErrorCode` and
 * `ErrorCategory`, e.g. FAILED_TO_START_LIVEKIT / NETWORK_CONNECTIVITY.
 */
export interface CallErrorReport {
	code: string;
	category: string;
}

// Enum names only. Anything else (free text, ids, e-mail addresses) is
// rejected, so nothing personal can reach the logs through this path.
const ENUM_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;

// Categories where the cause sits on the person's own device (a denied
// microphone, an old browser), not in ORISO's infrastructure.
const DEVICE_CATEGORIES: ReadonlySet<string> = new Set([
	'CLIENT_CONFIGURATION'
]);

// The widget payload's field, as text when it is an enum name, else null.
// `String()` turns anything that is not text into something the pattern
// rejects or into the same enum name, so the result is always plain text;
// a value that cannot become text at all counts as missing.
const enumName = (
	data: IWidgetApiRequestData | undefined,
	field: 'code' | 'category'
): string | null => {
	try {
		const text = String(data?.[field] ?? '');
		return ENUM_NAME.test(text) ? text : null;
	} catch {
		// e.g. `{ toString: null }`, which survives postMessage.
		return null;
	}
};

/** Reads the widget's payload; null when there is no usable code. */
export const toCallErrorReport = (
	data: IWidgetApiRequestData | undefined
): CallErrorReport | null => {
	const code = enumName(data, 'code');
	if (!code) return null;
	return { code, category: enumName(data, 'category') ?? 'UNKNOWN' };
};

/**
 * Sends a failed call to the error intake (`/service/error-reports`), which
 * logs it for SigNoz (ORISO-Frontend#2926). Without this a call that could
 * not connect left no trace on the server: the person saw "contact your
 * server admin", and the logs showed nothing. Fire-and-forget, like every
 * error report.
 */
export const reportCallError = (
	data: IWidgetApiRequestData | undefined
): void => {
	const report = toCallErrorReport(data);
	if (!report) return;
	// SAFETY: a report without a stack; apiPostError reads only name,
	// message and level here, and a stack would show the host's code, not
	// the call's failure.
	const error = {
		name: 'CallError',
		message: `Call failed: code=${report.code} category=${report.category}`,
		level: DEVICE_CATEGORIES.has(report.category)
			? ERROR_LEVEL_WARN
			: ERROR_LEVEL_ERROR
	} as TError;
	void apiPostError(error);
};
