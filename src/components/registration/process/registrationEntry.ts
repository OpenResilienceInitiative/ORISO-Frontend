/** How the person came, so UserService knows which centre check applies (ADR-040 decision 10). */
export type RegistrationEntry = { slug: string } | { aid: number } | null;

/**
 * A link address `/l/<slug>` names its slug; a centre preselected otherwise (`?aid=`, a
 * counsellor's link) names the centre; a centre chosen in "Beratungsstelle wählen" names nothing,
 * and the server matches it again.
 */
export const registrationEntry = (
	search: string,
	{
		agencyId,
		viaConsultantLink = false
	}: { agencyId?: number; viaConsultantLink?: boolean }
): RegistrationEntry => {
	const params = new URLSearchParams(search);
	const slug = params.get('link')?.trim();
	if (slug) return { slug };
	const aid = Number(params.get('aid'));
	if (Number.isInteger(aid) && aid > 0) return { aid };
	if (viaConsultantLink && agencyId) return { aid: agencyId };
	return null;
};
