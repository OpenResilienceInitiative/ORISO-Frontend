/**
 * The `aid` of a shared link as it arrives. A link pasted into a sentence, or
 * passed on by a messenger, often gains characters behind the number (`2de`,
 * `2.`, `2)`), and the server answers such an id with 400. The leading digits
 * are the agency; without any the link names none.
 */
export const normalizeLinkAgencyId = (value?: string | null): string | null =>
	/^\s*(\d+)/.exec(value ?? '')?.[1] ?? null;

/**
 * The Beratungsstelle a shared link names (`?aid=`), on a group invitation
 * or an agency's registration link. Anything but a positive id is no link.
 */
export const getLinkAgencyId = (search: string): number | null => {
	const id = Number(
		normalizeLinkAgencyId(new URLSearchParams(search).get('aid'))
	);
	return Number.isInteger(id) && id > 0 ? id : null;
};
