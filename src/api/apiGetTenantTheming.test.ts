// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	apiGetTenantTheming,
	resetLinkTenantCache
} from './apiGetTenantTheming';
import { getLinkAgencyId } from '../utils/linkAgencyId';
import { setValueInCookie } from '../components/sessionCookie/accessSessionCookie';

const mocks = vi.hoisted(() => ({
	fetchData: vi.fn(),
	apiGetAgencyById: vi.fn()
}));

vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData: mocks.fetchData
}));

/** A Keycloak access token as the app stores it: only the payload is read. */
const tokenForTenant = (tenantId: unknown) =>
	`header.${btoa(JSON.stringify({ tenantId }))}.signature`;

vi.mock('./apiGetAgencyId', () => ({
	apiGetAgencyById: mocks.apiGetAgencyById
}));

const requestedUrl = () => mocks.fetchData.mock.calls.at(-1)[0].url as string;

describe('apiGetTenantTheming – which tenant is asked for', () => {
	beforeEach(() => {
		mocks.fetchData.mockReset().mockResolvedValue({});
		mocks.apiGetAgencyById.mockReset().mockResolvedValue(null);
		resetLinkTenantCache();
		document.cookie = 'keycloak=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
		window.localStorage.clear();
	});

	it('asks for the subdomain tenant while nobody is signed in', async () => {
		await apiGetTenantTheming();

		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/$/);
	});

	// dev's Keycloak serialises the claim as a string, other realms as a number.
	it.each([
		['string', '14'],
		['number', 14]
	])(
		'asks for the tenant named in the token (%s claim)',
		async (_, claim) => {
			setValueInCookie('keycloak', tokenForTenant(claim));

			await apiGetTenantTheming();

			expect(requestedUrl()).toMatch(
				/\/service\/tenant\/public\/id\/14$/
			);
		}
	);

	it.each([
		['the technical tenant 0', 0],
		['a claim that is not a number', 'not-a-tenant'],
		['no claim at all', undefined]
	])('falls back to the subdomain tenant for %s', async (_, claim) => {
		setValueInCookie('keycloak', tokenForTenant(claim));

		await apiGetTenantTheming();

		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/$/);
	});
});

/**
 * #1689: a shared link names its Beratungsstelle (`?aid=`), so a visitor who
 * is not signed in — not even registered — already sees that Träger's CI.
 */
describe('apiGetTenantTheming – the Träger behind a shared link', () => {
	beforeEach(() => {
		mocks.fetchData.mockReset().mockResolvedValue({});
		mocks.apiGetAgencyById.mockReset();
		resetLinkTenantCache();
		document.cookie = 'keycloak=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
		window.localStorage.clear();
	});

	it("asks for the tenant of the link's Beratungsstelle", async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });

		await apiGetTenantTheming(1);

		expect(mocks.apiGetAgencyById).toHaveBeenCalledWith(1);
		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/id\/2$/);
	});

	it('asks for the agency once for both theming hooks', async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });

		await Promise.all([apiGetTenantTheming(1), apiGetTenantTheming(1)]);

		expect(mocks.apiGetAgencyById).toHaveBeenCalledTimes(1);
	});

	/* Codex on #1782: two separate tenant fetches could disagree, and the
	   one that failed then painted the main tenant over the link's. */
	it('gives both theming hooks the same link tenant from one request', async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		mocks.fetchData
			.mockResolvedValueOnce({ id: 2 })
			.mockRejectedValueOnce(new Error('503'));

		const [first, second] = await Promise.all([
			apiGetTenantTheming(1),
			apiGetTenantTheming(1)
		]);

		expect(first).toEqual({ id: 2 });
		expect(second).toEqual({ id: 2 });
		expect(mocks.fetchData).toHaveBeenCalledTimes(1);
	});

	/* Codex on #1782: the fallback is shared too, or a late failing
	   fallback could replace the subdomain tenant the other hook found. */
	it('gives both theming hooks the same fallback tenant from one request', async () => {
		mocks.apiGetAgencyById.mockResolvedValue(null);
		mocks.fetchData
			.mockResolvedValueOnce({ id: 9 })
			.mockRejectedValueOnce(new Error('503'));

		const [first, second] = await Promise.all([
			apiGetTenantTheming(1),
			apiGetTenantTheming(1)
		]);

		expect(first).toEqual({ id: 9 });
		expect(second).toEqual({ id: 9 });
		expect(mocks.fetchData).toHaveBeenCalledTimes(1);
		// A miss is not kept: the next load asks for the agency again.
		mocks.fetchData.mockReset().mockResolvedValue({ id: 9 });
		await apiGetTenantTheming(1);
		expect(mocks.apiGetAgencyById).toHaveBeenCalledTimes(2);
	});

	it.each([
		['an unknown agency', null],
		['an agency without a tenant', { id: 1 }],
		['the technical tenant 0', { id: 1, tenantId: 0 }]
	])('keeps the subdomain tenant for %s', async (_, agency) => {
		mocks.apiGetAgencyById.mockResolvedValue(agency);

		await apiGetTenantTheming(1);

		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/$/);
	});

	it("falls back to the subdomain tenant when the link's tenant fails", async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		mocks.fetchData
			.mockRejectedValueOnce(new Error('404'))
			.mockResolvedValueOnce({});

		await apiGetTenantTheming(1);

		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/$/);
	});

	it('lets the signed-in tenant win over the link', async () => {
		setValueInCookie('keycloak', tokenForTenant(14));
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });

		await apiGetTenantTheming(1);

		expect(mocks.apiGetAgencyById).not.toHaveBeenCalled();
		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/id\/14$/);
	});

	it.each([
		['?gcid=7&aid=19', 19],
		['?aid=0', null],
		['?aid=abc', null],
		['?aid=-3', null],
		['?gcid=7', null]
	])('reads the link agency from %s', (search, expected) => {
		expect(getLinkAgencyId(search)).toBe(expected);
	});

	it('asks for the agency again after a failed lookup', async () => {
		mocks.apiGetAgencyById
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ id: 1, tenantId: 2 });

		await apiGetTenantTheming(1);
		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/$/);

		await apiGetTenantTheming(1);
		expect(mocks.apiGetAgencyById).toHaveBeenCalledTimes(2);
		expect(requestedUrl()).toMatch(/\/service\/tenant\/public\/id\/2$/);
	});
});

/**
 * Frank, 1 Dec 2026 (W2/W8): what the platform admin sets applies. A link of
 * a Träger that changed its colours shows that Träger's colours; a Träger
 * without colours of its own shows the platform admin's, not the compiled
 * default — and so does the app after sign-up.
 */
describe("apiGetTenantTheming – platform colours fill a Träger's gaps", () => {
	const platform = {
		id: 0,
		theming: {
			primaryColor: '#123456',
			accent: '#abcdef',
			signal: '#b1005e',
			darkModeMainColor: '#0a1b2c',
			darkModeAccentColor: null
		}
	};
	const answer = (tenants: Record<string, unknown>) =>
		mocks.fetchData.mockImplementation(({ url }: { url: string }) => {
			const path = Object.keys(tenants).find((suffix) =>
				url.endsWith(suffix)
			);
			return path
				? Promise.resolve(structuredClone(tenants[path]))
				: Promise.reject(new Error(`unexpected ${url}`));
		});

	beforeEach(() => {
		mocks.fetchData.mockReset();
		mocks.apiGetAgencyById.mockReset();
		resetLinkTenantCache();
		document.cookie = 'keycloak=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
		window.localStorage.clear();
	});

	it('keeps the colours of a Träger that changed them', async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		answer({
			'/public/id/2': {
				id: 2,
				theming: { primaryColor: '#00796b', logo: 'x' }
			},
			'/public/platform': platform
		});

		const tenant = await apiGetTenantTheming(1);

		expect(tenant.theming.primaryColor).toBe('#00796b');
		expect(tenant.theming.accent).toBeUndefined();
	});

	it("shows the platform admin's colours for a Träger without its own", async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		answer({
			'/public/id/2': {
				id: 2,
				name: 'Träger 2',
				theming: { primaryColor: '  ', logo: 'own-logo' }
			},
			'/public/platform': platform
		});

		const tenant = await apiGetTenantTheming(1);

		expect(tenant.id).toBe(2);
		expect(tenant.name).toBe('Träger 2');
		expect(tenant.theming).toMatchObject({
			...platform.theming,
			logo: 'own-logo'
		});
	});

	// FE#2926 C: as in TenantService, a Träger's own warmth stays, 0 included.
	it("keeps a Träger's own grey warmth, neutral 0 included", async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		answer({
			'/public/id/2': {
				id: 2,
				theming: { primaryColor: '', greyWarmth: 0 }
			},
			'/public/platform': {
				...platform,
				theming: { ...platform.theming, greyWarmth: 6 }
			}
		});

		const tenant = await apiGetTenantTheming(1);

		expect(tenant.theming).toMatchObject({
			primaryColor: '#123456',
			greyWarmth: 0
		});
	});

	it("takes the platform's grey warmth for a Träger without its own", async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		answer({
			'/public/id/2': {
				id: 2,
				theming: { primaryColor: '', greyWarmth: null }
			},
			'/public/platform': {
				...platform,
				theming: { ...platform.theming, greyWarmth: 6 }
			}
		});

		const tenant = await apiGetTenantTheming(1);

		expect(tenant.theming).toMatchObject({ greyWarmth: 6 });
	});

	it('does the same for the signed-in tenant, so sign-up does not change colours', async () => {
		setValueInCookie('keycloak', tokenForTenant(14));
		answer({
			'/public/id/14': { id: 14, theming: { logo: 'own' } },
			'/public/platform': platform
		});

		const tenant = await apiGetTenantTheming();

		expect(tenant.theming.primaryColor).toBe('#123456');
	});

	it('keeps platform colours before and after sign-in without a shared link', async () => {
		answer({
			'/public/': { id: 14, theming: { logo: 'own' } },
			'/public/id/14': { id: 14, theming: { logo: 'own' } },
			'/public/platform': platform
		});

		const anonymous = await apiGetTenantTheming();
		setValueInCookie('keycloak', tokenForTenant(14));
		const signedIn = await apiGetTenantTheming();

		expect(anonymous.theming.primaryColor).toBe('#123456');
		expect(signedIn.theming.primaryColor).toBe('#123456');
	});

	it('also applies platform colours after a shared agency lookup misses', async () => {
		mocks.apiGetAgencyById.mockResolvedValue(null);
		answer({
			'/public/': { id: 14, theming: { logo: 'own' } },
			'/public/platform': platform
		});

		const tenant = await apiGetTenantTheming(99);

		expect(tenant.theming).toMatchObject({
			...platform.theming,
			logo: 'own'
		});
	});

	it('uses the main tenant colours where no platform branding exists', async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		mocks.fetchData.mockImplementation(({ url }: { url: string }) => {
			if (url.endsWith('/public/id/2'))
				return Promise.resolve({ id: 2, theming: {} });
			if (url.endsWith('/public/platform'))
				return Promise.reject(new Error('404'));
			return Promise.resolve({
				id: 1,
				theming: { primaryColor: '#a5000a' }
			});
		});

		const tenant = await apiGetTenantTheming(1);

		expect(tenant.id).toBe(2);
		expect(tenant.theming.primaryColor).toBe('#a5000a');
	});

	it('keeps the Träger as it is when no platform colour can be read', async () => {
		mocks.apiGetAgencyById.mockResolvedValue({ id: 1, tenantId: 2 });
		mocks.fetchData.mockImplementation(({ url }: { url: string }) =>
			url.endsWith('/public/id/2')
				? Promise.resolve({ id: 2, theming: { logo: 'own' } })
				: Promise.reject(new Error('503'))
		);

		const tenant = await apiGetTenantTheming(1);

		expect(tenant).toEqual({ id: 2, theming: { logo: 'own' } });
	});
});
