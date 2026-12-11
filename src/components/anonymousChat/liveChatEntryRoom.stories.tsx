import * as React from 'react';
import { verifyConsentOpening } from '../../../.storybook/consentCompletionStoryPlay';
import { renderToString } from 'react-dom/server';
import { useTranslation } from 'react-i18next';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
	generatePassword,
	generatePseudonym
} from '../../utils/pseudonymGenerator';
import { allPasswordCriteriaPass } from '../registration/accountData/passwordRules';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { AgencySpecificContext } from '../../globalState';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { Stage } from '../stage/stage';
import { EntryRoomShell } from './entryRoom/EntryRoomShell';
import { LiveChatAccess } from './entryRoom/LiveChatAccess';
import type { GuestName } from './entryRoom/LiveChatEntryRoom';
import { toRegistrationUsername } from '../registration/accountData/registrationUsername';
import { LiveChatWaitingRoom } from './entryRoom/LiveChatWaitingRoom';
import { LiveChatClosed } from './entryRoom/LiveChatClosed';
import { LiveChatChecking } from './entryRoom/LiveChatChecking';
import { EntryRoomView } from './entryRoom/EntryRoomView';
import LegalLinks from '../legalLinks/LegalLinks';
import {
	desktop1440Globals,
	phone375Globals,
	phone390Globals,
	phone390SafariGlobals,
	tablet834Globals
} from '../message/messageStoryShell';
import { revealHoverArrow } from '../hoverScrollArrows/hoverScrollArrowsStoryPlay';
import { expectWaitingRoomLayout } from '../app/registrationLoader/waitingRoomLayoutContract';
import { storyLegalLinks as legalLinks } from '../waitingRoom/storyLegalLinks';

/**
 * The **live chat** entry room — the real views (`entryRoom/`), which the
 * app mounts on `/invite/:token/:topic` through `LiveChatEntryRoom`. These
 * stories render the same components with fixtures instead of the queue
 * poll, so what Storybook shows is what the link shows.
 */
const meta: Meta = {
	id: 'live-chat-entry-room',
	title: 'Entry flows/Live chat/Entry room',
	parameters: {
		docs: {
			description: {
				component:
					'Zugang → Warteraum (wartet · Beraterin da) → Chat, plus „Geschlossen". Dieselben Bauteile wie in der App (`src/components/anonymousChat/entryRoom/`), hier mit festen Werten statt Poll.'
			}
		}
	}
};
export default meta;

/* The same sentence the room builds, read from the catalogue instead of a
   German literal — a story opened in English has to read English, because
   this is the text the guest consents to. */
const useConsentHtml = () => {
	const { t } = useTranslation();
	return t('anonymousConsent.label.text', {
		interpolation: { escapeValue: false },
		legal_links: renderToString(
			<LegalLinks
				legalLinks={legalLinks}
				filter={(l) => l.registration}
				delimiter={', '}
			/>
		)
	});
};

const Shell = ({
	statusKey,
	children
}: {
	statusKey: string;
	children: React.ReactNode;
}) => {
	const { t } = useTranslation();
	return (
		<GlobalComponentContext.Provider value={{ Stage } as never}>
			<LegalLinksContext.Provider value={legalLinks}>
				<AgencySpecificContext.Provider
					value={{
						specificAgency: null,
						setSpecificAgency: () => undefined
					}}
				>
					<EntryRoomShell
						kicker={`${t('liveChat.entry.kicker')} · Schulden`}
						statusLine={t(statusKey)}
					>
						{children}
					</EntryRoomShell>
				</AgencySpecificContext.Provider>
			</LegalLinksContext.Provider>
		</GlobalComponentContext.Provider>
	);
};

/* Same rule as the room: four offers, no double User-ID in the set. */
const rollFour = (): GuestName[] => {
	const picked: GuestName[] = [];
	const seen = new Set<string>();
	while (picked.length < 4) {
		const identity = generatePseudonym('de');
		const userId = toRegistrationUsername(identity);
		if (seen.has(userId)) continue;
		seen.add(userId);
		picked.push({ identity, userId });
	}
	return picked;
};

/* #2988: the door's password, rolled with the names, the registration's
   rule on "Zum Warteraum" — the same state the room keeps. */
const useDoorPassword = (initial?: string) => {
	const [password, setPassword] = React.useState(
		() => initial ?? generatePassword()
	);
	const [attention, setAttention] = React.useState(false);
	return {
		password,
		attention,
		reroll: () => {
			setPassword(generatePassword());
			setAttention(false);
		},
		change: (next: string) => {
			setPassword(next);
			setAttention(false);
		},
		/* True when the door may go on. */
		check: () => {
			const ok = allPasswordCriteriaPass(password);
			setAttention(!ok);
			return ok;
		}
	};
};

/* A fixed, synthetic identity for the waiting-room stories. */
const storyCredentials = {
	username: 'katze_sam_4821',
	password: 'Gerollt-Passwort-42'
};

const Access = ({
	slideIn = false,
	initialPassword
}: {
	slideIn?: boolean;
	initialPassword?: string;
}) => {
	const [names, setNames] = React.useState(rollFour);
	const [selected, setSelected] = React.useState(0);
	const door = useDoorPassword(initialPassword);
	const access = (
		<LiveChatAccess
			names={names}
			selectedIndex={selected}
			onSelect={setSelected}
			onReroll={() => {
				setNames(rollFour());
				setSelected(0);
				door.reroll();
			}}
			password={door.password}
			onPasswordChange={door.change}
			passwordAttention={door.attention}
			onContinue={() => void door.check()}
		/>
	);
	return (
		<Shell statusKey="liveChat.entry.status.access">
			{slideIn ? <EntryRoomView>{access}</EntryRoomView> : access}
		</Shell>
	);
};
const Waiting = ({
	accepted = false,
	companionStart = false,
	ahead = 3,
	nobodyLive = false,
	consentHtml: consentHtmlOverride,
	credentialsOpenAtStart
}: {
	accepted?: boolean;
	companionStart?: boolean;
	ahead?: number;
	nobodyLive?: boolean;
	consentHtml?: string;
	/** #2988: with the guest's credentials; open first when `true`. */
	credentialsOpenAtStart?: boolean;
}) => {
	const defaultConsentHtml = useConsentHtml();
	const consentHtml = consentHtmlOverride ?? defaultConsentHtml;
	return (
		<Shell
			statusKey={
				accepted
					? 'liveChat.entry.status.accepted'
					: nobodyLive
						? 'liveChat.entry.status.nobodyLive'
						: 'liveChat.entry.status.waiting'
			}
		>
			<LiveChatWaitingRoom
				ahead={ahead}
				accepted={accepted}
				nobodyLive={nobodyLive}
				consentHtml={consentHtml}
				companionStart={companionStart}
				credentials={
					credentialsOpenAtStart === undefined
						? undefined
						: storyCredentials
				}
				credentialsOpenAtStart={credentialsOpenAtStart}
				onAccept={() => undefined}
				onLeave={() => undefined}
				onMailCounselling={() => undefined}
			/>
		</Shell>
	);
};
const Closed = () => (
	<Shell statusKey="liveChat.entry.status.closed">
		<LiveChatClosed
			onMailCounselling={() => undefined}
			onLater={() => undefined}
		/>
	</Shell>
);

const Checking = () => {
	const { t } = useTranslation();
	return (
		<Shell statusKey="liveChat.entry.status.checking">
			<LiveChatChecking text={t('liveChat.entry.checking.text')} />
		</Shell>
	);
};

/* The door as the link plays it: look, nobody → closed; „Ich warte" → look
   again; somebody comes online → the names. Timed, so the slides are visible. */
const DoorFlow = () => {
	const { t } = useTranslation();
	const [view, setView] = React.useState<
		'checking' | 'closed' | 'waitingForLive' | 'access'
	>('checking');
	const [names, setNames] = React.useState(rollFour);
	const [selected, setSelected] = React.useState(0);
	const door = useDoorPassword();
	React.useEffect(() => {
		const next =
			view === 'checking'
				? 'closed'
				: view === 'waitingForLive'
					? 'access'
					: null;
		if (!next) return undefined;
		const timer = window.setTimeout(() => setView(next), 1800);
		return () => window.clearTimeout(timer);
	}, [view]);
	return (
		<Shell
			statusKey={
				view === 'closed'
					? 'liveChat.entry.status.closed'
					: view === 'access'
						? 'liveChat.entry.status.access'
						: view === 'waitingForLive'
							? 'liveChat.entry.status.waitingForLive'
							: 'liveChat.entry.status.checking'
			}
		>
			<EntryRoomView key={view}>
				{(view === 'checking' || view === 'waitingForLive') && (
					<LiveChatChecking
						text={t(
							view === 'checking'
								? 'liveChat.entry.checking.text'
								: 'liveChat.entry.checking.waiting'
						)}
					/>
				)}
				{view === 'closed' && (
					<LiveChatClosed
						onMailCounselling={() => undefined}
						onLater={() => setView('waitingForLive')}
					/>
				)}
				{view === 'access' && (
					<LiveChatAccess
						names={names}
						selectedIndex={selected}
						onSelect={setSelected}
						onReroll={() => {
							setNames(rollFour());
							setSelected(0);
							door.reroll();
						}}
						password={door.password}
						onPasswordChange={door.change}
						passwordAttention={door.attention}
						onContinue={() => {
							if (door.check()) setView('checking');
						}}
					/>
				)}
			</EntryRoomView>
		</Shell>
	);
};

const full = (story: string) => ({
	layout: 'fullscreen' as const,
	docs: { description: { story } }
});

export const StepChecking: StoryObj = {
	name: '0 — Wer ist live?',
	render: () => <Checking />,
	parameters: full(
		'Das Erste, was der Link zeigt: der Orbital-Loader mittig im weißen Bereich, darunter ein Satz. Noch ist nichts angelegt — kein Konto, kein Platz in der Schlange. In der App: `GET /service/users/invitelinks/{token}/context` (öffentlich) für das Thema, dann `GET /service/conversations/anonymous/availability?topicId=…` (öffentlich). Eine 0 wird nach 1 s ein zweites Mal gefragt, weil der Server einen Fehler als 0 meldet.'
	)
};
export const StepCheckingMobile: StoryObj = {
	name: '0 — Wer ist live?, mobil',
	globals: phone375Globals,
	render: () => <Checking />,
	parameters: { layout: 'fullscreen' }
};
export const Door: StoryObj = {
	name: '0 → C → A — Die Tür, als Ablauf',
	render: () => <DoorFlow />,
	parameters: full(
		'Der Ablauf mit echten Übergängen: Loader → niemand live → „Geschlossen" gleitet ein (Desktop von rechts, mobil von unten; die Bühne links bleibt stehen). „Ich warte" → der Loader wartet weiter → jemand kommt online → die Namen gleiten ein. Erst „Zum Warteraum" löst den Link ein. Zeiten hier fest (1,8 s), in der App der Poll alle 4 s.'
	)
};
export const DoorMobile: StoryObj = {
	name: '0 → C → A — Die Tür, mobil',
	globals: phone375Globals,
	render: () => <DoorFlow />,
	parameters: { layout: 'fullscreen' }
};
export const StepAccess: StoryObj = {
	name: 'A — Der Zugang',
	render: () => <Access />,
	parameters: full(
		'Vier Namen statt einem Würfel (#1341): eine Radiogruppe, zentriert im weißen Bereich, der erste Name ist schon gewählt — wer nichts anfassen will, drückt einfach „Zum Warteraum". Am Telefon zwei nebeneinander, ab `lg` alle vier. Kein Träger im Header — der Link ist global. Darunter Benutzername und Passwort, je mit Kopieren-Knopf (#2988, Frank 11.12.2026: eine Identität), damit der Gast nach der Abmeldung nach 15 Minuten wieder hineinkommt; das Passwort darf er durch ein eigenes ersetzen (Regel der Registrierung). „Neu würfeln" holt vier frische Namen, ohne Doppel, wählt wieder den ersten und würfelt ein neues Passwort. In der App: `apiPutSessionData` + `apiPatchUserData` mit dem GEWÄHLTEN Anzeigenamen, dann der Warteraum.'
	)
};
export const StepAccessMobile: StoryObj = {
	name: 'A — Der Zugang, mobil',
	globals: phone375Globals,
	render: () => <Access />,
	parameters: full(
		'Dieselbe Auswahl auf 375 pt: zwei Karten nebeneinander, lange Namen brechen um. Der Bildschirm war vorher fast leer — das war Franks Beschwerde.'
	)
};
/* The app mounts every view through `EntryRoomView`, which slides it in. The
   slide must not leave the view as the containing block of the fixed bar:
   it then stood 40px left of the screen edge, under the red stage (E2E run
   e2e-20261030-2120). */
export const StepAccessSlidIn: StoryObj = {
	globals: desktop1440Globals,
	name: 'A — Der Zugang, eingeglitten wie in der App',
	render: () => <Access slideIn />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	parameters: full(
		'Der Zugang, wie die App ihn zeigt: eingeglitten über `EntryRoomView`. Nach dem Gleiten steht die Leiste unten bündig an der Bühne und endet am rechten Rand.'
	)
};
export const StepAccessSlidInMobile: StoryObj = {
	globals: phone390Globals,
	name: 'A — Der Zugang, eingeglitten wie in der App, mobil (390)',
	render: () => <Access slideIn />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	parameters: { layout: 'fullscreen' }
};
/* #2988: a typed password that misses the registration's rule keeps
   „Zum Warteraum" closed; the field turns red and the rule chips say which
   rules are open. */
export const StepAccessWeakPassword: StoryObj = {
	globals: desktop1440Globals,
	name: 'A — Der Zugang: eigenes Passwort zu schwach',
	render: () => <Access slideIn initialPassword="kurz" />,
	play: async ({ canvasElement }) => {
		const doc = within(canvasElement.ownerDocument.body);
		await userEvent.click(doc.getByTestId('registration-footer-primary'));
		const field =
			canvasElement.ownerDocument.querySelector<HTMLInputElement>(
				'[data-cy="guest-credentials"] input[autocomplete="new-password"]'
			);
		await waitFor(() =>
			expect(field?.getAttribute('aria-invalid')).toBe('true')
		);
		await expectWaitingRoomLayout(canvasElement);
	},
	parameters: full(
		'Das Passwort „kurz" erfüllt die Regel der Registrierung nicht (16 Zeichen, Zahl, Groß-, Kleinbuchstabe, Sonderzeichen): „Zum Warteraum" löst nichts ein, das Feld wird rot und sagt warum, die Regel-Chips zeigen, was fehlt.'
	)
};
export const StepAccessWeakPasswordMobile: StoryObj = {
	globals: phone390Globals,
	name: 'A — Der Zugang: eigenes Passwort zu schwach, mobil (390)',
	render: () => <Access slideIn initialPassword="kurz" />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	parameters: { layout: 'fullscreen' }
};
export const StepWaiting: StoryObj = {
	globals: desktop1440Globals,
	name: 'B — Warteraum: wartet',
	render: () => <Waiting />,
	play: async ({ canvasElement }) =>
		expectWaitingRoomLayout(canvasElement, { cards: true }),
	parameters: full(
		'Eine Seite, drei Stellen ändern sich. Die Punkte sind die Schlange, der Knopf der Ladebalken (drehende Uhr statt Pfeil), die drei Karten das Karussell der Registrierung mit Franks Bildern. In der App: Poll auf `/service/conversations/anonymous/{id}` alle 4 s.'
	)
};
export const StepWaitingMobile: StoryObj = {
	play: async ({ canvasElement }) =>
		expectWaitingRoomLayout(canvasElement, { fitsViewport: true }),
	name: 'B — Warteraum, mobil',
	globals: phone375Globals,
	render: () => <Waiting />,
	parameters: { layout: 'fullscreen' }
};
/* #2988: a guest redeemed on arrival never saw the door. The waiting room
   shows their User-ID and password first, each with a copy button; a quiet
   „Zugangsdaten ausblenden" brings the cards back. */
export const StepWaitingCredentials: StoryObj = {
	globals: desktop1440Globals,
	name: 'B — Warteraum: Zugangsdaten (ohne Tür eingelöst)',
	render: () => <Waiting credentialsOpenAtStart />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		await expect(
			canvasElement.ownerDocument.querySelector(
				'[data-cy="guest-credentials"]'
			)
		).not.toBeNull();
	},
	parameters: full(
		'Ohne Tür eingelöst (`redeemWithRolledName`): Benutzername und Passwort stehen statt der Karten in der Mitte, je mit Kopieren-Knopf, darüber der Satz, warum man sie notiert. „Zugangsdaten ausblenden" in der ruhigen Zeile bringt die Karten zurück. Wer durch die Tür kam, sieht dort „Zugangsdaten anzeigen".'
	)
};
export const StepWaitingCredentialsMobile: StoryObj = {
	globals: phone390Globals,
	name: 'B — Warteraum: Zugangsdaten, mobil (390)',
	render: () => <Waiting credentialsOpenAtStart />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	parameters: { layout: 'fullscreen' }
};
export const StepWaitingCredentialsClosed: StoryObj = {
	globals: desktop1440Globals,
	name: 'B — Warteraum: Zugangsdaten zugeklappt (nach der Tür)',
	render: () => <Waiting credentialsOpenAtStart={false} />,
	play: async ({ canvasElement }) =>
		expectWaitingRoomLayout(canvasElement, { cards: true }),
	parameters: full(
		'Nach der Tür: die Karten wie immer, in der ruhigen Zeile „Zugangsdaten anzeigen".'
	)
};
/* #1270 — "Ich warte" with a session: nobody is live, and the room says so. */
export const StepWaitingNobodyLive: StoryObj = {
	globals: desktop1440Globals,
	name: 'B — Warteraum: niemand live',
	render: () => <Waiting nobodyLive />,
	play: async ({ canvasElement }) =>
		expectWaitingRoomLayout(canvasElement, { cards: true }),
	parameters: full(
		'Nach „Ich warte" mit Sitzung: dieselbe Warteschlange, aber die Seite sagt ehrlich, dass gerade niemand live ist und dass wir dranbleiben. Gesteuert vom selben bestätigten Signal wie die Geschlossen-Seite (zwei Polls mit 0); sobald `numAvailableConsultants > 0`, springt der Raum von selbst auf „Gleich geht es los." zurück.'
	)
};
export const StepWaitingNobodyLiveEnglish: StoryObj = {
	globals: { ...desktop1440Globals, locale: 'en' },
	name: 'B — Warteraum: niemand live (EN)',
	render: () => <Waiting nobodyLive />,
	play: async ({ canvasElement }) =>
		expectWaitingRoomLayout(canvasElement, { cards: true }),
	parameters: full('The same state in English.')
};
export const StepWaitingNobodyLiveMobile: StoryObj = {
	name: 'B — Warteraum: niemand live, mobil (390)',
	globals: phone390Globals,
	render: () => <Waiting nobodyLive />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	parameters: { layout: 'fullscreen' }
};
export const StepWaitingNobodyLiveMobileEnglish: StoryObj = {
	name: 'B — Warteraum: niemand live, mobil (390, EN)',
	globals: { ...phone390Globals, locale: 'en' },
	render: () => <Waiting nobodyLive />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	parameters: { layout: 'fullscreen' }
};
export const StepCompanion: StoryObj = {
	name: 'B — Warteraum: ruhige Begleitung',
	render: () => <Waiting companionStart />,
	parameters: full(
		'Das Atemspiel an der Stelle der Karten, im weißen Bereich — kein Popup. Nimmt eine Beraterin an, wird es abgebaut.'
	)
};
export const StepCompanionMobile: StoryObj = {
	name: 'B — Ruhige Begleitung, mobil',
	globals: phone375Globals,
	render: () => <Waiting companionStart />,
	parameters: { layout: 'fullscreen' }
};
/* Frank, 2026-12-04: on a phone the cards pushed the breathing game's entry
   behind the bar, and the game was "saumäßig klein". The entry now stands
   under the queue line, where the cards cannot reach it, and the open game
   gets the height a smaller headline leaves — in Safari's 664 px too. */
export const StepWaitingPhoneSafari: StoryObj = {
	name: 'B — Warteraum, Handy in Safari (390 × 664)',
	globals: phone390SafariGlobals,
	render: () => <Waiting />,
	parameters: { layout: 'fullscreen' },
	play: async ({ canvasElement }) => {
		// The contract fails when the entry is behind the bar.
		await expectWaitingRoomLayout(canvasElement);
		const entry = canvasElement.ownerDocument.querySelector<HTMLElement>(
			'[data-cy="live-chat-companion-entry"]'
		);
		await expect(entry).not.toBeNull();
		// Full width on a phone: the room's most visible offer.
		await expect(entry!.getBoundingClientRect().width).toBeGreaterThan(
			canvasElement.ownerDocument.defaultView!.innerWidth - 60
		);
	}
};
export const StepCompanionRunningPhoneSafari: StoryObj = {
	name: 'B — Ruhige Begleitung läuft, Handy in Safari (390 × 664)',
	globals: phone390SafariGlobals,
	render: () => <Waiting />,
	parameters: { layout: 'fullscreen' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvasElement.ownerDocument.querySelector<HTMLElement>(
				'[data-cy="live-chat-companion-entry"]'
			)!
		);
		await userEvent.click(
			await canvas.findByRole('button', { name: /Beginnen/ })
		);
		await expectWaitingRoomLayout(canvasElement, { fitsViewport: true });
		const game = canvasElement.ownerDocument.querySelector<HTMLElement>(
			'[data-cy="breathing-companion"]'
		)!;
		// The game takes at least half the window's height.
		await waitFor(() =>
			expect(game.getBoundingClientRect().height).toBeGreaterThan(
				canvasElement.ownerDocument.defaultView!.innerHeight * 0.5
			)
		);
	}
};
const verifyAcceptedLayout: NonNullable<StoryObj['play']> = async ({
	canvasElement
}) => {
	const canvas = within(canvasElement);
	const panel = await canvas.findByRole('region', { name: 'Sie sind dran.' });
	await verifyConsentOpening(panel);
	const checkbox = within(panel).getByRole('checkbox');
	const action = canvas.getByRole('button', { name: /Gespräch beginnen/i });
	await waitFor(() => {
		const panelRect = panel.getBoundingClientRect();
		const labelRect = checkbox.closest('label')!.getBoundingClientRect();
		const consentTextRect = within(panel)
			.getByText(/Ich habe die/)
			.getBoundingClientRect();
		const headingRect = within(panel)
			.getByRole('heading', { level: 2 })
			.getBoundingClientRect();
		const actionRect = action.getBoundingClientRect();
		expect(Math.abs(headingRect.left - consentTextRect.left)).toBeLessThan(
			1
		);
		expect(checkbox).not.toBeChecked();
		expect(Math.abs(labelRect.left - panelRect.left)).toBeLessThan(1);
		expect(Math.abs(labelRect.width - panelRect.width)).toBeLessThan(1);
		expect(Math.abs(actionRect.width - panelRect.width)).toBeLessThan(1);
		expect(actionRect.bottom).toBeLessThanOrEqual(
			document.documentElement.clientHeight + 1
		);
	});
};

export const StepAccepted: StoryObj = {
	name: 'B — Warteraum: Beraterin ist da',
	globals: desktop1440Globals,
	render: () => <Waiting accepted />,
	play: async (context) => {
		await verifyAcceptedLayout(context);
		await expectWaitingRoomLayout(context.canvasElement);
	},
	parameters: full(
		'Status `IN_PROGRESS`: die Zeile wird rot, die Datenschutz-Karte des Tenants slidet von unten herein. Der Datenschutz ist eine echte Checkbox: „Gespräch beginnen" ohne Haken startet nichts, sondern zeigt den Fehler (#1341). Das runde X führt in den Verlassen-Dialog, der jetzt „Sind Sie sicher, dass Sie abbrechen wollen und schließen?" fragt. In der App: `apiPatchUserData({dataPrivacyConfirmation, termsAndConditionsConfirmation})`, die drei sessionStorage-Marken, Übergabe in die Session.'
	)
};
export const StepAcceptedMissingAgencyPolicy: StoryObj = {
	name: 'B — Warteraum: Datenschutzerklärung fehlt',
	render: () => (
		<Waiting
			accepted
			consentHtml="Für diese Beratungsstelle ist derzeit keine eigene Datenschutzerklärung hinterlegt. Wenn Sie fortfahren, nutzen Sie das Angebot auf eigenes Risiko. Mit dem Aktivieren des Kontrollkästchens stimmen Sie den Datenschutzhinweisen und Nutzungsbedingungen dieser Website zu. Diese Website verwendet Cookies."
		/>
	),
	parameters: full(
		'Fehlt der Beratungsstelle eine nutzbare veröffentlichte Datenschutzerklärung, bleibt der Einstieg möglich. Die feste Systemwarnung nennt das Risiko; die bestehende Checkbox dokumentiert die bewusste Entscheidung der ratsuchenden Person.'
	)
};
/**
 * What pressing the primary action without the checkbox does: nothing happens,
 * and the reason says so. Frank's item 2 in #1341 — the sentence used to be
 * text and the button implied agreement to it.
 */
export const StepAcceptedConsentMissing: StoryObj = {
	name: 'B — Warteraum: Zustimmung fehlt',
	render: () => <Waiting accepted />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: /Gespräch beginnen/i })
		);
		await expect(await canvas.findByRole('alert')).toBeInTheDocument();
		await expect(canvas.getByRole('checkbox')).not.toBeChecked();
	},
	parameters: full(
		'Der Fehlerzustand der Checkbox — dieselbe Behandlung wie im Konto-Schritt der Mail-Beratung (`AccountData`). Ein Haken räumt die Meldung wieder ab.'
	)
};
/**
 * The third of Frank's items in #1341: the round ✕ must ask before it closes.
 * It opens the existing „Chat verlassen?" dialog, which now carries his
 * sentence at the top — no second dialog stacked in front of it.
 */
export const StepAcceptedLeaving: StoryObj = {
	name: 'B — Warteraum: Abbrechen fragt nach',
	render: () => <Waiting accepted />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', {
				name: /Nicht zustimmen und Chat verlassen/i
			})
		);
		await expect(
			await within(document.body).findByText(
				/Sind Sie sicher, dass Sie abbrechen wollen und schließen\?/i
			)
		).toBeInTheDocument();
	},
	parameters: full(
		'Das ✕ öffnet den bestehenden Verlassen-Dialog — er fragt bereits, und trägt jetzt Franks Satz oben. Bleiben, Chat starten und Zugang löschen bleiben die drei Wege daraus.'
	)
};
export const StepAcceptedMobile: StoryObj = {
	name: 'B — Beraterin ist da, mobil',
	globals: phone375Globals,
	render: () => <Waiting accepted />,
	play: async (context) => {
		await verifyAcceptedLayout(context);
		await expectWaitingRoomLayout(context.canvasElement);
	},
	parameters: { layout: 'fullscreen' }
};
export const StepAcceptedTablet: StoryObj = {
	name: 'B — Beraterin ist da, Tablet',
	globals: tablet834Globals,
	render: () => <Waiting accepted />,
	play: async (context) => {
		await verifyAcceptedLayout(context);
		await expectWaitingRoomLayout(context.canvasElement);
	},
	parameters: { layout: 'fullscreen' }
};
export const StepClosed: StoryObj = {
	name: 'C — Geschlossen',
	render: () => <Closed />,
	parameters: full(
		'Kein Berater verfügbar (`numAvailableConsultants === 0`). Woche als Leiste aus `LIVE_CHAT_OPENING_HOURS`, Fuß: Ich warte · Anfrage schreiben (→ Registrierung). Erscheint schon vor der Namenswahl, ohne dass etwas angelegt wurde. „Ich warte" statt „Später": eine Seite kann einen Tab, den die Person selbst geöffnet hat, nicht schließen — der Knopf sagt, was er tut. Steigt weiter, sobald jemand live ist.'
	)
};
export const StepClosedMobile: StoryObj = {
	name: 'C — Geschlossen, mobil',
	globals: phone375Globals,
	render: () => <Closed />,
	parameters: { layout: 'fullscreen' }
};

/* Hover arrows (2026-11-11): hover the right edge of the cards with a mouse.
   In a narrow window: from `sm` up the fluid cards fit side by side
   (2026-11-13), so there is nothing to scroll and no arrow. */
export const StepWaitingHoverArrows: StoryObj = {
	globals: phone390Globals,
	name: 'B — Warteraum: Pfeile beim Darüberfahren (schmales Fenster, Maus)',
	render: () => <Waiting />,
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement, { cards: true });
		await revealHoverArrow(
			canvasElement,
			'end',
			'handover-carousel-arrows'
		);
	}
};
