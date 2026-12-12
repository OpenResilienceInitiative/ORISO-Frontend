import { describe, expect, it, vi } from 'vite-plus/test';
import {
	apiPostError,
	ERROR_LEVEL_ERROR,
	ERROR_LEVEL_FATAL,
	ERROR_LEVEL_WARN
} from './apiPostError';

vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
		error: 'https://users.oriso-dev.site/service/error-reports'
	}
}));

describe('apiPostError', () => {
	it('posts a frontend error report to the UserService error-reports endpoint', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(new Response(null, { status: 202 }));
		vi.stubGlobal('fetch', fetchMock);

		const error = {
			name: 'TypeError',
			message: 'Cannot read properties of undefined',
			stack: 'TypeError: ...\n  at Component.render',
			level: ERROR_LEVEL_FATAL,
			url: 'https://app.oriso-dev.site/chat',
			headers: { 'User-Agent': 'test-agent' }
		} as Parameters<typeof apiPostError>[0];

		await expect(apiPostError(error, undefined, 'corr-1')).resolves.toEqual(
			{}
		);

		expect(fetchMock).toHaveBeenCalledWith(
			'https://users.oriso-dev.site/service/error-reports',
			{
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					source: 'frontend',
					message: 'Cannot read properties of undefined',
					stack: 'TypeError: ...\n  at Component.render',
					url: 'https://app.oriso-dev.site/chat',
					userAgent: 'test-agent',
					correlationId: 'corr-1',
					severity: 'error'
				})
			}
		);
	});

	it('maps a WARN-level error to severity warn', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
		);

		const error = {
			name: 'Warning',
			message: 'a recoverable hiccup',
			level: ERROR_LEVEL_WARN,
			url: 'https://app.oriso-dev.site/'
		} as Parameters<typeof apiPostError>[0];

		const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;

		await apiPostError(error);

		const [, options] = fetchMock.mock.calls[0];
		expect(JSON.parse(options.body).severity).toBe('warn');
	});

	it('never rejects when the network call fails', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockRejectedValue(new Error('network down'))
		);

		const error = {
			name: 'Error',
			message: 'boom',
			level: ERROR_LEVEL_ERROR,
			url: 'https://app.oriso-dev.site/'
		} as Parameters<typeof apiPostError>[0];

		await expect(apiPostError(error)).resolves.toEqual({});
	});

	it('falls back to a placeholder message when the error has none', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
		);
		const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;

		await apiPostError({} as Parameters<typeof apiPostError>[0]);

		const [, options] = fetchMock.mock.calls[0];
		const body = JSON.parse(options.body);
		expect(body.message).toBe('Unknown frontend error');
		expect(body.source).toBe('frontend');
	});

	// The report is logged by UserService at ERROR. A query string or
	// fragment can hold an invite, knock, magic-link or reset token, and path
	// segments carry session, user and Matrix ids: none of that may leave the
	// browser in an error report.
	it.each([
		[
			'https://app.oriso-dev.site/invite?token=abc123&email=max%40example.org',
			'https://app.oriso-dev.site/invite'
		],
		[
			'https://app.oriso-dev.site/sessions/consultant/sessionView/4711#key=secret',
			'https://app.oriso-dev.site/sessions/consultant/sessionView/:id'
		],
		[
			'https://app.oriso-dev.site/session/3f2b6c1e-9a1d-4c55-8f0e-2b7d9e4a1c10/call',
			'https://app.oriso-dev.site/session/:id/call'
		],
		[
			'https://app.oriso-dev.site/room/!AbCdEf:matrix.oriso.org/@max.mustermann:oriso.org',
			'https://app.oriso-dev.site/room/:id/:id'
		],
		[
			'https://app.oriso-dev.site/invite/Ab3dE6gH/sucht',
			'https://app.oriso-dev.site/invite/:token/sucht'
		],
		[
			'https://app.oriso-dev.site/account-invite/Sp_chZ-x',
			'https://app.oriso-dev.site/account-invite/:token'
		],
		[
			'https://app.oriso-dev.site/dpa-sign/abcDEFghi',
			'https://app.oriso-dev.site/dpa-sign/:token'
		],
		[
			'https://app.oriso-dev.site/x/max.mustermann@example.org',
			'https://app.oriso-dev.site/x/:id'
		],
		[
			'https://app.oriso-dev.site/groups/user-42/entry',
			'https://app.oriso-dev.site/groups/:id/entry'
		],
		[
			'https://app.oriso-dev.site/t/eyJhbGciOiJIUzI1NiJ9abcdefghijkl',
			'https://app.oriso-dev.site/t/:id'
		],
		[
			'https://app.oriso-dev.site/addons/abcdefghijklmnopqrstuvwxyz',
			'https://app.oriso-dev.site/addons/:id'
		],
		[
			'https://app.oriso-dev.site/a;jsessionid=abc/sessions',
			'https://app.oriso-dev.site/a/sessions'
		],
		[
			'https://app.oriso-dev.site/sessions/consultant/sessionView',
			'https://app.oriso-dev.site/sessions/consultant/sessionView'
		],
		[
			'https://app.oriso-dev.site/deadbeef-face/live-chat',
			'https://app.oriso-dev.site/deadbeef-face/live-chat'
		],
		['not a url ?token=abc', ''],
		['/relative/path?token=abc', '']
	])('reports %s as %s', async (url, expected) => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(new Response(null, { status: 202 }))
		);
		const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;

		await apiPostError({
			name: 'Error',
			message: 'boom',
			url
		} as Parameters<typeof apiPostError>[0]);

		const [, options] = fetchMock.mock.calls[0];
		expect(JSON.parse(options.body).url).toBe(expected);
	});
});
