/** Who wrote a marked passage: the display name of its message, or ''. */
export const passageAuthorLookup =
	(
		messages:
			| ReadonlyArray<{ _id?: string; displayName?: string | null }>
			| null
			| undefined
	) =>
	(eventId: string): string =>
		messages?.find((candidate) => candidate._id === eventId)?.displayName ||
		'';
