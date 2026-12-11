import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';
import { endpoints } from '../resources/scripts/endpoints';
import { TenantDataInterface } from '../globalState/interfaces';
import { getAuthenticatedTenantId } from '../utils/authenticatedTenant';
import { apiGetAgencyById } from './apiGetAgencyId';
import {
	readTenantSeeds,
	type TenantThemingSeedFields
} from '../utils/theme/applyTenantTheme';

/** Test seam: forget the agencies already asked for. */
export const resetLinkTenantCache = () => linkTenants.clear();

const fetchTenant = (url: string): Promise<TenantDataInterface> =>
	fetchData({
		url,
		method: FETCH_METHODS.GET,
		skipAuth: true,
		responseHandling: [FETCH_ERRORS.CATCH_ALL]
	});

/** The colour fields a Träger can change; everything else stays its own. */
const COLOUR_FIELDS = [
	'primaryColor',
	'accent',
	'signal',
	'darkModeMainColor',
	'darkModeAccentColor',
	'greyWarmth'
] as const satisfies readonly (keyof TenantThemingSeedFields)[];

/* The platform admin's colours (TenantService#416, tenant 0 with gaps filled
   from the main Träger). An installation without that endpoint or without a
   platform colour falls back to the main tenant. */
const fetchPlatformColours =
	async (): Promise<TenantThemingSeedFields | null> => {
		for (const path of ['public/platform', 'public/']) {
			const theming: TenantThemingSeedFields | undefined =
				await fetchTenant(`${endpoints.tenantServiceBase}/${path}`)
					.then((tenant) => tenant?.theming)
					.catch(() => undefined);
			if (readTenantSeeds(theming)) return theming;
		}
		return null;
	};

/* Frank, 1 Dec 2026 (W2/W8): what the platform admin sets applies. A Träger
   that changed its colours keeps them; one without a colour of its own shows
   the platform admin's instead of the compiled default, before sign-in and
   after. A payload without theming is no branding answer and stays as is. */
const withPlatformColours = async (
	tenant: TenantDataInterface
): Promise<TenantDataInterface> => {
	if (!tenant?.theming || readTenantSeeds(tenant.theming)) return tenant;
	const platform = await fetchPlatformColours();
	if (!platform) return tenant;
	// A Träger's own warmth (0 included) stays, as TenantService keeps it.
	const ownWarmth =
		'greyWarmth' in tenant.theming && tenant.theming.greyWarmth != null;
	const colours: Partial<TenantThemingSeedFields> = {};
	for (const field of COLOUR_FIELDS) {
		if (!(field in platform) || (field === 'greyWarmth' && ownWarmth))
			continue;
		Object.assign(colours, { [field]: platform[field] });
	}
	return { ...tenant, theming: { ...tenant.theming, ...colours } };
};

const fetchTenantWithPlatformColours = (url: string) =>
	fetchTenant(url).then(withPlatformColours);

export const apiGetPublicTenantById = (
	tenantId: number
): Promise<TenantDataInterface> =>
	fetchTenantWithPlatformColours(
		`${endpoints.tenantServiceBase}/public/id/${tenantId}`
	);

/* Both theming hooks resolve on load. They share the whole link
   resolution — agency, tenant and the fallback to the subdomain tenant — so
   one of them failing cannot overwrite the tenant the other one found. A
   miss is not kept: ask again next time. */
const linkTenants = new Map<number, Promise<TenantDataInterface>>();

const getLinkTenant = (agencyId: number) => {
	if (!linkTenants.has(agencyId)) {
		let missed = false;
		const pending = apiGetAgencyById(agencyId)
			.then((agency) =>
				agency?.tenantId && agency.tenantId > 0
					? apiGetPublicTenantById(agency.tenantId)
					: null
			)
			.catch(() => null)
			.then((tenant) => {
				if (tenant) return tenant;
				missed = true;
				return fetchTenantWithPlatformColours(
					`${endpoints.tenantServiceBase}/public/`
				);
			})
			.finally(() => {
				if (missed) linkTenants.delete(agencyId);
			});
		linkTenants.set(agencyId, pending);
	}
	return linkTenants.get(agencyId)!;
};

export const apiGetTenantTheming = async (
	linkAgencyId: number | null = null
): Promise<TenantDataInterface> => {
	// One reader of the tenant claim for the whole app: the same value decides
	// which tenant is fetched here and when `useTenantTheming` re-resolves it.
	// Two readers that disagree would either loop or never refresh.
	const tenantId = getAuthenticatedTenantId();
	if (tenantId) {
		return apiGetPublicTenantById(tenantId);
	}

	/* Before sign-in the shared link already says whose it is: a visitor
	   who is not registered yet sees the Träger of the Beratungsstelle the
	   link names, not the platform's main tenant (#1689). A link that
	   resolves to nothing keeps the old answer. */
	return linkAgencyId
		? getLinkTenant(linkAgencyId)
		: fetchTenantWithPlatformColours(
				`${endpoints.tenantServiceBase}/public/`
			);
};
