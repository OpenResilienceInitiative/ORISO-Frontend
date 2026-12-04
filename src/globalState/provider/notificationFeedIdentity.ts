/**
 * Keeps the notification feed's identity when a refresh brings nothing new
 * (B8, call performance).
 *
 * The feed is polled every 15 s and refreshed after live Matrix events. Each
 * answer is parsed into new objects, so the merged feed was a new array every
 * time even when nothing had changed, and the provider re-rendered all of its
 * context consumers. Unchanged rows keep their previous object, and an
 * unchanged feed keeps its previous array, so React can skip the update.
 */
export const keepUnchangedFeed = <T extends { id: string }>(
	next: T[],
	existing: T[]
): T[] => {
	if (next === existing) return existing;
	const previous = new Map(existing.map((item) => [item.id, item]));
	let unchanged = next.length === existing.length;
	const stable = next.map((item, index) => {
		const old = previous.get(item.id);
		const kept =
			old !== undefined &&
			(old === item || JSON.stringify(old) === JSON.stringify(item))
				? old
				: item;
		if (unchanged && existing[index] !== kept) unchanged = false;
		return kept;
	});
	return unchanged ? existing : stable;
};
