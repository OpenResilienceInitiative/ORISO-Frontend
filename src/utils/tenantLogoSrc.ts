import getSafeFaviconUrl from './getSafeFaviconUrl';

/** The part of the resolved tenant (`TenantDataInterface`) the logo needs. */
export interface TenantLogoSource {
	theming?: { logo?: string | null } | null;
}

/**
 * The `img[src]` for the Träger (tenant) logo, or undefined when there is none
 * the browser may load.
 *
 * `theming.logo` reaches the tenant context already decoded by
 * `decodeTenantAsset` (`useTenantTheming`), as a base64 `data:image/*` URL or
 * an http(s) address. It is admin-editable content shown to anonymous
 * visitors, so it passes the same gatekeeper as the favicon
 * (`getSafeFaviconUrl`): anything but http(s) and a clean `data:image/*` URL
 * is refused.
 */
export const tenantLogoSrc = (
	tenant: TenantLogoSource | null | undefined
): string | undefined => getSafeFaviconUrl(tenant?.theming?.logo?.trim());

export default tenantLogoSrc;
