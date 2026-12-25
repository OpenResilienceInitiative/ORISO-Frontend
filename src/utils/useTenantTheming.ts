import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore
} from 'react';
import { apiGetTenantTheming } from '../api/apiGetTenantTheming';
import { getLinkAgencyId } from './linkAgencyId';
import { TenantContext, useLocaleData } from '../globalState';
import { TenantDataInterface } from '../globalState/interfaces';
import getLocationVariables from './getLocationVariables';
import decodeHTML from './decodeHTML';
import decodeTenantAsset from './decodeTenantAsset';
import getSafeFaviconUrl from './getSafeFaviconUrl';
import applyBrandingFavicon from './applyBrandingFavicon';
import { applyTenantTitle } from '../components/app/sectionFavicon/tabTitle';
import {
	getAuthenticatedTenantId,
	subscribeToAuthenticatedTenant
} from './authenticatedTenant';
import { useAppConfig } from '../hooks/useAppConfig';
import {
	applyPreviewFromLocation,
	applyTenantPalette,
	isThemePreviewRoute,
	resetTenantPalette,
	resetThemePreviewPalette
} from './theme/applyTenantTheme';
import type { ContrastLevel } from './theme/orisoScheme';
import { captureHeadLook } from './tenantHeadLook';

const getOrCreateHeadNode = (
	tagName: string,
	attributes?: Record<string, string>
) => {
	let selector = tagName;
	if (attributes) {
		selector += '[';
		selector += Object.entries(attributes)
			.map(([key, value]) => `${key}="${value}"`)
			.join(' ');
		selector += ']';
	}

	let node = document.querySelector(selector);
	if (!node) {
		node = document.createElement(tagName);
		if (attributes) {
			Object.entries(attributes).forEach(([key, value]) => {
				node.setAttribute(key, value);
			});
		}
		document.head.appendChild(node);
	}

	return node;
};

const applyBranding = (tenant: TenantDataInterface) => {
	if (tenant.theming) {
		getOrCreateHeadNode('meta', { name: 'theme-color' }).setAttribute(
			'content',
			tenant.theming.primaryColor
		);

		// The uploaded favicon has to reach anonymous visitors too — the login,
		// password-reset, invite, DPA-sign and registration routes all render
		// under this hook's provider, so applying it here covers them. Anything
		// getSafeFaviconUrl refuses (wrong scheme, still-encoded payload) leaves
		// the built-in icon in place rather than replacing it with a broken one.
		const favicon = getSafeFaviconUrl(tenant.theming.favicon);
		if (favicon) {
			applyBrandingFavicon(favicon);
		}
	}

	if (tenant.name) {
		applyTenantTitle(tenant.name);
		getOrCreateHeadNode('meta', { property: 'og:title' }).setAttribute(
			'content',
			tenant.name
		);
	}
	if (tenant.content?.claim) {
		getOrCreateHeadNode('meta', { name: 'description' }).setAttribute(
			'content',
			tenant.content.claim
		);
		getOrCreateHeadNode('meta', {
			property: 'og:description'
		}).setAttribute('content', tenant.content.claim);
	}
};

interface TenantThemeOptions {
	scheme?: 'light' | 'dark';
	textSize?: number;
	contrast?: ContrastLevel;
	location?: Pick<Location, 'pathname' | 'search'>;
	ownsPalette?: boolean;
}

const useTenantTheming = ({
	scheme,
	textSize = 100,
	contrast = 'standard',
	location = window.location,
	ownsPalette = true
}: TenantThemeOptions = {}) => {
	const settings = useAppConfig();
	const tenantContext = useContext(TenantContext);
	const { locale } = useLocaleData();
	const { subdomain } = getLocationVariables();
	const previewSearch = isThemePreviewRoute(location.pathname)
		? location.search
		: null;
	// Resolved from the access token, so it is `null` for an anonymous visitor
	// and the user's own tenant once they sign in. The providers above the
	// router do not remount on login, so without this the app would keep
	// serving the tenant it resolved on the login screen.
	const authenticatedTenantId = useSyncExternalStore(
		subscribeToAuthenticatedTenant,
		getAuthenticatedTenantId
	);
	// The Beratungsstelle a shared link names. Read from the address, not the
	// router: this hook also runs above the router (#1689).
	const linkAgencyId = authenticatedTenantId
		? null
		: getLinkAgencyId(window.location.search);
	const tenantScope = `${authenticatedTenantId ?? ''}|${linkAgencyId ?? ''}`;
	const personal = scheme !== undefined && previewSearch === null;
	const [entryPath] = useState(location.pathname);
	const keepEntryCanvas = !personal && location.pathname === entryPath;
	const appliedContrast = personal ? contrast : 'standard';
	const [paletteSource, setPaletteSource] = useState<{
		scope: string;
		theming: TenantDataInterface['theming'];
	}>();

	useLayoutEffect(() => {
		if (!ownsPalette) return;
		const root = document.documentElement;
		// A failed guest sign-in can return to login before a palette arrives.
		if (!keepEntryCanvas) delete root.dataset.orisoCallEntry;
		if (personal) {
			root.dataset.orisoPersonalScheme = scheme;
			root.dataset.orisoContrastLevel = appliedContrast;
		} else {
			delete root.dataset.orisoPersonalScheme;
			delete root.dataset.orisoContrastLevel;
		}
		if (personal && textSize > 100) {
			root.dataset.orisoPersonalTextSize = String(textSize);
		} else {
			delete root.dataset.orisoPersonalTextSize;
		}
		if (!personal || textSize === 100)
			root.style.removeProperty('--oriso-personal-text-scale');
		else
			root.style.setProperty(
				'--oriso-personal-text-scale',
				String(textSize / 100)
			);
	}, [
		scheme,
		textSize,
		personal,
		appliedContrast,
		ownsPalette,
		keepEntryCanvas
	]);

	useLayoutEffect(() => {
		if (!ownsPalette) return;
		resetThemePreviewPalette();
		if (previewSearch !== null) {
			resetTenantPalette();
			if (applyPreviewFromLocation(previewSearch)) return;
		}
		const theming =
			paletteSource?.scope === tenantScope
				? paletteSource.theming
				: undefined;
		if (
			!applyTenantPalette(
				theming,
				document.documentElement,
				personal ? scheme : undefined,
				appliedContrast
			)
		)
			resetTenantPalette();
	}, [
		paletteSource,
		scheme,
		tenantScope,
		previewSearch,
		personal,
		appliedContrast,
		ownsPalette
	]);

	const [isLoadingTenant, setIsLoadingTenant] = useState(
		settings.useTenantService
	);
	// Which request the state currently in the context was resolved for: the
	// signed-in tenant and, before sign-in, the link's agency (#1782). Only
	// meaningful once a resolution has succeeded.
	const appliedTenantId = useRef<string | undefined>(undefined);
	// Takes the document back to the look it had before a tenant was applied.
	// Set by the first apply, spent by the first restore (#1788).
	const restoreDefaultLook = useRef<(() => void) | null>(null);

	const resetLook = useCallback(() => {
		restoreDefaultLook.current?.();
		restoreDefaultLook.current = null;
	}, []);

	const cypressTenantEnabled = useMemo(
		() => (window as any).Cypress?.env('TENANT_ENABLED'),
		[]
	);

	const onTenantServiceResponse = useCallback(
		(tenant: TenantDataInterface) => {
			if (!subdomain && cypressTenantEnabled !== '1') {
				/* A host without a tenant subdomain (localhost, a bare
				   domain) keeps the app config as its settings — but the
				   tenant service still answers with the feature flags the
				   admin set, and nothing else carries them. Without this
				   merge `featureGroupChatV2Enabled` was never true here, so a
				   group link's assignment never fired on a single-domain
				   stand (#974, #1216). App config wins where both speak. */
				tenantContext?.setTenant({
					settings: { ...(tenant?.settings ?? {}), ...settings },
					// The recipient scope of internal chats (#1772) is not a
					// feature flag but still only the tenant service knows it.
					...(tenant?.internalGroupChat && {
						internalGroupChat: tenant.internalGroupChat
					}),
					// The avatar sets the admin chose (ORISO-Admin#1527): only
					// these, the single-domain stand keeps the app's own look.
					theming: {
						avatarSetAskers: tenant?.theming?.avatarSetAskers,
						avatarSetCounsellors:
							tenant?.theming?.avatarSetCounsellors
					}
				} as any);
			} else {
				// ToDo: See VIC-428 + VIC-427
				const decodedTenant = JSON.parse(JSON.stringify(tenant));

				// Branding assets go through decodeTenantAsset, not decodeHTML:
				// they end up in img[src] / link[href] and must not take a
				// detour through innerHTML. The optional chaining matters on the
				// anonymous path — a restricted tenant payload without theming
				// or content used to throw here, which silently dropped the
				// whole theming (favicon, title, palette) for logged-out
				// visitors.
				if (decodedTenant.theming) {
					decodedTenant.theming.logo = decodeTenantAsset(
						tenant.theming?.logo
					);
					decodedTenant.theming.associationLogo = decodeTenantAsset(
						tenant.theming?.associationLogo
					);
					decodedTenant.theming.favicon = decodeTenantAsset(
						tenant.theming?.favicon
					);
				}
				if (decodedTenant.content?.claim) {
					decodedTenant.content.claim = decodeHTML(
						tenant.content.claim
					);
				}
				if (tenant.name) {
					decodedTenant.name = decodeHTML(tenant.name);
				}

				restoreDefaultLook.current ??= captureHeadLook();
				applyBranding(decodedTenant);
				if (ownsPalette) {
					setPaletteSource({
						scope: tenantScope,
						theming: decodedTenant.theming
					});
				}
				tenantContext?.setTenant(decodedTenant);
			}
			return;
		},
		[
			settings,
			subdomain,
			tenantContext,
			cypressTenantEnabled,
			tenantScope,
			ownsPalette
		]
	);

	useEffect(() => {
		if (!settings.useTenantService) {
			return;
		}

		// Sign-in and sign-out start a second resolution while the first may
		// still be in flight. Whoever answers last would otherwise win: a slow
		// anonymous response landing after the signed-in one puts the
		// subdomain tenant back, which is the leak this hook exists to close.
		let active = true;
		const requestedTenantId = tenantScope;

		// The switch starts the moment the token changes, not when the answer
		// arrives. Until then the context would still hand out the previous
		// Träger's branding and feature flags, so it is emptied up front and
		// consumers read `null` for the duration. `undefined` means "never
		// resolved" and is left alone, so the first load still shows its
		// loading state instead of a hard "no tenant".
		if (
			appliedTenantId.current !== undefined &&
			appliedTenantId.current !== requestedTenantId
		) {
			setIsLoadingTenant(true);
			resetLook();
			tenantContext?.setTenant(null as any);
		}

		apiGetTenantTheming(linkAgencyId)
			.then((tenant) => {
				if (!active) {
					return;
				}
				appliedTenantId.current = requestedTenantId;
				onTenantServiceResponse(tenant);
			})
			.catch(() => {
				if (!active) {
					return;
				}
				// The tenant changed and the new one could not be resolved.
				// Keeping the previous one would go on serving another
				// Träger's branding and feature flags to this counsellor, so
				// the app serves none: consumers read `null` and gate every
				// tenant feature off rather than guessing.
				if (appliedTenantId.current !== requestedTenantId) {
					appliedTenantId.current = requestedTenantId;
					resetLook();
					setPaletteSource(undefined);
					tenantContext?.setTenant(null as any);
				}
			})
			.finally(() => {
				if (!active) {
					return;
				}
				setIsLoadingTenant(false);
			});

		return () => {
			active = false;
		};
		// False positive
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		tenantContext?.setTenant,
		subdomain,
		locale,
		authenticatedTenantId,
		linkAgencyId
	]);

	return isLoadingTenant;
};

export default useTenantTheming;
