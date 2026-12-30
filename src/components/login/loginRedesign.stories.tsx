import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Box, Typography } from '@mui/material';
import { a11yExcept } from '../../../.storybook/a11yExceptions';
import { LocaleSwitchPill } from '../localeSwitch/LocaleSwitchPill';
import { StageMobileHero } from '../stageLayout/StageMobileHero';
import { LoginSecurityExplainer } from './LoginSecurityExplainer';
import { Login } from './Login';
import { Stage } from '../stage/stage';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { TenantContext } from '../../globalState/provider/TenantProvider';
import { LegalLinksProvider } from '../../globalState/provider/LegalLinksProvider';
import { stageAccountCreatedLogin } from '../registration/accountCreatedLogin';

/**
 * Design turn 2d (desktop) / 2e (mobile) for the login screen, part by part.
 *
 * The teaser line under the form and the explainer card it opens ship together
 * here — the card is `LoginSecurityExplainer`, the line lives inside `Login`.
 */
const meta: Meta = {
	title: 'Login/Redesign 2d–2e',
	parameters: {
		docs: {
			description: {
				component:
					'Bausteine des Login-Redesigns 2d/2e: Sprach-Pill, mobiler Kopf, E2E-Erklärkarte. Der Bühneneffekt liegt unter `Stage/Login effects`.\n\nZwei Entwurfsentscheidungen, die hier nicht mehr sichtbar sind, aber den Ausschlag gaben: Das alte `loginForm__securityBanner` war smaragdgrün — der einzige Fremdton der Seite, und eine Warnbox für etwas, das keine Warnung ist. Ersatz ist die ruhige Teaser-Zeile mit dem Link „Warum das extra sicher ist“. Und die Rechtstexte öffnen als Modal statt als zweiter Tab: der Login ist der erste Bildschirm, ein Tabwechsel verliert die Anmeldung. Dort ist noch **keine Beratungsstelle gewählt**, der Hinweis gilt also bewusst auf Plattformebene — der verbindliche Text liegt einen Klick weiter.'
			}
		}
	}
};

export default meta;

const Caption = ({ children }: { children: React.ReactNode }) => (
	<Typography
		sx={{ fontSize: 12, fontWeight: 700, mb: 1.5, color: 'text.secondary' }}
	>
		{children}
	</Typography>
);

export const LanguagePill: StoryObj = {
	name: 'Sprach-Pill (Kopf, Desktop)',
	parameters: {
		docs: {
			description: {
				story: 'Ersetzt im Login-Kopf das react-select-Control. Die Pill versorgt sich selbst aus dem `LocaleContext` — Optionen, aktuelle Sprache und das `lang`-Cookie liegen in der Komponente, sie nimmt keine Daten-Props. `variant="circle"` ist dieselbe Pill als Kreis für den mobilen Kopf.'
			}
		}
	},
	render: () => (
		<Box sx={{ width: 420, minHeight: 380, pt: 1 }}>
			<Caption>Geschlossen und geöffnet (auf „Deutsch“ klicken)</Caption>
			<LocaleSwitchPill />
		</Box>
	)
};

export const MobileHero: StoryObj = {
	name: 'Mobiler Kopf (2e)',
	parameters: {
		docs: {
			description: {
				story: '230 pt roter Kopf: Radial-Gradient und zwei Haarlinien-Ringe, alles CSS. Kein Wellenmuster, kein Canvas, kein Lichtkegel — auf dem Handy wird der Effekt-Code gar nicht erst geladen.'
			}
		}
	},
	render: () => (
		<Box
			sx={{
				width: 390,
				border: '1px solid rgba(0,0,0,.14)',
				borderRadius: 2,
				overflow: 'hidden'
			}}
		>
			<StageMobileHero variant="branding" action={<LocaleGlobe />} />
			<Box
				sx={{
					position: 'relative',
					zIndex: 2,
					mt: '-28px',
					borderRadius: '28px 28px 0 0',
					bgcolor: '#fff',
					boxShadow: '0 -4px 24px rgba(0,0,0,.08)',
					p: 3,
					minHeight: 180
				}}
			>
				<Typography
					sx={{
						fontSize: 22,
						fontWeight: 500,
						textAlign: 'center',
						color: 'var(--m3-on-surface, #1a1c1e)'
					}}
				>
					Anmelden
				</Typography>
			</Box>
		</Box>
	)
};

const LocaleGlobe = () => (
	<Box
		aria-hidden
		component="span"
		sx={{ display: 'flex', color: 'inherit' }}
	>
		<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
			<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-2.95a15.6 15.6 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.9 8ZM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96ZM4.26 14a7.98 7.98 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26Zm.84 2h2.95c.32 1.25.79 2.45 1.38 3.56A7.99 7.99 0 0 1 5.1 16Zm2.95-8H5.1a7.99 7.99 0 0 1 4.33-3.56A15.6 15.6 0 0 0 8.05 8ZM12 19.96A13.9 13.9 0 0 1 10.09 16h3.82A13.9 13.9 0 0 1 12 19.96ZM14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4Zm.23 5.56c.59-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56ZM16.36 14a16.5 16.5 0 0 0 0-4h3.38a7.98 7.98 0 0 1 0 4h-3.38Z" />
		</svg>
	</Box>
);

export const SecurityExplainer: StoryObj = {
	name: 'Erklärkarte „Warum das extra sicher ist“',
	parameters: {
		/* Designed colour (#1338): the "Learn more" link is #a5000a, set apart
		   from the grey protocol line by colour alone (1.8:1). */
		a11y: a11yExcept({
			'link-in-text-block': ['.loginSecurity__protocol a']
		}),
		docs: {
			description: {
				story: 'Fährt an der Stelle des Formulars ein, wenn man die Teaser-Zeile unter dem Login klickt — kein zweiter Bildschirm, kein Tabwechsel. Das Argument ist der Schlüssel, nicht das Schloss: er entsteht auf dem Gerät und bleibt dort, die Server tragen nur Rauschen. Deshalb löst sich das Hex-Rauschen in der Mitte auch nie auf; ein Scrambler, der am Ende Klartext zeigt, würde die gegenteilige Geschichte erzählen. Bei `prefers-reduced-motion` steht es still.'
			}
		}
	},
	render: () => (
		<Box
			sx={{
				width: 560,
				bgcolor: '#fff',
				border: '1px solid rgba(0,0,0,.06)',
				borderRadius: '24px',
				px: 4,
				py: 3
			}}
		>
			<Caption>
				Zurück führt auf das Formular, nicht auf eine neue Seite
			</Caption>
			<LoginSecurityExplainer onBack={() => undefined} />
		</Box>
	)
};

/**
 * The whole screen, rendered from the real `Login` component.
 *
 * MUI breakpoints follow the browser viewport, not this frame — switch
 * Storybook's viewport to a phone to see 2e, or leave it wide for 2d.
 */
const STORY_TENANT = {
	id: 1,
	name: 'Caritas',
	subdomain: 'caritas',
	theming: {},
	licensing: { allowedNumberOfUsers: 1000 },
	settings: {},
	content: {
		impressum:
			'<h2>Angaben gemäß § 5 TMG</h2><p>Diesen Text pflegt der Plattformbetreiber im Admin-Panel unter <strong>Legal</strong>.</p>',
		privacy:
			'<h2>Verantwortliche Stelle</h2><p>Auch dieser Text kommt aus dem Admin-Panel. Pflegt ein Träger nichts, öffnet der Link weiter die externe Seite.</p>'
	}
} as any;

/**
 * The story supplies a tenant with maintained legal texts and the two legal
 * links, because the shared preview has neither — without them the stage shows
 * no links to click and the header CTA (which only appears for a tenant) would
 * be missing.
 */
const LoginScreen = ({ tenant = STORY_TENANT } = {}) => (
	<TenantContext.Provider
		value={{ tenant, setTenant: () => undefined } as any}
	>
		<LegalLinksProvider
			legalLinks={[
				{
					url: '/impressum',
					label: 'login.legal.infoText.impressum'
				},
				{
					url: '/datenschutz',
					label: 'login.legal.infoText.dataprotection',
					registration: true
				}
			]}
		>
			<GlobalComponentContext.Provider value={{ Stage }}>
				<Login />
			</GlobalComponentContext.Provider>
		</LegalLinksProvider>
	</TenantContext.Provider>
);

export const FullScreen: StoryObj = {
	name: '2d / 2e — ganzer Screen',
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Der echte `Login` in der echten `StageLayout`. Ab 1200 pt: Bühne links, Sprach-Pill und Registrierungs-CTA im Kopf. Darunter: 230-pt-Kopf und weißes Sheet. Die Teaser-Zeile unter dem Formular ist hier anklickbar — sie blendet die Erklärkarte ein.'
			}
		}
	},
	render: () => <LoginScreen />
};

export const ConfiguredClaim: StoryObj = {
	name: 'Mandantenspezifischer Claim',
	parameters: { layout: 'fullscreen' },
	render: () => (
		<LoginScreen
			tenant={{
				...STORY_TENANT,
				content: {
					...STORY_TENANT.content,
					claim: 'Wir hören Ihnen zu.'
				}
			}}
		/>
	),
	play: async ({ canvasElement }) => {
		const claims = canvasElement.querySelectorAll(
			'.stage__claim, .stageMobileHero__claim'
		);
		await expect(claims).toHaveLength(2);
		for (const claim of claims)
			await expect(claim).toHaveTextContent('Wir hören Ihnen zu.');
	}
};

/**
 * Stages the handoff a registration leaves behind when it created the account
 * but could not log it in (#1533) — in the initializer, so it is in place
 * before `Login` reads it on its first render.
 */
const LoginAfterAccountCreated = () => {
	React.useState(() => stageAccountCreatedLogin('blaue-wolke'));
	return <LoginScreen />;
};

export const AccountCreatedLoginFailed: StoryObj = {
	name: 'Nach der Registrierung — Konto angelegt, Anmeldung fehlgeschlagen',
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'So kommt eine Person hier an, wenn die Registrierung ihr Konto angelegt hat, die automatische Anmeldung danach aber gescheitert ist (#1533): Ein Hinweis sagt, warum sie hier ist, ihre gerade gewählte User-ID ist schon eingetragen, und der Cursor steht im Passwortfeld. Das Passwort selbst wird nie übergeben.'
			}
		}
	},
	render: () => <LoginAfterAccountCreated />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const notice = await canvas.findByRole('status');
		await expect(notice).toHaveTextContent(
			'Ihr Konto wurde angelegt, aber die automatische Anmeldung hat nicht geklappt.'
		);
		await expect(
			canvasElement.querySelector<HTMLInputElement>('#username')?.value
		).toBe('blaue-wolke');
		await waitFor(() =>
			expect(document.activeElement?.id).toBe('passwordInput')
		);
	}
};

/**
 * ORISO-UserService#1338: the e-mail code step of the real `Login`, reached by
 * signing in against a stubbed Keycloak token endpoint. The stub answers the
 * password grant with the 400 e-mail challenge, the way Keycloak does after it
 * mailed a code; `resend` decides what the second request (the "send new
 * code" link) gets back.
 */
type ResendAnswer = 'challenge' | 'outage' | 'limit';

const jsonResponse = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' }
	});

const TokenEndpointStub = ({
	firstWaitSeconds,
	resend,
	children
}: {
	firstWaitSeconds?: number;
	resend: ResendAnswer;
	children: React.ReactNode;
}) => {
	const [isReady, setIsReady] = React.useState(false);
	React.useLayoutEffect(() => {
		const realFetch = window.fetch;
		let calls = 0;
		window.fetch = (async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			const url = String(
				typeof input === 'string' || input instanceof URL
					? input
					: input.url
			);
			if (!url.includes('/protocol/openid-connect/token')) {
				return realFetch(input as RequestInfo, init);
			}
			calls += 1;
			// Long enough to see that "sent" waits for the answer.
			await new Promise((done) => window.setTimeout(done, 600));
			if (calls > 1 && resend === 'outage') {
				return new Response('', { status: 503 });
			}
			if (calls > 1 && resend === 'limit') {
				return jsonResponse(429, { error: 'invalid_grant' });
			}
			return jsonResponse(400, {
				error: 'invalid_grant',
				error_description: 'Missing totp',
				otpType: 'EMAIL',
				...(calls === 1 && firstWaitSeconds !== undefined
					? { resendAvailableInSeconds: firstWaitSeconds }
					: {})
			});
		}) as typeof window.fetch;
		setIsReady(true);
		return () => {
			window.fetch = realFetch;
		};
	}, [firstWaitSeconds, resend]);
	return isReady ? <>{children}</> : null;
};

const signInUntilEmailCode = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const username = canvasElement.querySelector(
		'#username'
	) as HTMLInputElement;
	const password = canvasElement.querySelector(
		'#passwordInput'
	) as HTMLInputElement;
	await userEvent.type(username, 'berater@example.org');
	await userEvent.type(password, 'story-only{Enter}');
	await waitFor(
		() =>
			expect(
				canvasElement.querySelector('.loginForm__otp--active')
			).not.toBeNull(),
		{ timeout: 4000 }
	);
	return canvas;
};

const resendLink = (canvas: ReturnType<typeof within>) =>
	canvas.getByRole('button', { name: /Neuen Code senden|Send new code/ });

const emailCodeStory = (
	name: string,
	story: string,
	stub: { firstWaitSeconds?: number; resend: ResendAnswer },
	play: StoryObj['play']
): StoryObj => ({
	name,
	parameters: {
		layout: 'fullscreen',
		docs: { description: { story } }
	},
	render: () => (
		<TokenEndpointStub {...stub}>
			<LoginScreen />
		</TokenEndpointStub>
	),
	play
});

export const EmailCodeCountdown = emailCodeStory(
	'E-Mail-Code — ruhig nach dem ersten Code',
	'Direkt nach der Anmeldung wurde ein Code gemailt. Es steht nur da, was zu tun ist. „Kein Code da? Neuen Code senden“ erscheint erst nach 30 s oder nach einem falschen Code; bis dahin bleibt darunter kein leerer Platz.',
	{ resend: 'challenge' },
	async ({ canvasElement }) => {
		const canvas = await signInUntilEmailCode(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByText(/gerade gesendeten E-Mail|email we just sent/)
			).toBeVisible()
		);
		await expect(
			canvas.queryByRole('button', {
				name: /Neuen Code senden|Send new code/
			})
		).toBeNull();
	}
);

export const EmailCodeResent = emailCodeStory(
	'E-Mail-Code — neuer Code gesendet',
	'Wartezeit vorbei (hier vom Server mit `resendAvailableInSeconds: 0` gemeldet), Klick auf den Link: „Neuer Code gesendet“ erscheint erst, wenn Keycloak mit der Challenge geantwortet hat, und die nächste Wartezeit beginnt. Ein zweiter Klick sendet nichts.',
	{ firstWaitSeconds: 0, resend: 'challenge' },
	async ({ canvasElement }) => {
		const canvas = await signInUntilEmailCode(canvasElement);
		await userEvent.click(resendLink(canvas));
		await expect(canvas.getByRole('status')).toBeEmptyDOMElement();
		await waitFor(
			() =>
				expect(canvas.getByRole('status')).toHaveTextContent(
					/Neuer Code gesendet|New code sent/
				),
			{ timeout: 4000 }
		);
		await expect(resendLink(canvas)).toHaveAttribute(
			'aria-disabled',
			'true'
		);
	}
);

export const EmailCodeResendFailed = emailCodeStory(
	'E-Mail-Code — Senden fehlgeschlagen',
	'Keycloak antwortet nicht (hier 503). Statt „gesendet“ steht eine Fehlermeldung im Live-Bereich, und der Link ist sofort wieder nutzbar, weil keine Mail rausging.',
	{ firstWaitSeconds: 0, resend: 'outage' },
	async ({ canvasElement }) => {
		const canvas = await signInUntilEmailCode(canvasElement);
		await userEvent.click(resendLink(canvas));
		await waitFor(
			() =>
				expect(canvas.getByRole('status')).toHaveTextContent(
					/konnte nicht gesendet werden|could not be sent/
				),
			{ timeout: 4000 }
		);
		await expect(resendLink(canvas)).toHaveAttribute(
			'aria-disabled',
			'false'
		);
	}
);

export const EmailCodeResendLimit = emailCodeStory(
	'E-Mail-Code — Grenze erreicht (429)',
	'Mehr als 5 Codes in 15 Minuten: Keycloak antwortet 429 (kommt mit Scheibe 1 von #1338). Der Link erklärt die Grenze, statt einen Ausfall zu melden.',
	{ firstWaitSeconds: 0, resend: 'limit' },
	async ({ canvasElement }) => {
		const canvas = await signInUntilEmailCode(canvasElement);
		await userEvent.click(resendLink(canvas));
		await waitFor(
			() =>
				expect(canvas.getByRole('status')).toHaveTextContent(
					/Zu viele Codes angefordert|Too many codes requested/
				),
			{ timeout: 4000 }
		);
	}
);

/**
 * ORISO-Frontend#1670: an account created with an admin-chosen password keeps
 * Keycloak's `UPDATE_PASSWORD` required action, and the password grant answers
 * it with 400 "Account is not fully set up". The password is right, so the
 * screen must point to the setup link instead of "wrong password".
 */
const SetupIncompleteTokenStub = ({
	children
}: {
	children: React.ReactNode;
}) => {
	const [isReady, setIsReady] = React.useState(false);
	React.useLayoutEffect(() => {
		const realFetch = window.fetch;
		window.fetch = (async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			const url = String(
				typeof input === 'string' || input instanceof URL
					? input
					: input.url
			);
			if (!url.includes('/protocol/openid-connect/token')) {
				return realFetch(input as RequestInfo, init);
			}
			return jsonResponse(400, {
				error: 'invalid_grant',
				error_description: 'Account is not fully set up'
			});
		}) as typeof window.fetch;
		setIsReady(true);
		return () => {
			window.fetch = realFetch;
		};
	}, []);
	return isReady ? <>{children}</> : null;
};

export const SetupIncomplete: StoryObj = {
	name: 'Konto noch nicht eingerichtet (#1670)',
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Ein neu angelegtes Konto mit vom Admin gesetztem Passwort trägt in Keycloak noch die Pflichtaktion „Passwort ändern“. Keycloak antwortet 400 „Account is not fully set up“: Das Passwort stimmt, deshalb verweist die Meldung auf den Einladungslink oder „Passwort vergessen?“ und markiert die Felder nicht als falsch.'
			}
		}
	},
	render: () => (
		<SetupIncompleteTokenStub>
			<LoginScreen />
		</SetupIncompleteTokenStub>
	),
	play: async ({ canvasElement }) => {
		const username = canvasElement.querySelector(
			'#username'
		) as HTMLInputElement;
		const password = canvasElement.querySelector(
			'#passwordInput'
		) as HTMLInputElement;
		await userEvent.type(username, 'neue-beraterin@example.org');
		await userEvent.type(password, 'story-only{Enter}');
		await waitFor(
			() =>
				expect(canvasElement).toHaveTextContent(
					/noch nicht vollständig eingerichtet|not fully set up yet/
				),
			{ timeout: 4000 }
		);
		await expect(canvasElement).not.toHaveTextContent(
			/Benutzername oder Passwort sind nicht korrekt|Username or password are not correct/
		);
	}
};

type SecondFactor = 'none' | 'EMAIL' | 'APP';

/**
 * The red thread: the page stays as it is, the button closes to a fine line,
 * and the line runs on along the form while sign-in is pending. The stub asks
 * for a code first when `secondFactor` is set, then holds the token request.
 */
const HeldSignIn = ({
	mailWaitSeconds,
	holdMs,
	reduceMotion = false,
	secondFactor = 'none',
	children
}: {
	holdMs: number;
	reduceMotion?: boolean;
	/** The password alone is not enough: the stub asks for a code first. */
	secondFactor?: SecondFactor;
	/** After how long a new code is offered; 30 s when left out. */
	mailWaitSeconds?: number;
	children: React.ReactNode;
}) => {
	const [isReady, setIsReady] = React.useState(false);
	React.useLayoutEffect(() => {
		const realFetch = window.fetch;
		const realMatchMedia = window.matchMedia;
		window.fetch = (async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			const url = String(
				typeof input === 'string' || input instanceof URL
					? input
					: input.url
			);
			if (!url.includes('/protocol/openid-connect/token'))
				return realFetch(input as RequestInfo, init);
			const body =
				input instanceof Request
					? await input.clone().text()
					: String(init?.body ?? '');
			if (secondFactor !== 'none' && !body.includes('otp=')) {
				await new Promise((done) => window.setTimeout(done, 1400));
				return jsonResponse(400, {
					error: 'invalid_grant',
					error_description: 'Missing totp',
					otpType: secondFactor,
					...(mailWaitSeconds !== undefined && {
						resendAvailableInSeconds: mailWaitSeconds
					})
				});
			}
			await new Promise((done) => window.setTimeout(done, holdMs));
			return jsonResponse(401, {
				error: 'invalid_grant',
				error_description: 'Invalid user credentials'
			});
		}) as typeof window.fetch;
		if (reduceMotion)
			window.matchMedia = ((query: string) =>
				query.includes('prefers-reduced-motion')
					? ({
							matches: true,
							media: query,
							addEventListener: () => undefined,
							removeEventListener: () => undefined,
							addListener: () => undefined,
							removeListener: () => undefined
						} as unknown as MediaQueryList)
					: realMatchMedia(query)) as typeof window.matchMedia;
		setIsReady(true);
		return () => {
			window.fetch = realFetch;
			window.matchMedia = realMatchMedia;
		};
	}, [holdMs, mailWaitSeconds, reduceMotion, secondFactor]);
	return isReady ? <>{children}</> : null;
};

const fillIn = async (canvasElement: HTMLElement) => {
	await userEvent.type(
		canvasElement.querySelector('#username') as HTMLInputElement,
		'berater@example.org'
	);
	await userEvent.type(
		canvasElement.querySelector('#passwordInput') as HTMLInputElement,
		'story-only'
	);
};

/** Lets the page's own entrance finish, so only the sign-in feedback moves. */
const settle = () =>
	Promise.all(
		document
			.getAnimations()
			.filter(
				(animation) =>
					animation.effect?.getComputedTiming().iterations !==
					Infinity
			)
			.map((animation) => animation.finished.catch(() => undefined))
	);

const AppPlaceholder = () => (
	<Box
		aria-hidden
		sx={{
			position: 'absolute',
			inset: 0,
			display: 'grid',
			gridTemplateColumns: { xs: '1fr', sm: '88px 360px 1fr' },
			background: 'var(--m3-surface-container-low, #faf7f7)'
		}}
	>
		<Box
			sx={{
				display: { xs: 'none', sm: 'block' },
				background: 'var(--m3-surface-container, #f3eded)'
			}}
		/>
		<Box sx={{ p: 2, display: 'grid', gap: 1.5, alignContent: 'start' }}>
			<Typography sx={{ fontWeight: 700, fontSize: 22, mb: 1 }}>
				Posteingang
			</Typography>
			{[0, 1, 2, 3, 4].map((row) => (
				<Box
					key={row}
					sx={{
						height: 64,
						borderRadius: 3,
						background: 'var(--m3-surface-container-lowest, #fff)'
					}}
				/>
			))}
		</Box>
		<Box sx={{ display: { xs: 'none', sm: 'block' } }} />
	</Box>
);

/** Once sign-in "answers", the page parts at its seam as in the app. */
const ThreadSignIn = ({
	loginTakesMs,
	secondFactor
}: {
	loginTakesMs: number;
	secondFactor: SecondFactor;
}) => {
	const page = React.useRef<HTMLDivElement>(null);
	const [opened, setOpened] = React.useState(false);
	React.useEffect(() => {
		const host = page.current;
		if (!host) return;
		let timer = 0;
		const observer = new MutationObserver(() => {
			if (
				timer ||
				!host.querySelector('.loginForm--pending') ||
				// Asked for a code: only the sign-in with the code opens.
				(secondFactor !== 'none' &&
					!host.querySelector<HTMLInputElement>('#otp')?.value)
			)
				return;
			timer = window.setTimeout(async () => {
				const hero = host.querySelector('.stageMobileHero');
				const across = !hero?.getClientRects().length;
				const far = across ? '100vw, 0' : '0, 100dvh';
				const near = across ? '-100vw, 0' : '0, -100dvh';
				document
					.querySelector('.loginThreadLayer')
					?.animate([{ opacity: 1 }, { opacity: 0 }], {
						duration: 100,
						fill: 'forwards'
					});
				host.style.overflow = 'hidden';
				for (const node of [host, host.querySelector('.stageLayout')])
					(node as HTMLElement).style.background = 'none';
				await Promise.all(
					[...host.querySelectorAll('.stageLayout > *')].map(
						(node) =>
							node.animate(
								{
									transform: `translate(${
										node.matches(
											'.stageMobileHero, .stageLayout__stage'
										)
											? near
											: far
									})`
								},
								{
									duration: 560,
									easing: 'cubic-bezier(0.5, 0, 0.2, 1)',
									fill: 'forwards'
								}
							).finished
					)
				);
				setOpened(true);
			}, loginTakesMs);
		});
		observer.observe(host, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['class']
		});
		return () => {
			observer.disconnect();
			window.clearTimeout(timer);
		};
	}, [loginTakesMs, secondFactor]);
	return (
		<Box
			sx={{ position: 'relative', height: '100dvh', overflow: 'hidden' }}
		>
			<AppPlaceholder />
			<Box
				ref={page}
				data-sign-in={opened ? 'opened' : 'login'}
				sx={{
					position: 'relative',
					height: '100%',
					overflow: 'auto',
					background: 'var(--m3-surface-container-low, #faf7f7)'
				}}
			>
				{!opened && <LoginScreen />}
			</Box>
		</Box>
	);
};

const pause = (ms: number) =>
	new Promise((done) => window.setTimeout(done, ms));

/** Fills a field as the browser would, outside the test tools. */
const typeInto = (input: HTMLInputElement, value: string) => {
	Object.getOwnPropertyDescriptor(
		HTMLInputElement.prototype,
		'value'
	)!.set!.call(input, value);
	input.dispatchEvent(new Event('input', { bubbles: true }));
};

/** The story tests look at one round; nobody watches the next ones there. */
const inStoryTest = '__vitest_browser__' in globalThis;

/**
 * Signs in by itself, again and again, so the sign-in can be watched without
 * a click. For looking at it; the other stories run once.
 */
const LoopedSignIn = ({
	secondFactor,
	mailWaitSeconds = 0,
	children
}: {
	secondFactor: SecondFactor;
	mailWaitSeconds?: number;
	children: React.ReactNode;
}) => {
	const host = React.useRef<HTMLDivElement>(null);
	const [round, setRound] = React.useState(1);
	React.useEffect(() => {
		let over = false;
		const run = async () => {
			const page = host.current!;
			const find = <T extends HTMLElement>(selector: string) =>
				page.querySelector<T>(selector)!;
			while (!over && !find('#passwordInput')) await pause(50);
			await settle();
			if (over) return;
			const name = find<HTMLInputElement>('#username');
			const word = find<HTMLInputElement>('#passwordInput');
			typeInto(name, 'berater@example.org');
			word.focus({ preventScroll: true });
			typeInto(word, 'story-only');
			await pause(900);
			if (over) return;
			find<HTMLButtonElement>('.loginForm__actions button').click();
			if (secondFactor !== 'none') {
				while (!over && !find('.loginForm__otp--active'))
					await pause(50);
				// Time to watch the field appear, then the code comes in.
				await pause(2600 + mailWaitSeconds * 1000);
				for (let length = 1; length <= 6 && !over; length++) {
					typeInto(
						find<HTMLInputElement>('#otp'),
						'418205'.slice(0, length)
					);
					await pause(150);
				}
				await pause(500);
				if (over) return;
				find<HTMLButtonElement>('.loginForm__actions button').click();
			}
			while (!over && !find('[data-sign-in="opened"]')) await pause(100);
			await pause(1300);
			if (!over) setRound((done) => done + 1);
		};
		if (round === 1 || !inStoryTest) void run();
		return () => {
			over = true;
		};
	}, [mailWaitSeconds, round, secondFactor]);
	return (
		<div ref={host} key={round} data-round={round}>
			{children}
		</div>
	);
};

type ThreadArgs = {
	loop: boolean;
	mailWaitSeconds?: number;
	loginTakesMs: number;
	reduceMotion: boolean;
	secondFactor: SecondFactor;
};

const layer = () => document.querySelector('.loginThreadLayer');

const ThreadPlay: StoryObj<ThreadArgs>['play'] = async ({ canvasElement }) => {
	const find = (selector: string) => canvasElement.querySelector(selector);
	const button = find('.loginForm__actions button')!;
	await fillIn(canvasElement);
	await settle();
	await userEvent.keyboard('{Enter}');
	await waitFor(() => expect(find('[data-thread="on"]')).not.toBeNull(), {
		timeout: 8000
	});
	// The heading and the button's own label stay, only the steps are read out.
	await expect(find('h2')).toHaveTextContent(/Anmelden|Log ?in|Sign in/i);
	await expect(
		button.querySelector('[data-cy="login-step-word"]')
	).toBeNull();
	await expect(
		within(canvasElement)
			.getAllByRole('status')
			.some((node) => node.textContent)
	).toBe(true);
	await waitFor(
		() => expect(find('[data-sign-in="opened"]')).not.toBeNull(),
		{ timeout: 10000 }
	);
	await waitFor(() => expect(layer()).toBeNull(), { timeout: 2000 });
};

/** Password, then the code: the field appears, works at once, and opens. */
const CodePlay: StoryObj<ThreadArgs>['play'] = async ({ canvasElement }) => {
	const find = (selector: string) => canvasElement.querySelector(selector);
	await fillIn(canvasElement);
	await settle();
	await userEvent.keyboard('{Enter}');
	await waitFor(
		() => expect(find('.loginForm__otp--active')).not.toBeNull(),
		{ timeout: 5000 }
	);
	const code = find('#otp') as HTMLInputElement;
	await waitFor(() => expect(document.activeElement).toBe(code));
	await waitFor(
		() => {
			expect(find('[data-reveal]')).toBeNull();
			expect(layer()).toBeNull();
		},
		{ timeout: 5000 }
	);
	await userEvent.type(code, '418205{Enter}');
	await waitFor(() => expect(find('[data-thread="on"]')).not.toBeNull(), {
		timeout: 5000
	});
	await waitFor(
		() => expect(find('[data-sign-in="opened"]')).not.toBeNull(),
		{ timeout: 10000 }
	);
	await waitFor(() => expect(layer()).toBeNull(), { timeout: 2000 });
};

/** The code typed at once: the field takes it and the reveal gives way. */
const TypeAtOncePlay: StoryObj<ThreadArgs>['play'] = async ({
	canvasElement
}) => {
	const find = (selector: string) => canvasElement.querySelector(selector);
	await fillIn(canvasElement);
	await settle();
	await userEvent.keyboard('{Enter}');
	await waitFor(() => expect(find('[data-reveal]')).not.toBeNull(), {
		timeout: 5000,
		interval: 10
	});
	const code = find('#otp') as HTMLInputElement;
	await userEvent.type(code, '418205');
	await expect(code).toHaveValue('418205');
	await expect(find('[data-reveal]')).toBeNull();
	await waitFor(() => expect(layer()).toBeNull(), { timeout: 1000 });
};

/** The loop has come round once: it opened the app and began again. */
const LoopPlay: StoryObj<ThreadArgs>['play'] = async ({
	args,
	canvasElement
}) => {
	await waitFor(
		() =>
			expect(
				canvasElement.querySelector('[data-round="2"]')
			).not.toBeNull(),
		{ timeout: args.loginTakesMs + 15000 }
	);
};

const threadStory = (
	name: string,
	story: string,
	args: Partial<ThreadArgs>,
	extra: Partial<StoryObj<ThreadArgs>> = {}
): StoryObj<ThreadArgs> => ({
	name,
	args: {
		loginTakesMs: 3000,
		reduceMotion: false,
		loop: false,
		secondFactor: 'none',
		...args
	},
	argTypes: {
		loginTakesMs: {
			name: 'Anmeldung dauert (ms)',
			control: { type: 'range', min: 500, max: 20000, step: 500 }
		},
		reduceMotion: { name: 'Reduzierte Bewegung' },
		loop: { name: 'Im Loop' },
		secondFactor: {
			name: 'Zweiter Faktor',
			options: ['none', 'EMAIL', 'APP'],
			control: { type: 'inline-radio' }
		}
	},
	parameters: { layout: 'fullscreen', docs: { description: { story } } },
	render: ({
		loginTakesMs,
		reduceMotion,
		loop,
		secondFactor,
		mailWaitSeconds
	}) => {
		const page = (
			<ThreadSignIn
				loginTakesMs={loginTakesMs}
				secondFactor={secondFactor}
			/>
		);
		return (
			<HeldSignIn
				key={`${loginTakesMs}-${reduceMotion}-${loop}-${secondFactor}`}
				holdMs={120000}
				mailWaitSeconds={mailWaitSeconds}
				reduceMotion={reduceMotion}
				secondFactor={secondFactor}
			>
				{loop ? (
					<LoopedSignIn
						mailWaitSeconds={mailWaitSeconds}
						secondFactor={secondFactor}
					>
						{page}
					</LoopedSignIn>
				) : (
					page
				)}
			</HeldSignIn>
		);
	},
	play: args.secondFactor ? CodePlay : ThreadPlay,
	...extra
});

const TABLET = { viewport: { value: 'tablet820', isRotated: false } };
const PHONE = { viewport: { value: 'phone390', isRotated: false } };

export const ThreadDesktop = threadStory(
	'Roter Faden — Desktop',
	'Die Seite bleibt stehen. Der Button schließt sich zu einer feinen Linie, die um Passwort- und Namensfeld bis unter die Überschrift läuft. Wo sie vorbeikommt, werden einzelne Zeichen kurz zu 0 und 1. Der Vorhang nimmt sie mit.',
	{}
);

export const ThreadDark = threadStory(
	'Roter Faden — dunkles Theme',
	'Dieselbe Folge im dunklen Theme.',
	{},
	{ globals: { scheme: 'dark' } }
);

export const ThreadTablet = threadStory(
	'Roter Faden — Tablet',
	'Dieselbe Folge auf dem Tablet (820 × 1180).',
	{},
	{ globals: TABLET }
);

export const ThreadPhone = threadStory(
	'Roter Faden — Handy',
	'Dieselbe Folge auf dem Handy (390 px), der Vorhang öffnet von oben nach unten.',
	{},
	{ globals: PHONE }
);

export const ThreadReducedMotion = threadStory(
	'Roter Faden — reduzierte Bewegung',
	'Mit „Bewegung reduzieren“ läuft kein Faden: Der Button nennt still den Schritt.',
	{ reduceMotion: true },
	{
		play: async ({ canvasElement }) => {
			await fillIn(canvasElement);
			await userEvent.keyboard('{Enter}');
			const word = await waitFor(() => {
				const node = canvasElement.querySelector(
					'button [data-cy="login-step-word"]'
				);
				expect(node).not.toBeNull();
				return node!;
			});
			await expect(word).toHaveTextContent(/\S/);
			await expect(layer()).toBeNull();
		}
	}
);

export const ThreadCodeDesktop = threadStory(
	'Roter Faden mit E-Mail-Code — Desktop',
	'Nach dem Passwort zeichnet der Faden das neue Feld und übergibt an den Fokusrahmen. Das Feld ist sofort benutzbar; wer tippt, beendet die Bewegung. „Kein Code da?“ erscheint erst nach der Wartezeit oder nach einem falschen Code.',
	{ secondFactor: 'EMAIL' }
);

export const ThreadCodeApp = threadStory(
	'Roter Faden mit App-Code — Desktop',
	'Mit einem Code aus der Authenticator-App: Von einer E-Mail ist nirgends die Rede.',
	{ secondFactor: 'APP' }
);

export const ThreadCodePhone = threadStory(
	'Roter Faden mit E-Mail-Code — Handy',
	'Dieselbe Folge auf dem Handy (390 px).',
	{ secondFactor: 'EMAIL' },
	{ globals: PHONE }
);

export const ThreadCodeTypedAtOnce = threadStory(
	'Roter Faden mit E-Mail-Code — sofort getippt',
	'Wer den Code sofort eintippt, beendet die Bewegung: Das Feld steht gleich fertig da.',
	{ secondFactor: 'EMAIL' },
	{ play: TypeAtOncePlay }
);

// Always moving: not for the docs page, which shows every story at once.
const LOOPED = { play: LoopPlay, tags: ['!autodocs'] };

export const ThreadLoop = threadStory(
	'Roter Faden — im Loop',
	'Meldet sich von selbst immer wieder an.',
	{ loop: true },
	LOOPED
);

export const ThreadCodeLoop = threadStory(
	'Roter Faden mit Code — im Loop',
	'Meldet sich von selbst immer wieder an, mit Passwort und Code.',
	{ loginTakesMs: 3500, loop: true, secondFactor: 'EMAIL' },
	LOOPED
);

export const ThreadCodeLateLoop = threadStory(
	'Roter Faden mit Code — die E-Mail lässt auf sich warten',
	'Erst steht nur das Codefeld da. Ist die Wartezeit um (hier 3 statt 30 Sekunden), klappt „Kein Code da? Neuen Code senden“ darunter auf.',
	{
		loginTakesMs: 3500,
		loop: true,
		secondFactor: 'EMAIL',
		mailWaitSeconds: 3
	},
	LOOPED
);

/** A story in its own window, scaled to the room there is. */
const StoryWindow = ({
	title,
	story,
	args = '',
	width,
	height
}: {
	title: string;
	story: string;
	args?: string;
	width: number;
	height: number;
}) => {
	const frame = React.useRef<HTMLDivElement>(null);
	const [scale, setScale] = React.useState(0);
	React.useLayoutEffect(() => {
		const node = frame.current!;
		const fit = () => setScale(Math.min(1, node.clientWidth / width));
		const observer = new ResizeObserver(fit);
		observer.observe(node);
		fit();
		return () => observer.disconnect();
	}, [width]);
	return (
		<Box component="figure" sx={{ m: 0, minWidth: 0 }}>
			<Typography
				component="figcaption"
				sx={{ fontWeight: 700, fontSize: 18, mb: 1 }}
			>
				{title}
			</Typography>
			<Box
				ref={frame}
				sx={{ height: height * scale, overflow: 'hidden' }}
			>
				<Box
					component="iframe"
					title={title}
					src={`iframe.html?id=login-redesign-2d-2e--${story}&viewMode=story${args}`}
					sx={{
						width,
						height,
						border: 0,
						transformOrigin: '0 0',
						transform: `scale(${scale})`
					}}
				/>
			</Box>
		</Box>
	);
};

export const ThreadCodeOverview: StoryObj = {
	name: 'Roter Faden mit Code — Übersicht im Loop',
	tags: ['!autodocs', '!test'],
	parameters: { layout: 'fullscreen' },
	render: () => (
		<Box
			sx={{
				p: 2.5,
				display: 'grid',
				gap: 2.5,
				gridTemplateColumns: 'minmax(0, 2.4fr) minmax(0, 1fr)',
				alignItems: 'start'
			}}
		>
			<StoryWindow
				title="E-Mail-Code"
				story="thread-code-loop"
				width={1280}
				height={900}
			/>
			<StoryWindow
				title="Handy"
				story="thread-code-loop"
				width={390}
				height={844}
			/>
			<StoryWindow
				title="E-Mail lässt auf sich warten (3 statt 30 s)"
				story="thread-code-late-loop"
				width={1280}
				height={900}
			/>
			<StoryWindow
				title="App-Code, Handy"
				story="thread-code-loop"
				args="&args=secondFactor:APP"
				width={390}
				height={844}
			/>
			<StoryWindow
				title="App-Code"
				story="thread-code-loop"
				args="&args=secondFactor:APP"
				width={1280}
				height={900}
			/>
		</Box>
	)
};
