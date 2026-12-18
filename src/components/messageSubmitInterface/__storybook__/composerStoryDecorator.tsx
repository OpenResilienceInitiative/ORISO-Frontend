import * as React from 'react';
import { useInsertionEffect } from 'react';
import { REMOTE_DRAFT_INDEX_SCOPE } from '../../../services/draftStore';
import {
	ActiveSessionContext,
	AUTHORITIES,
	UserDataContext
} from '../../../globalState';
import { MatrixClientContext } from '../../../globalState/context/MatrixClientContext';
import {
	REGISTRATION_TYPE_REGISTERED,
	STATUS_ACTIVE
} from '../../../globalState/interfaces/SessionsDataInterface';

/**
 * Shared Storybook harness for the real MessageSubmitInterfaceComponent.
 *
 * The global preview decorator already provides router, i18n, MUI theme,
 * TenantContext, SessionTypeContext, E2EE and the storybook fetch/WS mocks.
 * This decorator adds the composer-specific pieces: an active session, a
 * null Matrix client (transport is mocked at fetch level) and the consultant
 * user, plus fetch routes for the audience/consultant endpoints that must
 * return arrays instead of the generic `{}` fallback.
 */

export const storybookConsultant = {
	consultantId: 'consultant-storybook',
	id: 'consultant-storybook',
	username: 'beraterin@example.invalid',
	displayName: 'Beraterin ORISO',
	absent: false,
	absenceMessage: ''
};

export const storybookAgencyConsultants = [
	{
		consultantId: 'consultant-storybook',
		firstName: 'Berta',
		lastName: 'Beraterin',
		displayName: 'Beraterin ORISO',
		username: 'beraterin@example.invalid'
	},
	{
		consultantId: 'consultant-kraeger',
		firstName: 'Anna',
		lastName: 'Kräger',
		displayName: 'A. Kräger',
		username: 'a.kraeger@example.invalid'
	},
	{
		consultantId: 'consultant-lehmann',
		firstName: 'Jonas',
		lastName: 'Lehmann',
		displayName: 'J. Lehmann',
		username: 'j.lehmann@example.invalid',
		isSupervisor: true
	}
];

export const storybookSessionSupervisors = [
	{
		id: 1,
		sessionId: 360,
		supervisorConsultantId: 'consultant-lehmann',
		supervisorUsername: 'j.lehmann@example.invalid',
		addedByConsultantId: 'consultant-storybook',
		addedDate: '2026-07-01T09:00:00Z'
	}
];

export const mockComposerUserData = {
	userId: 'consultant-storybook',
	userName: 'beraterin@example.invalid',
	displayName: 'Beraterin ORISO',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT],
	agencies: [],
	emailToggles: [],
	e2eEncryptionEnabled: false,
	formalLanguage: false,
	hasArchive: true,
	isDisplayNameEditable: true,
	preferredLanguage: 'de',
	userRoles: [],
	termsAndConditionsConfirmation: '',
	dataPrivacyConfirmation: '',
	isWalkThroughEnabled: false,
	twoFactorAuth: {
		isEnabled: false,
		isActive: false,
		isShown: false,
		isToBeActivated: false,
		secret: '',
		qrCode: ''
	}
} as any;

export const mockComposerAskerData = {
	userId: 'asker-storybook',
	userName: 'forelle_geri_1009',
	displayName: 'forelle geri',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
	agencies: [],
	emailToggles: [],
	e2eEncryptionEnabled: false,
	formalLanguage: false,
	hasArchive: false,
	isDisplayNameEditable: false
};

export const buildMockActiveSession = (
	overrides: Record<string, any> = {},
	itemOverrides: Record<string, any> = {}
) =>
	({
		rid: null,
		type: 'session',
		isGroup: false,
		isSession: true,
		item: {
			id: 360,
			agencyId: 101,
			askerMatrixUserId: 'alice',
			matrixRoomId: '!storybook:example.org',
			postcode: 10115,
			registrationType: REGISTRATION_TYPE_REGISTERED,
			status: STATUS_ACTIVE,
			topic: {
				id: 1,
				name: 'Suchtprobleme',
				description: ''
			},
			moderators: [],
			messageDate: Date.now(),
			messagesRead: false,
			...itemOverrides
		},
		user: {
			username: 'sanftes.alpaka.kala@oriso.invalid',
			displayName: 'Sanftes Alpaka Kala',
			sessionData: {}
		},
		consultant: storybookConsultant,
		...overrides
	}) as any;

/**
 * A self-help group / event chat (ADR-006 SELF_HELP): the one chat type with
 * the recipient picker. Explicit `conversationType`, as UserService sends it.
 */
export const buildMockGroupSession = () =>
	({
		rid: null,
		type: 'chat',
		isGroup: true,
		isSession: false,
		item: {
			id: 9001,
			active: true,
			agencyId: 101,
			assignedAgencies: [],
			consultingType: 2,
			conversationType: 'SELF_HELP',
			duration: 60,
			matrixRoomId: '!storybook-group:example.org',
			hintMessage: '',
			messageDate: Date.now(),
			messagesRead: false,
			// Moderator ids intentionally without a homeserver domain — the
			// audience matcher tokenizes on non-alphanumerics, so a domain
			// token shared with every room member would classify everyone
			// as moderator.
			moderators: ['bruno.p', 'heinz.haltstill', 'volker.vorlaut'],
			repetitive: false,
			startDate: '2026-07-01',
			startTime: '10:00',
			subscribed: true,
			topic: 'Träger Admins Caritas'
		},
		user: {
			username: 'alpaka.leon@example.invalid',
			displayName: 'Gutmütiges Alpaka Leon',
			sessionData: {}
		},
		consultant: storybookConsultant
	}) as any;

/**
 * The internal colleagues chat ("Nachricht an die Kolleg:innen", ADR-006
 * INTERNAL_GROUP): a group chat without a recipient picker.
 */
export const buildMockInternalGroupSession = () => {
	const session = buildMockGroupSession();
	session.item = {
		...session.item,
		id: 9002,
		conversationType: 'INTERNAL_GROUP',
		matrixRoomId: '!storybook-internal:example.org',
		moderators: [],
		topic: 'Interna Team Springfield'
	};
	return session;
};

/**
 * Room membership for the group story — drives the real recipient split
 * button + "Message visible to" audience menu (1 client, counsellors,
 * 3 moderators, like the Figma group chat frame). The domain must not share
 * tokens with the consultant's identity, or the self-filter would drop
 * every member.
 */
export const storybookGroupRoomMembers = [
	{ userId: '@beraterin:beratung.local', name: 'Beraterin ORISO' },
	{ userId: '@alpaka.leon:beratung.local', name: 'Gutmütiges Alpaka Leon' },
	{
		userId: '@melania.paulstaetter:beratung.local',
		name: 'Melania Paulstätter'
	},
	{ userId: '@a.kraeger:beratung.local', name: 'A. Kräger' },
	{ userId: '@bruno.p:beratung.local', name: 'Bruno P.' },
	{ userId: '@heinz.haltstill:beratung.local', name: 'Heinz Haltstill' },
	{ userId: '@volker.vorlaut:beratung.local', name: 'Volker Vorlaut' }
];

/**
 * Minimal Matrix client stand-in: just enough for the composer to read the
 * room membership when building the audience options.
 */
export const buildMockMatrixClientService = (
	members: Array<{ userId: string; name: string; membership?: string }>
) =>
	({
		getClient: () => ({
			getRoom: () => ({
				getMembers: () => members,
				// Without a membership a member counts as joined.
				getJoinedMembers: () =>
					members.filter(
						(member) => (member.membership ?? 'join') === 'join'
					)
			})
		})
	}) as any;

const jsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

const requestUrl = (input: RequestInfo | URL): string => {
	if (typeof input === 'string') {
		return input;
	}
	if (input instanceof URL) {
		return input.toString();
	}
	return input.url;
};

// These three empty scenarios belong to MessageSubmitInterface.stories:
// default 360, its explicit session switch 361, and group chat 9001.
const composerEmptyDraftScopes = new Set([
	'scope:360|thread:main',
	'scope:361|thread:main',
	'scope:9001|thread:main'
]);

const noAdditionalEmptyDraftScopes: readonly string[] = [];

const ownsComposerSingleDraftRead = (
	input: RequestInfo | URL,
	init: RequestInit | undefined,
	emptyDraftIndex: boolean,
	emptyDraftScopes: ReadonlySet<string>
) => {
	const method =
		init?.method ?? (input instanceof Request ? input.method : 'GET');
	if (method.toUpperCase() !== 'GET') return false;
	let url: URL;
	try {
		url = new URL(input instanceof Request ? input.url : String(input));
	} catch {
		return false;
	}
	const scopeKey = url.searchParams.get('scopeKey');
	return (
		url.origin === 'https://api.storybook.test' &&
		url.pathname === '/service/users/drafts/single' &&
		url.hash === '' &&
		[...url.searchParams].length === 1 &&
		scopeKey !== null &&
		scopeKey !== '' &&
		(composerEmptyDraftScopes.has(scopeKey) ||
			(scopeKey === REMOTE_DRAFT_INDEX_SCOPE
				? emptyDraftIndex
				: emptyDraftScopes.has(scopeKey)))
	);
};

/** Exact no-content read fixture; list reads and all writes keep their owners. */
export const installComposerSingleDraftFixture = ({
	emptyDraftIndex = false,
	emptyDraftScopes = noAdditionalEmptyDraftScopes
}: {
	emptyDraftIndex?: boolean;
	emptyDraftScopes?: readonly string[];
} = {}) => {
	const ownedEmptyDraftScopes = new Set(emptyDraftScopes);
	const delegate = globalThis.fetch;
	let active = true;
	const ownedFetch: typeof fetch = function (this: unknown, input, init) {
		if (
			active &&
			globalThis.fetch === ownedFetch &&
			ownsComposerSingleDraftRead(
				input,
				init,
				emptyDraftIndex,
				ownedEmptyDraftScopes
			)
		) {
			return Promise.resolve(new Response(null, { status: 204 }));
		}
		return delegate.call(this, input, init);
	};
	globalThis.fetch = ownedFetch;
	return () => {
		if (!active) return;
		active = false;
		if (globalThis.fetch === ownedFetch) globalThis.fetch = delegate;
	};
};

let composerFetchMockDepth = 0;
let composerOriginalFetch: typeof globalThis.fetch | null = null;
let composerOwnedFetch: typeof globalThis.fetch | null = null;

/**
 * Layered on top of the global storybook fetch mock: specific composer
 * endpoints get array-shaped fixtures; everything else falls through.
 */
const installComposerFetchMocks = () => {
	composerFetchMockDepth += 1;

	let released = false;
	const restore = () => {
		if (released) return;
		released = true;
		composerFetchMockDepth = Math.max(0, composerFetchMockDepth - 1);
		if (composerFetchMockDepth === 0 && composerOriginalFetch) {
			if (globalThis.fetch === composerOwnedFetch) {
				globalThis.fetch = composerOriginalFetch;
			}
			composerOriginalFetch = null;
			composerOwnedFetch = null;
		}
	};

	if (composerOriginalFetch) {
		return restore;
	}

	const previousFetch = globalThis.fetch;
	composerOriginalFetch = previousFetch;

	const ownedFetch: typeof fetch = async (
		input: RequestInfo | URL,
		init?: RequestInit
	) => {
		let pathname = '';
		try {
			pathname = new URL(requestUrl(input), window.location.origin)
				.pathname;
		} catch {
			return previousFetch.call(globalThis, input, init);
		}

		if (pathname.endsWith('/service/users/consultants')) {
			return jsonResponse(storybookAgencyConsultants);
		}

		// ORISO-UserService#1486: the story asker is a normal account (404),
		// so the composer asks no keep-messages question.
		if (pathname.endsWith('/service/users/temporary-account')) {
			return new Response(null, { status: 404 });
		}

		// Supervisors only exist on the 1:1 session fixture. Returning them for
		// the group chat too would flip the audience selector into supervision
		// mode and hide the room members.
		if (/\/service\/users\/sessions\/(\d+)\/supervisors$/.test(pathname)) {
			return jsonResponse(
				pathname.includes('/sessions/360/')
					? storybookSessionSupervisors
					: []
			);
		}

		if (pathname.endsWith('/service/users/drafts')) {
			return jsonResponse({ items: [], page: 0, perPage: 200 });
		}

		if (pathname.endsWith('/service/messages/draft')) {
			return init?.method === 'GET' || !init?.method
				? new Response(null, { status: 204 })
				: jsonResponse({});
		}

		return previousFetch.call(globalThis, input, init);
	};

	composerOwnedFetch = ownedFetch;
	globalThis.fetch = ownedFetch;
	return restore;
};

export function ComposerStoryDecorator({
	activeSession,
	roomMembers,
	userData,
	emptyDraftIndex = false,
	emptyDraftScopes = noAdditionalEmptyDraftScopes,
	children
}: {
	activeSession?: any;
	roomMembers?: Array<{ userId: string; name: string; membership?: string }>;
	/** Override the signed-in user; defaults to the consultant. Asker-only
	 *  chrome such as the absence banner needs an asker here. */
	userData?: any;
	/** Native DPA send scenarios explicitly declare an absent remote index row. */
	emptyDraftIndex?: boolean;
	/** Exact absent single-draft rows owned by the enclosing story scenario. */
	emptyDraftScopes?: readonly string[];
	children: React.ReactNode;
}) {
	// Insertion effects are paired with committed mounts, including nested
	// StrictMode, and run before the child's layout-effect API reads.
	useInsertionEffect(() => {
		const restoreComposer = installComposerFetchMocks();
		const restoreDrafts = installComposerSingleDraftFixture({
			emptyDraftIndex,
			emptyDraftScopes
		});
		return () => {
			restoreDrafts();
			restoreComposer();
		};
	}, [emptyDraftIndex, emptyDraftScopes]);

	return (
		<MatrixClientContext.Provider
			value={{
				matrixClientService: roomMembers?.length
					? buildMockMatrixClientService(roomMembers)
					: null,
				setMatrixClientService: () => {}
			}}
		>
			<ActiveSessionContext.Provider
				value={{
					activeSession: activeSession ?? buildMockActiveSession(),
					reloadActiveSession: () => {},
					readActiveSession: () => {}
				}}
			>
				<UserDataContext.Provider
					value={{
						userData: userData ?? mockComposerUserData,
						reloadUserData: async () =>
							userData ?? mockComposerUserData,
						setUserData: () => {}
					}}
				>
					{children}
				</UserDataContext.Provider>
			</ActiveSessionContext.Provider>
		</MatrixClientContext.Provider>
	);
}
