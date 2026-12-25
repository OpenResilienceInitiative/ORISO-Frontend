// @vitest-environment oriso-jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	directLinkCallsAllowed,
	directLinkMediumOf,
	directLinkSessionOf,
	isDirectLinkCallRoom,
	directLinkReturnPath,
	loginPathForDirectLink,
	CANCEL_KNOCK_WAIT_MS,
	DirectLinkNotAdmittedError,
	openDirectLinkConversation,
	readPendingKnock
} from './directLinkEntryFlow';

vi.mock('../registration/autoLogin', () => ({ redirectToApp: vi.fn() }));
vi.mock('../../api/apiGetConsultingType', () => ({
	apiGetConsultingType: vi.fn()
}));
const { apiGetConsultingType } = await import('../../api/apiGetConsultingType');

beforeEach(() => {
	sessionStorage.clear();
	localStorage.clear();
});

const context = (chatType: string, admission: 'DIRECT' | 'KNOCK' | null) => ({
	tenantId: 1,
	agencyId: 2,
	consultingTypeId: 3,
	topicId: 4,
	chatType,
	admission
});

describe('directLinkMediumOf', () => {
	it('knows a direct link by its admission', () => {
		expect(directLinkMediumOf(context('VIDEO', 'KNOCK'))).toBe('VIDEO');
		expect(directLinkMediumOf(context('CHAT', 'DIRECT'))).toBe('CHAT');
	});

	it('leaves every other link kind alone', () => {
		expect(directLinkMediumOf(context('LIVE_CHAT', null))).toBeNull();
		expect(directLinkMediumOf(null)).toBeNull();
	});
});

describe('openDirectLinkConversation', () => {
	it('enters a chat conversation directly and keeps no knock', async () => {
		const redirect = vi.fn();
		await openDirectLinkConversation('tok', {
			start: vi.fn().mockResolvedValue({
				sessionId: 9,
				medium: 'CHAT',
				admission: 'DIRECT',
				created: true
			}),
			redirect
		});
		expect(redirect).toHaveBeenCalledWith(9);
		expect(readPendingKnock()).toBeNull();
		// A chat conversation never knocks, so it is not remembered.
		expect(directLinkSessionOf(9)).toBeNull();
	});

	it('hands the knock of a call to the app', async () => {
		const redirect = vi.fn();
		await openDirectLinkConversation('tok', {
			start: vi.fn().mockResolvedValue({
				sessionId: 9,
				matrixRoomId: '!room:oriso',
				medium: 'VIDEO',
				admission: 'KNOCK',
				created: false,
				knockId: 21,
				knockStatus: 'PENDING'
			}),
			redirect
		});
		expect(readPendingKnock()).toEqual({
			token: 'tok',
			knockId: 21,
			sessionId: 9,
			matrixRoomId: '!room:oriso',
			medium: 'VIDEO',
			status: 'PENDING'
		});
		expect(redirect).toHaveBeenCalledWith(9);
		// FE#1893: a later call in this conversation knocks through the link.
		expect(directLinkSessionOf(9)).toEqual({
			token: 'tok',
			medium: 'VIDEO',
			matrixRoomId: '!room:oriso'
		});
		expect(isDirectLinkCallRoom('!room:oriso')).toBe(true);
		expect(isDirectLinkCallRoom('!other:oriso')).toBe(false);
	});

	it('keeps a chat-first opening out of the call knock (#2252)', async () => {
		const redirect = vi.fn();
		const cancelKnock = vi.fn().mockResolvedValue(undefined);
		await openDirectLinkConversation('tok', {
			start: vi.fn().mockResolvedValue({
				sessionId: 9,
				matrixRoomId: '!room:oriso',
				medium: 'VIDEO',
				admission: 'KNOCK',
				created: true,
				knockId: 21,
				knockStatus: 'PENDING'
			}),
			redirect,
			cancelKnock,
			chatFirst: true
		});
		expect(readPendingKnock()).toBeNull();
		/* The counsellor is not left with a person who is not waiting. */
		expect(cancelKnock).toHaveBeenCalledWith(21);
		expect(redirect).toHaveBeenCalledWith(9);
		/* A later call in this conversation still knocks through the link. */
		expect(directLinkSessionOf(9)).toEqual({
			token: 'tok',
			medium: 'VIDEO',
			matrixRoomId: '!room:oriso'
		});
	});

	it('keeps an admission when the chat comes first, and still enters if the cancel fails', async () => {
		const redirect = vi.fn();
		const cancelKnock = vi.fn().mockRejectedValue(new Error('down'));
		const started = {
			sessionId: 9,
			medium: 'AUDIO',
			admission: 'KNOCK',
			created: false,
			knockId: 21
		};
		await openDirectLinkConversation('tok', {
			start: vi.fn().mockResolvedValue({
				...started,
				knockStatus: 'ADMITTED',
				callAdmitted: true
			}),
			redirect,
			cancelKnock,
			chatFirst: true
		});
		expect(cancelKnock).not.toHaveBeenCalled();
		await openDirectLinkConversation('tok', {
			start: vi.fn().mockResolvedValue({
				...started,
				knockStatus: 'PENDING'
			}),
			redirect,
			cancelKnock,
			chatFirst: true
		});
		expect(readPendingKnock()).toBeNull();
		expect(redirect).toHaveBeenCalledTimes(2);
	});

	it('does not wait long on a hanging knock cancel before entering the chat', async () => {
		vi.useFakeTimers();
		try {
			const redirect = vi.fn();
			const opening = openDirectLinkConversation('tok', {
				start: vi.fn().mockResolvedValue({
					sessionId: 9,
					medium: 'VIDEO',
					admission: 'KNOCK',
					created: true,
					knockId: 21,
					knockStatus: 'PENDING'
				}),
				redirect,
				cancelKnock: vi.fn(() => new Promise<void>(() => undefined)),
				chatFirst: true
			});
			await vi.advanceTimersByTimeAsync(1000);
			expect(redirect).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(CANCEL_KNOCK_WAIT_MS);
			await opening;
			expect(redirect).toHaveBeenCalledWith(9);
		} finally {
			vi.useRealTimers();
		}
	});

	it('asks a joiner of a shared conversation for consent before entering (#2252)', async () => {
		const redirect = vi.fn();
		let agree: () => void = () => undefined;
		const consent = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					agree = resolve;
				})
		);
		const base = {
			sessionId: 9,
			matrixRoomId: '!room:oriso',
			medium: 'VIDEO' as const,
			admission: 'KNOCK' as const,
			created: false,
			appointmentConversation: true
		};
		/* #2791: the server knocks only once the person agreed. */
		const start = vi
			.fn()
			.mockResolvedValueOnce({ ...base, consentRequired: true })
			.mockResolvedValueOnce({
				...base,
				knockId: 21,
				knockStatus: 'PENDING',
				consentRequired: false
			});
		const opening = openDirectLinkConversation('tok', {
			start,
			redirect,
			consent
		});
		await vi.waitFor(() => expect(consent).toHaveBeenCalled());
		expect(consent.mock.calls[0]).toEqual([
			expect.objectContaining({ sessionId: 9 })
		]);
		/* Not in yet: no redirect and no knock handed to the app. */
		expect(redirect).not.toHaveBeenCalled();
		expect(readPendingKnock()).toBeNull();
		expect(start).toHaveBeenCalledTimes(1);
		agree();
		await opening;
		/* Started again after agreeing: that start brings the knock. */
		expect(start).toHaveBeenCalledTimes(2);
		expect(redirect).toHaveBeenCalledWith(9);
		expect(readPendingKnock()).toMatchObject({ knockId: 21 });
	});

	it('retries the start after the consent once when the network failed', async () => {
		const redirect = vi.fn();
		const base = {
			sessionId: 9,
			medium: 'VIDEO' as const,
			admission: 'KNOCK' as const,
			created: false,
			appointmentConversation: true
		};
		const start = vi
			.fn()
			.mockResolvedValueOnce({ ...base, consentRequired: true })
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce({
				...base,
				knockId: 22,
				knockStatus: 'PENDING',
				consentRequired: false
			});
		await openDirectLinkConversation('tok', {
			start,
			redirect,
			consent: vi.fn().mockResolvedValue(undefined)
		});
		expect(start).toHaveBeenCalledTimes(3);
		expect(redirect).toHaveBeenCalledWith(9);
	});

	it('does not retry the start after the consent when the server refused', async () => {
		const refused = new Response(null, { status: 410 });
		const start = vi
			.fn()
			.mockResolvedValueOnce({
				sessionId: 9,
				medium: 'VIDEO',
				admission: 'KNOCK',
				created: false,
				appointmentConversation: true,
				consentRequired: true
			})
			.mockRejectedValueOnce(refused);
		await expect(
			openDirectLinkConversation('tok', {
				start,
				redirect: vi.fn(),
				consent: vi.fn().mockResolvedValue(undefined)
			})
		).rejects.toBe(refused);
		expect(start).toHaveBeenCalledTimes(2);
	});

	it('enters at once when the person has agreed before', async () => {
		const redirect = vi.fn();
		const consent = vi.fn();
		await openDirectLinkConversation('tok', {
			start: vi.fn().mockResolvedValue({
				sessionId: 9,
				medium: 'CHAT',
				admission: 'DIRECT',
				created: false,
				appointmentConversation: true,
				consentRequired: false
			}),
			redirect,
			consent
		});
		expect(consent).not.toHaveBeenCalled();
		expect(redirect).toHaveBeenCalledWith(9);
	});

	it('enters nothing when the link refuses', async () => {
		const redirect = vi.fn();
		await expect(
			openDirectLinkConversation('tok', {
				start: vi
					.fn()
					.mockRejectedValue(new Response('', { status: 410 })),
				redirect
			})
		).rejects.toBeInstanceOf(Response);
		expect(redirect).not.toHaveBeenCalled();
	});
});

describe('sign-in return path', () => {
	it('comes back to the link after the login', () => {
		expect(loginPathForDirectLink('Ab_9-x')).toBe(
			'/login?returnTo=%2Finvite%2FAb_9-x'
		);
		expect(directLinkReturnPath('/invite/Ab_9-x')).toBe('/invite/Ab_9-x');
	});

	it('lets nothing else through', () => {
		expect(directLinkReturnPath('//evil.example/invite/x')).toBeNull();
		expect(directLinkReturnPath('/invite/x/../../profile')).toBeNull();
		expect(directLinkReturnPath('https://evil.example')).toBeNull();
		expect(directLinkReturnPath(null)).toBeNull();
	});
});

describe('directLinkCallsAllowed (#2012)', () => {
	const link = context('VIDEO', 'KNOCK');

	it('allows calls only where the consulting type says so', async () => {
		vi.mocked(apiGetConsultingType).mockResolvedValue({
			isVideoCallAllowed: true
		} as never);
		expect(await directLinkCallsAllowed(link)).toBe(true);
		vi.mocked(apiGetConsultingType).mockResolvedValue({
			isVideoCallAllowed: false
		} as never);
		expect(await directLinkCallsAllowed(link)).toBe(false);
		vi.mocked(apiGetConsultingType).mockResolvedValue({} as never);
		expect(await directLinkCallsAllowed(link)).toBe(false);
	});

	it('leaves the decision to the server when it cannot read', async () => {
		vi.mocked(apiGetConsultingType).mockResolvedValue(null as never);
		expect(await directLinkCallsAllowed(link)).toBe(true);
		vi.mocked(apiGetConsultingType).mockRejectedValue(new Error('down'));
		expect(await directLinkCallsAllowed(link)).toBe(true);
		vi.mocked(apiGetConsultingType).mockClear();
		expect(
			await directLinkCallsAllowed({ ...link, consultingTypeId: null })
		).toBe(true);
		expect(apiGetConsultingType).not.toHaveBeenCalled();
	});

	it('gives up on a read that does not answer', async () => {
		vi.mocked(apiGetConsultingType).mockReturnValue(
			new Promise(() => undefined)
		);
		expect(await directLinkCallsAllowed(link, 20)).toBe(true);
	});
});

describe('openDirectLinkConversation waiting on the link page (FE#2542)', () => {
	const knocking = (knockStatus: string) =>
		vi.fn().mockResolvedValue({
			sessionId: 9,
			matrixRoomId: '!room:oriso',
			medium: 'VIDEO',
			admission: 'KNOCK',
			created: true,
			knockId: 21,
			knockStatus
		});
	const entryMedia = () => ({
		media: { audio_enabled: true, video_enabled: false },
		cameraSwitch: false,
		selection: { microphone: 'mic-2' }
	});

	it('keeps the system canvas during the admitted guest reload only', async () => {
		const html = readFileSync(resolve('src/pages/app.html'), 'utf8');
		const head = new DOMParser().parseFromString(html, 'text/html').head;
		const script = Array.from(head.querySelectorAll('script')).find(
			(node) => node.textContent?.includes('data-oriso-call-entry')
		);
		expect(script).toBeDefined();
		const paint = (pathname: string) => {
			const root = document.documentElement;
			root.removeAttribute('data-oriso-call-entry');
			runInNewContext(script!.textContent!, {
				document,
				location: { pathname },
				sessionStorage
			});
			return getComputedStyle(document.body).backgroundColor;
		};
		const style = Array.from(head.querySelectorAll('style')).find((node) =>
			node.textContent?.includes('data-oriso-call-entry')
		)!;
		document.head.appendChild(style);
		try {
			const path = '/sessions/user/view/session/9';
			const initial = paint(path);
			await openDirectLinkConversation('tok', {
				start: knocking('PENDING'),
				waitForAdmission: async () => {
					expect(paint(path)).toBe(initial);
					return 'admitted';
				},
				redirect: vi.fn()
			});
			expect(paint('/sessions/user/view/session/90')).toBe(initial);
			expect(paint(path).toLowerCase()).toBe('canvas');
			// The tenant loader covers the body and paints the surface token.
			expect(
				getComputedStyle(document.body)
					.getPropertyValue('--m3-surface')
					.trim()
					.toLowerCase()
			).toBe('canvas');
			expect(readPendingKnock()).toMatchObject({ admittedOnEntry: true });
		} finally {
			style.remove();
			document.documentElement.removeAttribute('data-oriso-call-entry');
		}
	});

	it('enters the app only once the counsellor let the person in', async () => {
		const redirect = vi.fn();
		let letIn: (outcome: 'admitted') => void = () => undefined;
		const opening = openDirectLinkConversation('tok', {
			start: knocking('PENDING'),
			redirect,
			waitForAdmission: () =>
				new Promise((resolve) => {
					letIn = resolve;
				}),
			entryMedia
		});
		await vi.waitFor(() => expect(readPendingKnock()).not.toBeNull());
		expect(redirect).not.toHaveBeenCalled();
		letIn('admitted');
		await opening;
		expect(redirect).toHaveBeenCalledWith(9);
		// The app opens the call at once and takes the page's switches.
		expect(readPendingKnock()).toMatchObject({
			knockId: 21,
			status: 'ADMITTED',
			admittedOnEntry: true,
			entryMedia: entryMedia()
		});
	});

	it.each(['declined', 'cancelled'] as const)(
		'stays on the link page when the knock was %s',
		async (outcome) => {
			const redirect = vi.fn();
			const opening = openDirectLinkConversation('tok', {
				start: knocking('PENDING'),
				redirect,
				waitForAdmission: () => Promise.resolve(outcome)
			});
			await expect(opening).rejects.toBeInstanceOf(
				DirectLinkNotAdmittedError
			);
			await expect(opening).rejects.toMatchObject({ outcome });
			expect(redirect).not.toHaveBeenCalled();
			expect(readPendingKnock()).toBeNull();
		}
	);

	it('does not wait for a person who was let in before', async () => {
		const redirect = vi.fn();
		const waitForAdmission = vi.fn();
		await openDirectLinkConversation('tok', {
			start: knocking('ADMITTED'),
			redirect,
			waitForAdmission
		});
		expect(waitForAdmission).not.toHaveBeenCalled();
		expect(redirect).toHaveBeenCalledWith(9);
		expect(readPendingKnock()).toMatchObject({ admittedOnEntry: true });
	});

	it('does not wait when the person chose the chat first', async () => {
		const waitForAdmission = vi.fn();
		const redirect = vi.fn();
		await openDirectLinkConversation('tok', {
			start: knocking('PENDING'),
			redirect,
			cancelKnock: vi.fn().mockResolvedValue(undefined),
			chatFirst: true,
			waitForAdmission
		});
		expect(waitForAdmission).not.toHaveBeenCalled();
		expect(redirect).toHaveBeenCalledWith(9);
	});
});
