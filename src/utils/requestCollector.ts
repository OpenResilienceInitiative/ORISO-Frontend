import { v4 as uuidv4 } from 'uuid';
import { appConfig } from './appConfig';
const requests: RequestLog[] = [];

export const REQUEST_LOGS_LIMIT = 10;
export const REQUEST_COLLECTOR_EVENT = 'requestCollector';

// Both the DevToolbar and error reports use these URLs.
const SECRET_QUERY_KEYS = new Set([
	'invitetoken',
	'roomid',
	'roomids',
	'roomids[]'
]);
/* #1684: an invite id is `<group>.<token>`; the group number may stay. Old
   links carry it in the query (`gcid`), new ones in the fragment (`gc`). */
const INVITE_ID_QUERY_KEYS = new Set(['gcid']);
const INVITE_ID_FRAGMENT_KEYS = new Set(['gc']);

const decoded = (part: string) => {
	try {
		return decodeURIComponent(part.replace(/\+/g, ' '));
	} catch {
		return part;
	}
};

const decodedKey = (key: string) => decoded(key).toLowerCase();

const redactPair = (pair: string, inviteIdKeys: Set<string>) => {
	const [key] = pair.split('=', 1);
	const name = decodedKey(key);
	if (SECRET_QUERY_KEYS.has(name)) return `${key}=[redacted]`;
	if (!inviteIdKeys.has(name)) return pair;
	const value = decoded(pair.slice(key.length + 1));
	const dotAt = value.indexOf('.');
	return dotAt < 0
		? pair
		: `${key}=${encodeURIComponent(value.slice(0, dotAt))}.[redacted]`;
};

const redactPairs = (part: string, inviteIdKeys: Set<string>) =>
	part
		.split('&')
		.map((pair) => redactPair(pair, inviteIdKeys))
		.join('&');

/* Rewrites only the secret values; every other byte of the URL stays. */
const redactUrl = (url: string) => {
	const hashAt = url.indexOf('#');
	const beforeHash = hashAt < 0 ? url : url.slice(0, hashAt);
	const hash =
		hashAt < 0
			? ''
			: `#${redactPairs(url.slice(hashAt + 1), INVITE_ID_FRAGMENT_KEYS)}`;
	const queryAt = beforeHash.indexOf('?');
	if (queryAt < 0) return `${beforeHash}${hash}`;
	const query = redactPairs(
		beforeHash.slice(queryAt + 1),
		INVITE_ID_QUERY_KEYS
	);
	return `${beforeHash.slice(0, queryAt + 1)}${query}${hash}`;
};

export class RequestLog {
	uuid: string = uuidv4();
	start: Date = new Date();
	url: string;
	method: string;
	status?: number;
	end?: Date;
	duration?: number;
	timeout?: number;

	constructor(url: string, method: string, timeout?: number) {
		this.url = redactUrl(url);
		this.method = method;
		this.timeout = timeout;
		requestCollector.update(this);
	}

	finish(status) {
		this.status = status;
		const end = new Date();
		this.end = end;
		this.duration = end.getTime() - this.start.getTime();
		requestCollector.update(this);
	}
}

export const requestCollector = {
	update(reqLog: RequestLog) {
		const i = requests.findIndex((request) => request.uuid === reqLog.uuid);
		if (i < 0) {
			requests.push(reqLog);
		} else {
			requests.splice(i, 1, reqLog);
		}
		requests.splice(
			0,
			requests.length -
				(appConfig?.requestCollector?.limit || REQUEST_LOGS_LIMIT)
		);
		window.dispatchEvent(new Event(REQUEST_COLLECTOR_EVENT));
	},

	get() {
		return [...requests].reverse();
	}
};
