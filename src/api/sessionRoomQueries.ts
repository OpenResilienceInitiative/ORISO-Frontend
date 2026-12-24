// Leave room for the path, cookies and bearer token in the HTTP request.
const MAX_ROOM_QUERY_LENGTH = 4096;
export const roomQuery = (ids: string[]) =>
	'?' + new URLSearchParams({ 'roomIds[]': ids.join(',') }).toString();

export function* roomQueries(
	ids: string[]
): Generator<{ ids: string[]; query: string }> {
	const query = roomQuery(ids);
	if (query.length <= MAX_ROOM_QUERY_LENGTH || ids.length < 2) {
		yield { ids, query };
		return;
	}
	// Split at ID boundaries. A single escaped character can occupy several bytes.
	const middle = Math.ceil(ids.length / 2);
	yield* roomQueries(ids.slice(0, middle));
	yield* roomQueries(ids.slice(middle));
}
