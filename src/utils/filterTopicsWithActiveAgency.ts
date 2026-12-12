/**
 * Only topics with at least one active agency are offered (Frank, 11 Dec 2026,
 * FE#2926). `availableTopicIds` is `null` when that answer is unknown (older
 * backend, failed request) and empty when AgencyService could not tell (it
 * answers `[]` while TenantService is down): then every topic stays, so
 * nobody is stranded.
 * `keepTopicIds` stay regardless, e.g. a topic a counsellor suggested.
 */
export const filterTopicsWithActiveAgency = <T extends { id: number }>(
	topics: T[],
	availableTopicIds: readonly number[] | null | undefined,
	keepTopicIds: readonly (number | null | undefined)[] = []
): T[] => {
	if (!availableTopicIds?.length) {
		return topics;
	}
	const offered = new Set<number>(availableTopicIds);
	keepTopicIds.forEach((id) => {
		if (id != null) offered.add(id);
	});
	return topics.filter(({ id }) => offered.has(id));
};
