/*
 * Story fixtures for the Träger branding (ORISO-Frontend#2926): a resolved
 * tenant as the tenant context holds it, with logos as base64 data URLs so no
 * story touches the network.
 */
import type { TenantDataInterface } from '../../../globalState/interfaces';

/** A Träger logo as the tenant service may store it: a base64 data URL. */
export const STORY_TRAEGER_LOGO = `data:image/svg+xml;base64,${btoa(
	'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="56" viewBox="0 0 200 56">' +
		'<rect width="56" height="56" rx="12" fill="#00529c"/>' +
		'<path d="M16 28h24M28 16v24" stroke="#ffffff" stroke-width="6"/>' +
		'<text x="68" y="36" font-family="Arial, sans-serif" font-size="20" fill="#1d1b20">Mustertraeger</text>' +
		'</svg>'
)}`;

export const STORY_AGENCY_LOGO = `data:image/svg+xml;base64,${btoa(
	'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="56" viewBox="0 0 200 56">' +
		'<circle cx="28" cy="28" r="26" fill="#2e7d32"/>' +
		'<text x="68" y="36" font-family="Arial, sans-serif" font-size="20" fill="#1d1b20">Beratungsstelle</text>' +
		'</svg>'
)}`;

export const storyTenant = (
	logo: string = STORY_TRAEGER_LOGO
): TenantDataInterface => ({
	id: 7,
	name: 'Musterträger e.V.',
	theming: {
		logo,
		associationLogo: null,
		favicon: '',
		primaryColor: '',
		secondaryColor: ''
	},
	content: {
		claim: 'Online. Anonym. Sicher.',
		impressum: '',
		privacy: '',
		termsAndConditions: '',
		dataPrivacyConfirmation: '',
		termsAndConditionsConfirmation: ''
	}
});
