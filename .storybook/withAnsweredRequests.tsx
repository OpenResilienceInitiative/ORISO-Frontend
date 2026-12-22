import * as React from 'react';

/**
 * Answers the matching requests of one story and leaves every other request to
 * the preview's own fetch. Installed during render, so the answer is in place
 * before a play function can submit; restored when the story unmounts.
 */
const AnsweredRequests = ({
	method,
	answer,
	children
}: {
	method: string;
	answer: () => Promise<Response>;
	children: React.ReactNode;
}) => {
	const restore = React.useRef<(() => void) | null>(null);
	if (!restore.current) {
		const originalFetch = globalThis.fetch;
		globalThis.fetch = async (input, init) => {
			const requested =
				init?.method ??
				(input instanceof Request ? input.method : 'GET');
			return requested === method ? answer() : originalFetch(input, init);
		};
		restore.current = () => {
			globalThis.fetch = originalFetch;
		};
	}
	React.useEffect(() => () => restore.current?.(), []);
	return <>{children}</>;
};

export const withAnsweredRequests =
	(method: string, answer: () => Promise<Response>) =>
	(Story: React.ComponentType) => (
		<AnsweredRequests method={method} answer={answer}>
			<Story />
		</AnsweredRequests>
	);

/** A refused request, as the services answer a wrong password. */
export const badRequest = () =>
	Promise.resolve(new Response(null, { status: 400 }));

/** A request that never comes back, to hold the busy state. */
export const neverAnswered = () => new Promise<Response>(() => undefined);
