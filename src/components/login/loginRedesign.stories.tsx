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
	await canvas.findByRole(
		'button',
		{ name: /Neuen Code senden|Send new code/ },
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
	'E-Mail-Code — Wartezeit nach dem ersten Code',
	'Direkt nach der Anmeldung wurde ein Code gemailt. Der Link zählt 30 s herunter („Neuen Code senden (0:27)“) und sendet in der Zeit nichts — ein Klick bleibt wirkungslos, der Fokus bleibt auf dem Link (`aria-disabled`, nicht `disabled`). Darunter: „Nur der zuletzt gesendete Code gilt.“',
	{ resend: 'challenge' },
	async ({ canvasElement }) => {
		const canvas = await signInUntilEmailCode(canvasElement);
		const link = resendLink(canvas);
		await expect(link).toHaveAttribute('aria-disabled', 'true');
		await expect(link.textContent).toMatch(/\(0:(30|29|28)\)/);
		await waitFor(() =>
			expect(
				canvas.getByText(
					/Nur der zuletzt gesendete Code gilt|Only the most recently sent code is valid/
				)
			).toBeVisible()
		);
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

/**
 * Sign-in feedback (#2446): the heading names the real step of the sign-in
 * ("Verbindung sichern", "Zugang prüfen", …), the button counts the steps, and
 * the rest of the form re-encodes calmly into signs. The
 * stub holds the token request for `holdMs` and then rejects it, so the
 * sequence plays on the real form and the form comes back untouched.
 * `pace` stretches the whole timeline (4 = four times slower).
 */
const HeldSignIn = ({
	holdMs,
	pace = 1,
	reduceMotion = false,
	children
}: {
	holdMs: number;
	pace?: number;
	reduceMotion?: boolean;
	children: React.ReactNode;
}) => {
	const [isReady, setIsReady] = React.useState(false);
	React.useLayoutEffect(() => {
		const realFetch = window.fetch;
		const realMatchMedia = window.matchMedia;
		const root = document.documentElement;
		root.style.setProperty('--login-matrix-pace', String(pace));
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
			root.style.removeProperty('--login-matrix-pace');
		};
	}, [holdMs, pace, reduceMotion]);
	return isReady ? <>{children}</> : null;
};

type ReencodeArgs = {
	holdMs: number;
	pace: number;
	reduceMotion: boolean;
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

/** Every line the sequence touches, with its place inside the form. */
const readLines = (form: HTMLElement) => {
	const origin = form.getBoundingClientRect();
	return Array.from(
		form.querySelectorAll<HTMLElement>(
			'h2, label, p, .loginForm__actions, .loginForm__register__separator > span, button:not(.loginForm__actions button)'
		),
		(node) => {
			const { x, y, width, height } = node.getBoundingClientRect();
			return {
				text: node.innerText,
				box: [x - origin.x, y - origin.y, width, height]
			};
		}
	).filter(({ text }) => text.trim());
};

const reencodeStory = (
	name: string,
	story: string,
	args: Partial<ReencodeArgs>,
	extra: Partial<StoryObj<ReencodeArgs>> = {}
): StoryObj<ReencodeArgs> => ({
	name,
	args: {
		holdMs: 6000,
		pace: 1,
		reduceMotion: false,
		...args
	},
	argTypes: {
		holdMs: {
			name: 'Anmeldung antwortet nach (ms)',
			control: { type: 'range', min: 500, max: 20000, step: 500 }
		},
		pace: {
			name: 'Zeitlupe (1 = normal)',
			control: { type: 'range', min: 1, max: 8, step: 1 }
		},
		reduceMotion: { name: 'Reduzierte Bewegung' }
	},
	parameters: {
		layout: 'fullscreen',
		docs: { description: { story } }
	},
	render: ({ holdMs, pace, reduceMotion }) => (
		<HeldSignIn
			key={`${holdMs}-${pace}-${reduceMotion}`}
			holdMs={holdMs}
			pace={pace}
			reduceMotion={reduceMotion}
		>
			<LoginScreen />
		</HeldSignIn>
	),
	...extra
});

export const ReencodeSignIn = reencodeStory(
	'Anmelden — Schritt-Wörter und Zeichen',
	'Benutzername und Passwort eingeben und „Anmelden“ drücken. Die Überschrift nennt sofort den echten Schritt („Verbindung sichern“, dann „Zugang prüfen“, solange der Server Name und Passwort prüft), der Button zieht sich zu einer kleinen Pille mit laufenden Zeichen zusammen. Name und Passwort werden zu Zeichen, danach die übrigen Wörter an zufälligen Stellen, ruhig und langsam. Icons werden zu kleinen Zeichenrastern, Feldränder zu Strichen und Zeichen, und über die helle Fläche ziehen wenige, feine Zeichensträhnen. Nach „Anmeldung antwortet nach“ lehnt der Stub ab: alles blendet sanft aus, und das Formular steht wieder genau so da wie vorher, nur mit der Fehlermeldung.',
	{ holdMs: 2500 },
	{
		play: async ({ canvasElement }) => {
			const form =
				canvasElement.querySelector<HTMLElement>('.loginForm')!;
			const canvas = within(canvasElement);
			const buttonName = canvas.getByRole('button', {
				name: /^(Anmelden|Login|Log in|Sign in)$/i
			});
			const name = buttonName.textContent;
			await fillIn(canvasElement);
			await settle();
			const before = readLines(form);
			const visibleBefore = Array.from(
				form.querySelectorAll('h2, label, button, p'),
				(node) => [node, node.checkVisibility()] as const
			);
			await userEvent.keyboard('{Enter}');
			// The heading names the first real step at once, the button gathers.
			const word = () =>
				form.querySelector('h2 [data-cy="login-step-word"]')
					?.textContent ?? '';
			await waitFor(() => expect(word()).not.toBe(''));
			const first = word();
			await expect(
				buttonName.querySelector('[data-cy="login-button-gather"]')
			).not.toBeNull();
			await expect(
				buttonName.querySelector('[data-cy="login-step-word"]')
			).toBeNull();
			// Heading and button are not turned into signs; the rest is, on
			// the real nodes …
			await waitFor(() =>
				expect(
					form.querySelector('label .loginMatrixGlyph')
				).not.toBeNull()
			);
			await expect(form.querySelector('h2 .loginMatrixGlyph')).toBeNull();
			await expect(
				buttonName.querySelector('.loginMatrixGlyph')
			).toBeNull();
			// … and while the server checks, the next real step follows.
			await waitFor(() => expect(word()).not.toBe(first), {
				timeout: 2000
			});
			// … with no overlay, no canvas and no layout jump.
			const panel = form.closest('.stageLayout__contentWrapper') ?? form;
			await expect(panel.querySelector('canvas')).toBeNull();
			const during = readLines(form);
			// Under one pixel: splitting a word into letters drops its kerning
			// pairs, which can widen a line by a fraction of a pixel.
			for (const [index, line] of before.entries())
				for (const [side, value] of line.box.entries())
					await expect(
						Math.abs((during[index]?.box[side] ?? NaN) - value)
					).toBeLessThan(1);
			// The accessible name never changes: digits are decoration.
			await expect(buttonName).toHaveAccessibleName(name!);
			// When the request ends, the page is the static page again.
			await waitFor(
				() =>
					expect(form.querySelector('.loginMatrixGlyph')).toBeNull(),
				{ timeout: 6000 }
			);
			await expect(
				form.querySelector('[data-cy="login-step-word"]')
			).toBeNull();
			await expect(form.querySelector('.loginMatrixRain')).toBeNull();
			await expect(form.dataset.matrixLeaving).toBeUndefined();
			const after = readLines(form).filter(({ text }) =>
				before.some((line) => line.text === text)
			);
			await expect(after.map(({ text }) => text)).toEqual(
				before.map(({ text }) => text)
			);
			// The new error message may add a line; every earlier one is back as it was.
			for (const [node, visible] of visibleBefore)
				await expect(node.checkVisibility()).toBe(visible);
			await expect(buttonName).toHaveTextContent(name!);
		}
	}
);

export const ReencodeDark = reencodeStory(
	'Anmelden — Schritt-Wörter, dunkles Theme',
	'Dieselbe Folge im dunklen Theme. Zeichen übernehmen die Textfarbe des Elements; Feldinhalte, Vorhang und die kurzen Zeichen über den Schritt-Wörtern die Primärfarbe des Trägers.',
	{},
	{ globals: { scheme: 'dark' } }
);

export const ReencodeEnglish = reencodeStory(
	'Anmelden — Schritt-Wörter, Englisch',
	'Dieselbe Folge auf Englisch („Securing connection“, „Checking access“, …). Die Zeichen lesen den sichtbaren Text und funktionieren in jeder Sprache; die Schritt-Wörter kommen aus den Übersetzungen.',
	{},
	{ globals: { locale: 'en' } }
);

export const ReencodePhone = reencodeStory(
	'Anmelden — Schritt-Wörter, Handy',
	'Dieselbe Folge auf dem Handy (390 px), mit „Neu hier?“ und „Zu den Beratungsthemen“. Das längste Schritt-Wort passt in eine Zeile, jede Zeile bleibt an ihrem Platz.',
	{ holdMs: 2500 },
	{
		globals: { viewport: { value: 'phone390', isRotated: false } },
		play: (context) => ReencodeSignIn.play!(context)
	}
);

export const ReencodeSlowMotion = reencodeStory(
	'Anmelden — Zeichen in Zeitlupe',
	'Die Zeichen viermal langsamer: Name und Passwort zuerst, dann die übrigen Wörter an zufälligen Stellen, zuletzt Icons, Feldränder und der Zeichenvorhang. Die Schritt-Wörter laufen in echter Zeit.',
	{ holdMs: 15000, pace: 4 }
);

export const ReencodeLongWait = reencodeStory(
	'Anmelden — lange Ladezeit',
	'Die Anmeldung antwortet erst nach 20 Sekunden. Die Überschrift bleibt bei „Zugang prüfen“, weil der Server noch prüft. Ab und zu dreht eine ruhige Welle einige Zeichen, und die wenigen Strähnen ziehen weiter, bis die Antwort kommt.',
	{ holdMs: 20000 }
);

export const ReencodeReducedMotion = reencodeStory(
	'Anmelden — reduzierte Bewegung',
	'Mit „Bewegung reduzieren“ bleiben Text und Feldinhalte stehen, ohne Zeichen und ohne Vorhang. Nur die Schritt-Wörter in Überschrift und Button wechseln, ohne Animation.',
	{ reduceMotion: true },
	{
		play: async ({ canvasElement }) => {
			await fillIn(canvasElement);
			await userEvent.keyboard('{Enter}');
			const status = await within(canvasElement).findByRole('status');
			const word = canvasElement.querySelector(
				'h2 [data-cy="login-step-word"]'
			);
			await expect(word).not.toBeNull();
			// Screen readers hear the same step the heading shows.
			await expect(status).toHaveTextContent(word!.textContent!);
			await expect(
				canvasElement.querySelector('.loginMatrixGlyph')
			).toBeNull();
			await expect(
				canvasElement.querySelector('.loginMatrixRain')
			).toBeNull();
		}
	}
);
