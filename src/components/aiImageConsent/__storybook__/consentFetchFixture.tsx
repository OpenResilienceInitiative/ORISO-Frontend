import * as React from 'react';
import type { MediaAiConsent } from '../../../api/apiMediaAiConsent';
import { forgetMediaAiConsents } from '../mediaAiConsentStore';

/**
 * Stories only: answers the UserService consent endpoint (#2976) from
 * memory, so the "Einwilligungen" row can be opened, revoked and given
 * without a server. Every other request goes to the previous fetch.
 */
export const ConsentFetchFixture = ({
	initial,
	children
}: {
	initial: MediaAiConsent;
	children: React.ReactNode;
}) => {
	// The rows ask the endpoint only once their dialog opens, after mount,
	// so the stand-in is in place in time.
	React.useEffect(() => {
		let stored = initial;
		const json = (body: MediaAiConsent) =>
			new Response(JSON.stringify(body), {
				status: 200,
				headers: { 'content-type': 'application/json' }
			});
		const previousFetch = globalThis.fetch;
		forgetMediaAiConsents();
		globalThis.fetch = async (input, init) => {
			const request = input instanceof Request ? input : null;
			const url = new URL(
				request ? request.url : String(input),
				window.location.origin
			);
			if (!url.pathname.endsWith('/service/users/media-ai-consent')) {
				return previousFetch(input, init);
			}
			const method = (
				request?.method ??
				init?.method ??
				'GET'
			).toUpperCase();
			const now = new Date().toISOString();
			if (method === 'PUT') {
				stored = {
					...stored,
					consented: true,
					consentedAt: now,
					revokedAt: null
				};
			} else if (method === 'DELETE') {
				stored = { ...stored, consented: false, revokedAt: now };
			}
			return json(stored);
		};
		return () => {
			globalThis.fetch = previousFetch;
			forgetMediaAiConsents();
		};
	}, [initial]);
	return <>{children}</>;
};
