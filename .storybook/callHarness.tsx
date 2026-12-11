/**
 * The ORISO-ElementCall proof pages (`harness/*.html`) inside this
 * Storybook: where they are, whether this build has them, and what to say
 * when it does not. Shared by `Call/Views` and `Call/Glass` (#2908).
 *
 * CI builds the pages into `storybook-static/call-harness` (see
 * `.github/actions/call-harness`). Locally, run `yarn build:harness` in an
 * ORISO-ElementCall checkout and copy `dist-harness` to
 * `public/call-harness`, or point `STORYBOOK_CALL_HARNESS_URL` at a running
 * harness server.
 */
import * as React from 'react';
import { isCallProofPage } from '../src/components/designTokens/callHarnessPage';

export const callHarnessBase = (
	(import.meta.env.STORYBOOK_CALL_HARNESS_URL as string | undefined) ||
	'./call-harness'
).replace(/\/+$/, '');

/**
 * Whether the built page is there. Same-origin only: a 404 in a frame
 * would otherwise look like a broken call view.
 */
export const useHarnessPresent = (page: string): boolean | null => {
	const [present, setPresent] = React.useState<boolean | null>(null);
	React.useEffect(() => {
		if (/^https?:/.test(callHarnessBase)) {
			setPresent(true);
			return;
		}
		let live = true;
		fetch(`${callHarnessBase}/harness/${page}.html`)
			.then(async (res) =>
				res.ok ? isCallProofPage(await res.text()) : false
			)
			.catch(() => false)
			.then((ok) => live && setPresent(ok));
		return () => {
			live = false;
		};
	}, [page]);
	return present;
};

export const HarnessMissing: React.FC = () => (
	<p style={{ padding: 24, maxWidth: '65ch' }}>
		The call view pages are not part of this Storybook build. CI adds them
		from ORISO-ElementCall; locally, run <code>yarn build:harness</code>{' '}
		there and copy <code>dist-harness</code> to{' '}
		<code>public/call-harness</code> for <code>npm run storybook</code>, or
		to <code>storybook-static/call-harness</code> for a built Storybook. Or
		set <code>STORYBOOK_CALL_HARNESS_URL</code> to a running harness.
	</p>
);

/** One proof page in a frame, or the note that this build has none. */
export const HarnessFrame: React.FC<{
	page: string;
	query?: string;
	title: string;
	height?: number | string;
}> = ({ page, query, title, height = '100vh' }) => {
	const present = useHarnessPresent(page);
	if (present === null) return null;
	if (!present) return <HarnessMissing />;
	const src = `${callHarnessBase}/harness/${page}.html${query ? `?${query}` : ''}`;
	return (
		<iframe
			key={src}
			title={title}
			src={src}
			style={{ width: '100%', height, border: 0, display: 'block' }}
		/>
	);
};
