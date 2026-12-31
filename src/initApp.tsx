import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { getRuntimeConfigProblems } from './resources/scripts/runtimeConfig';
import {
	ConfigurationError,
	reportRuntimeConfigProblems
} from './components/configurationError/ConfigurationError';
import { loadChunk } from './utils/chunkLoadRecovery';
import {
	protectedId,
	restoreSession
} from './components/sessionCookie/protectedSession';
import { resumeClosingAnimation } from './components/transition/closing/playClosingAnimation';
import {
	captureGroupChatInvite,
	watchGroupChatInviteFragment
} from './components/groupChat/captureGroupChatInvite';

// ORISO-Frontend#1684: a self-help group invite's secret token leaves the
// address before the router, any request or the request log can read it. It is
// kept for this tab; the address keeps only the group number.
captureGroupChatInvite();
watchGroupChatInviteFragment();

// ORISO-Frontend#1737: a waiting room that replaced the whole page handed its
// closing animation over. The cover goes up here, before the (large) app chunk
// is even requested, and the reveal plays once the chat shows its field. It
// never waits for the app, and a failure here never stops the app.
resumeClosingAnimation().catch(() => undefined);

// ORISO-Helm#368: a deployed build never guesses a service URL. The check runs
// before any app module is evaluated, because some of them read required keys
// at import time. The dev server proxies API calls same-origin, so only
// production builds are gated.
const problems =
	process.env.NODE_ENV === 'production' ? getRuntimeConfigProblems() : [];

if (problems.length > 0) {
	reportRuntimeConfigProblems(problems);
	const container = document.getElementById('appRoot');
	if (container) {
		createRoot(container).render(
			<ConfigurationError problems={problems} />
		);
	}
} else {
	// The Compound styles go first, then the app-wide base and utility styles;
	// component styles override both. Asked for in this order, the stylesheets
	// are linked in this order with every bundler. All three load side by side,
	// but the app renders only once both stylesheets are there.
	const start = () =>
		loadChunk(async () => {
			const compoundStyles = import('./compound.css');
			const baseStyles = import('./resources/styles/styles.scss');
			const [{ renderApp }] = await Promise.all([
				import('./startApp'),
				compoundStyles,
				baseStyles
			]);
			renderApp(document.getElementById('appRoot'));
		});
	if (protectedId()) {
		// An invite must not be redeemed as a second guest when an existing
		// login is temporarily unavailable. Leave the selector intact for retry.
		void restoreSession().then(start, () => {
			window.location.replace('/error.500.html');
		});
	} else {
		void start();
	}
}
