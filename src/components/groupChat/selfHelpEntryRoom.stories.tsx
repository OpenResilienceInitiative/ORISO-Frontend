import { TenantContext } from '../../globalState/provider/TenantProvider';
import { accountPolicyTenant } from '../../test/fixtures/askerAccountPolicyFixtures';
import * as React from 'react';
import { accountConsentPlay } from '../../../.storybook/consentCompletionStoryPlay';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { clearAccountDataDraft } from '../registration/accountData/accountDataDraft';
import { RegistrationContext } from '../../globalState/provider/RegistrationProvider';
import {
	LegalLinksContext,
	TProvidedLegalLink
} from '../../globalState/provider/LegalLinksProvider';
import {
	AgencyDataInterface,
	TopicsDataInterface
} from '../../globalState/interfaces';
import { GroupInviteEntry } from '../registration/groupInviteEntry/GroupInviteEntry';
import { GroupWaitingRoom } from './entryRoom/GroupWaitingRoom';
import { useTranslation } from 'react-i18next';
import { Stage } from '../stage/stage';
import { AgencySpecificContext } from '../../globalState';
import {
	desktop1440Globals,
	phone390Globals,
	phone375Globals,
	tablet820Globals
} from '../message/messageStoryShell';
import {
	expectCaptionClear,
	expectRingVisible,
	expectOverdueClockOnOneRow
} from './waitingClock/waitingClockStoryChecks';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
	effectiveBackground,
	wcagContrast
} from '../../utils/theme/wcagContrast';
import { expectWaitingRoomLayout } from '../app/registrationLoader/waitingRoomLayoutContract';

/**
 * The self-help group entry room — every view a person passes through between
 * "I clicked the invitation" and "I am in the group".
 *
 * Frank, 2026-09-04: the clocks exist and are good, they are already in the
 * chat, and they belong here too. Seeing all the views next to each other is
 * what tells us which texts we actually need and whether a modal is required
 * mid-flow.
 *
 * What is deliberately reused, not rebuilt: `WaitingAreaCountdown`
 * and `WaitingAreaRules` are the components `JoinGroupChatView` already renders.
 * Nothing here invents a second waiting room.
 *
 * The open product question these views are meant to settle: someone who joined
 * temporarily probably should not get the full waiting area with menus and
 * calendar export — they have no account to export to. The "plain" stories below
 * are the proposal for that; the "full" ones are what an account holder sees.
 */
const editableTenant = accountPolicyTenant();

const meta: Meta = {
	decorators: [
		(Story) => (
			<TenantContext.Provider
				value={{
					tenant: editableTenant,
					setTenant: () => {},
					updateTenantSettings: () => {}
				}}
			>
				<Story />
			</TenantContext.Provider>
		)
	],
	id: 'group-chat-self-help-entry-room',
	title: 'Entry flows/Self-help groups/Entry room',
	beforeEach: () => clearAccountDataDraft(),
	parameters: {
		entryFormDemo: true,
		docs: {
			description: {
				component:
					'Alle Ansichten des Eintrittsraums für Selbsthilfegruppen, mit der vorhandenen Warteuhr. Abnahmefläche zu ORISO-Frontend#921 und #1293. Die Wartebereiche sind die App-Ansicht (`entryRoom/GroupWaitingRoom`), der Eintritt zeigt die Registrierung mit dem Gruppen-Link.'
			}
		}
	}
};

export default meta;

const RULES = [
	'Was hier gesagt wird, bleibt hier.',
	'Jede Person spricht für sich selbst.',
	'Niemand muss etwas sagen.',
	'Wir lassen einander ausreden.'
];

const WELCOME =
	'Schön, dass Sie da sind. Ich bin Carimat und begleite die Gruppe heute.';

/* A fixed "now" so the story is stable: the countdown ticks live in the app but
   a moving clock makes a screenshot review impossible. */
const NOW = Date.UTC(2026, 8, 4, 14, 0, 0);
const IN_THREE_DAYS = new Date(NOW + 3 * 24 * 3600e3 + 5 * 3600e3 + 12 * 60e3);
const OVERDUE = new Date(NOW - 7 * 60e3);
/* The group runs for 12:47 when the late one arrives (Frank, 2026-10-19). */
const RUNNING = new Date(NOW - (12 * 60 + 47) * 1000);
/* Bug A in #1499: a group two hours and twenty minutes past its start. Any
   group created on Dev reaches this within minutes because UserService stores
   the start two hours early, so this is the state a client most often sees. */
const OVERDUE_3_DIGITS = new Date(NOW - (140 * 60 + 7) * 1000);

/**
 * The waiting views on the split stage — Frank, 2026-09-04: "diese musst du jetzt
 * quasi in diesen halbierten Wartebildschirm einbauen auf Desktop".
 *
 * The same stage the entry screen stands on, so the person who just gave a name
 * does not land on a different-looking page one step later. Below the stage
 * breakpoint it collapses to the red brand bar, which is the mobile variant —
 * the one someone sees right after logging in, temporarily or permanently.
 *
 * `showLoginLink` is off here, unlike on the entry screen: at this point the
 * person is already in.
 */
/* ---------------------------------------------------------------------------
   Step 0 — the screen before the clock.
   The waiting views above are what someone sees once they are in. This is how
   they get there: the same entry composition as every other link, with the
   self-help group's own wording. Shown last in the file, first in the flow.
   --------------------------------------------------------------------------- */

const agency = {
	id: 88,
	/* No em dash inside a fixture that stands for API data: the screen shows
	   topic and agency on their own lines and must never look as if it glued
	   them together (Frank, 2026-09-07). A comma is what a real agency name
	   carries. */
	name: 'Caritas Berlin, Selbsthilfegruppe Trauer',
	postcode: '10117',
	city: 'Berlin',
	description: '',
	teamAgency: false,
	consultingType: 1,
	external: false
} as unknown as AgencyDataInterface;

const groupTopic = {
	id: 9,
	name: 'Trauerbegleitung',
	description: '',
	status: 'ACTIVE'
} as unknown as TopicsDataInterface;

const legalLinks: TProvidedLegalLink[] = [
	{
		label: 'login.legal.infoText.dataprotection',
		registration: true,
		getUrl: () => 'https://oriso.example/datenschutz'
	} as TProvidedLegalLink,
	{
		label: 'login.legal.infoText.impressum',
		registration: true,
		getUrl: () => 'https://oriso.example/impressum'
	} as TProvidedLegalLink
];

const GroupEntry = ({
	temporaryStart = true,
	inlineDesktop = false,
	failFirst = false
}: {
	temporaryStart?: boolean;
	inlineDesktop?: boolean;
	failFirst?: boolean;
}) => {
	// Simulate the response only. No timer drives a progress value.
	const [phase, setPhase] = React.useState<
		'idle' | 'sending' | 'retry' | 'retrying' | 'waiting'
	>('idle');
	const busy = phase === 'sending' || phase === 'retrying';
	React.useEffect(() => {
		if (!busy) return;
		const timer = window.setTimeout(
			() =>
				setPhase(
					failFirst && phase === 'sending' ? 'retry' : 'waiting'
				),
			1800
		);
		return () => window.clearTimeout(timer);
	}, [busy, phase, failFirst]);
	const [temporary, setTemporary] = React.useState(temporaryStart);
	const [disabledNextButton, setDisabledNextButton] = React.useState(true);
	return (
		<LegalLinksContext.Provider value={legalLinks}>
			<RegistrationContext.Provider
				value={{
					registrationData: {
						agency,
						mainTopic: groupTopic
					} as never,
					disabledNextButton,
					setDisabledNextButton
				}}
			>
				<Box sx={{ minHeight: '100vh' }}>
					<AgencySpecificContext.Provider
						value={{
							specificAgency: null,
							setSpecificAgency: () => undefined
						}}
					>
						{/* The real entry, not a copy of it (#1689). */}
						<GroupInviteEntry
							stage={<Stage hasAnimation={false} />}
							gcid="15"
							aid={String(agency.id)}
							temporary={temporary}
							inlineDesktop={inlineDesktop}
							joinState={
								phase === 'retry' || phase === 'waiting'
									? phase
									: undefined
							}
							onToggleTemporary={() => {
								setPhase('idle');
								setTemporary((v) => !v);
							}}
							onChange={() => undefined}
							onJoin={() => {
								if (temporary)
									setPhase(
										phase === 'retry'
											? 'retrying'
											: 'sending'
									);
							}}
							joinDisabled={disabledNextButton}
							busy={busy}
							agencyName={agency.name}
						/>
					</AgencySpecificContext.Provider>
				</Box>
			</RegistrationContext.Provider>
		</LegalLinksContext.Provider>
	);
};

export const EntryScreenTemporary: StoryObj = {
	globals: desktop1440Globals,
	play: accountConsentPlay(true),
	name: '0a — Eintritt: ohne Konto',
	render: () => <GroupEntry />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Der Schritt vor der Uhr. Heute führt der Gruppen-Link auf die Anmeldeseite, und wer kein Konto hat, muss Thema, Postleitzahl und Beratungsstelle angeben — alles drei bringt der Link längst mit. Hier fehlt nur noch der Name. Die Hauptaktion heißt „Der Gruppe beitreten", nicht „Registrieren": das ist, was der Mensch vorhat.'
			}
		}
	}
};

export const GuestInlineDesktop: StoryObj = {
	globals: desktop1440Globals,
	name: '0a — Desktop · Aktionen nebeneinander',
	parameters: { layout: 'fullscreen' },
	render: () => <GroupEntry inlineDesktop />
};
const retryGuest: NonNullable<StoryObj['play']> = async ({ canvasElement }) => {
	const page = within(canvasElement.ownerDocument.body);
	const input = await page.findByRole('textbox', { name: 'User-ID' });
	const gate = page.getByTestId('registration-footer-primary');
	const account = page.getByTestId('registration-footer-secondary');
	await userEvent.clear(input);
	await waitFor(() => expect(gate).toHaveTextContent('User-ID'));
	expect(gate).toHaveAttribute('aria-disabled', 'true');
	await userEvent.click(gate);
	expect(input).toHaveFocus();
	await userEvent.type(input, 'anon-musterstadt');
	const consent = await page.findByRole('checkbox', {}, { timeout: 5000 });
	await waitFor(() => expect(gate).toHaveTextContent('Datenschutz'));
	expect(gate).toHaveAttribute('aria-disabled', 'true');
	await userEvent.click(gate);
	expect(consent).toHaveFocus();
	await userEvent.click(consent);
	await waitFor(() => expect(gate).toBeEnabled());
	await userEvent.click(gate);
	expect(gate).toBeDisabled();
	expect(account).toBeDisabled();
	expect(gate).toHaveTextContent('Anmeldung läuft');
	gate.click();
	account.click();
	expect(page.queryByLabelText('Passwort')).toBeNull();
	await waitFor(() => expect(gate).toHaveTextContent('Erneut versuchen'), {
		timeout: 5000
	});
	expect(input).toHaveValue('anon-musterstadt');
	expect(page.getByRole('checkbox')).toBeChecked();
	await userEvent.click(gate);
	await waitFor(() => expect(gate).toHaveTextContent('Warten auf Einlass'), {
		timeout: 5000
	});
	expect(gate).toBeDisabled();
	expect(account).toBeDisabled();
	expect(page.queryByRole('progressbar')).toBeNull();
};
export const GuestRetryDesktop: StoryObj = {
	name: '0a — Anmeldung wiederholen · Desktop',
	globals: desktop1440Globals,
	parameters: { layout: 'fullscreen' },
	render: () => <GroupEntry failFirst />,
	play: retryGuest
};
export const GuestRetryTablet: StoryObj = {
	...GuestRetryDesktop,
	name: '0a — Anmeldung wiederholen · Tablet',
	globals: tablet820Globals
};
export const GuestRetryMobile: StoryObj = {
	...GuestRetryDesktop,
	name: '0a — Anmeldung wiederholen · Mobil',
	globals: phone390Globals
};

export const EntryScreenWithAccount: StoryObj = {
	globals: desktop1440Globals,
	play: accountConsentPlay(false),
	name: '0b — Eintritt: mit Konto',
	render: () => <GroupEntry temporaryStart={false} />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Für jemanden, der wiederkommen will — bei einer Gruppe, die sich wöchentlich trifft, ist das der Normalfall und nicht die Ausnahme. Oben rechts steht „Einloggen" für die, die schon ein Konto haben; der Link muss die Anmeldung überleben, sonst landen sie in ihrer Sitzungsliste statt in der Gruppe.'
			}
		}
	}
};

export const EntryScreenTemporaryMobile: StoryObj = {
	...EntryScreenTemporary,
	name: '0a — Eintritt: ohne Konto, mobil',
	globals: phone375Globals
};

export const EntryScreenWithAccountMobile: StoryObj = {
	...EntryScreenWithAccount,
	name: '0b — Eintritt: mit Konto, mobil',
	globals: phone375Globals
};

/* ---------------------------------------------------------------------------
   12–14 — The block Frank drew (Figma, 2026-09-04): the clock fills the white
   column as one lattice, labels on the outer edges, the footer carries the
   three actions and the header carries the login.
   --------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
   1–3 — The waiting room as the app renders it: `GroupWaitingRoom` is the
   view `GroupEntryRoom` mounts on `/groups/:chatId/entry` after the link's
   assignment. Here it gets fixtures instead of the chat; nothing else differs.
   --------------------------------------------------------------------------- */

/** A weekly group: this date and the next two. */
const weekly = (start: Date) =>
	[0, 7, 14].map((days) => new Date(start.getTime() + days * 86400e3));

/* `active` is the moderator having opened the group, not the clock: a
   start that has passed still waits for her (#1787). */
const Room = ({
	start = IN_THREE_DAYS,
	rules = RULES,
	live = false,
	active = false,
	joinBlocked = false,
	joinNotice,
	admissionWaiting,
	deletionDueAt
}: {
	deletionDueAt?: string;
	start?: Date;
	rules?: string[];
	live?: boolean;
	active?: boolean;
	joinBlocked?: boolean;
	joinNotice?: string;
	admissionWaiting?: string;
}) => (
	<LegalLinksContext.Provider value={legalLinks}>
		<AgencySpecificContext.Provider
			value={{
				specificAgency: null,
				setSpecificAgency: () => undefined
			}}
		>
			<GroupWaitingRoom
				topicName={groupTopic.name}
				agencyName={agency.name}
				plannedStart={start}
				durationMinutes={90}
				eventId={15}
				welcomeText={WELCOME}
				rules={rules}
				active={active}
				joinBlocked={joinBlocked}
				joinNotice={joinNotice}
				admissionWaiting={admissionWaiting}
				deletionDueAt={deletionDueAt}
				onJoin={() => undefined}
				nowMs={live ? undefined : NOW}
				upcomingDates={weekly(start)}
				series={{
					repeat: 'WEEKLY',
					count: 8,
					timeZone: 'Europe/Berlin'
				}}
				showLoginLink
			/>
		</AgencySpecificContext.Provider>
	</LegalLinksContext.Provider>
);

export const WaitingArea: StoryObj = {
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	name: '1 — Wartebereich',
	render: () => <Room />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Das Zifferblatt zeigt die verbleibende Zeit. Antippen öffnet die Begrüßung und die Gruppenregeln.'
			}
		}
	}
};

const LiveDialRoom = () => {
	const [start] = React.useState(() => new Date(Date.now() + 291_000));
	return <Room start={start} live />;
};
export const WaitingAreaSeconds: StoryObj = {
	name: '1a — Wartebereich mit laufender Zeit',
	render: () => <LiveDialRoom />,
	parameters: { layout: 'fullscreen' },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole('switch')).toBeNull();
		await expect(within(canvasElement).getByRole('timer')).toBeVisible();
		await expectWaitingRoomLayout(canvasElement);
	}
};
const InviteSubmittedRoom = () => {
	const { t } = useTranslation();
	return (
		<Room
			start={RUNNING}
			active
			admissionWaiting={t('groupChat.waitingAdmission.waiting')}
		/>
	);
};

export const InviteSubmittedPhone: StoryObj = {
	name: 'Angemeldet · auf Einlass warten · Smartphone',
	globals: phone390Globals,
	render: () => <InviteSubmittedRoom />,
	parameters: { layout: 'fullscreen' },
	play: async ({ canvasElement }) => {
		const waiting = within(canvasElement).getByTestId('group-entry-join');
		await expect(waiting).toHaveTextContent('Angemeldet');
		await expect(waiting).toBeDisabled();
	}
};

export const InviteSubmittedTablet: StoryObj = {
	...InviteSubmittedPhone,
	name: 'Angemeldet · auf Einlass warten · Tablet',
	globals: tablet820Globals
};

const InviteBeforeStartRoom = () => {
	const { t } = useTranslation();
	return <Room admissionWaiting={t('groupChat.waitingAdmission.waiting')} />;
};

export const InviteBeforeStartPhone: StoryObj = {
	...InviteSubmittedPhone,
	name: 'Angemeldet · Warteuhr vor dem Start · Smartphone',
	render: () => <InviteBeforeStartRoom />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole('timer')).toBeVisible();
		const waiting = canvas.getByTestId('group-entry-join');
		await expect(waiting).toHaveAttribute('data-cy-state', 'waiting');
		await expect(waiting).toBeDisabled();
		await expect(canvas.queryByRole('checkbox')).not.toBeInTheDocument();
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const InviteBeforeStartTablet: StoryObj = {
	...InviteBeforeStartPhone,
	name: 'Angemeldet · Warteuhr vor dem Start · Tablet',
	globals: tablet820Globals
};

export const InviteBeforeStartDesktop: StoryObj = {
	...InviteBeforeStartPhone,
	name: 'Angemeldet · Warteuhr vor dem Start · Desktop',
	globals: desktop1440Globals
};

/** FE#3181: a deleted circle is announced, not counted down to. */
export const DeletedCircle: StoryObj = {
	name: '1b — Gesprächskreis gelöscht',
	render: () => <Room deletionDueAt="2026-09-20T09:00:00Z" />,
	parameters: { layout: 'fullscreen' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByTestId('pending-deletion-notice')
		).toHaveTextContent(/20\.09\.2026/);
		await expect(canvas.queryByRole('timer')).not.toBeInTheDocument();
		await expect(
			canvas.queryByTestId('group-entry-join')
		).not.toBeInTheDocument();
		/* No layout contract here: it asks for a gate, and a deleted circle
		   has none, like an ended one. */
	}
};

export const DeletedCirclePhone: StoryObj = {
	...DeletedCircle,
	name: '1b — Gesprächskreis gelöscht · Smartphone',
	globals: phone390Globals
};

export const WaitingAreaOverdue: StoryObj = {
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	name: '2 — Termin vorbei, Moderation fehlt noch',
	render: () => <Room start={OVERDUE} />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Der Termin ist vorbei, die Moderation hat die Gruppe noch nicht geöffnet: die Uhr zählt hoch, „Der Start verzögert sich.", „Beitreten" bleibt gesperrt.'
			}
		}
	}
};

/**
 * #1787, Frank 2026-10-19: the moderator has opened the group. No red
 * overdue clock — a grey one counts up how long the group has been on, so
 * whoever comes late sees they can still join.
 */
export const WaitingAreaOpen: StoryObj = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const running = canvasElement.querySelector(
			'[data-cy="group-running"]'
		) as HTMLElement;
		await expect(running).toBeVisible();
		await expect(running).toHaveTextContent('Läuft gerade');
		await expectRunningClock(canvasElement);
		await expect(
			canvas.queryByText('Die Gruppe beginnt gleich.')
		).toBeNull();
		await expect(canvas.getByTestId('group-entry-join')).toBeEnabled();
		// #1785: a date that runs is not one for the calendar; the next ones are.
		await expect(canvas.queryByTestId('group-entry-calendar')).toBeNull();
		await expect(canvas.getByTestId('group-entry-dates')).toHaveTextContent(
			'Nächste Termine'
		);
		await expect(canvas.queryByRole('switch')).toBeNull();
		await expectWaitingRoomLayout(canvasElement);
	},
	name: '2c — Gruppe läuft · 1440',
	globals: desktop1440Globals,
	render: () => <Room start={RUNNING} active />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Die Moderation hat die Gruppe geöffnet: grünes „Läuft gerade", die Uhr zählt hoch, wie lange die Gruppe schon läuft, darunter die Regeln in einer ruhigen Pille. In der Leiste „Nächste Termine" neben „Beitreten". Nichts ist rot (Frank, 19.10.).'
			}
		}
	}
};

export const WaitingAreaOpenMobile: StoryObj = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expectRunningClock(canvasElement);
		const dates = canvas.getByTestId('group-entry-dates');
		const join = canvas.getByTestId('group-entry-join');
		// Its own row above "Beitreten", the full width.
		await expect(dates.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			join.getBoundingClientRect().top
		);
		await expectWaitingRoomLayout(canvasElement);
	},
	name: '3c — Gruppe läuft, mobil',
	globals: phone390Globals,
	render: () => <Room start={RUNNING} active />,
	parameters: { layout: 'fullscreen' }
};

/* #1923: a counsellor removed this person. The server refuses the join with a
   reason; the room says so and keeps "Beitreten" closed. */
const RemovedRoom = () => {
	const { t } = useTranslation();
	return (
		<Room
			start={RUNNING}
			active
			joinBlocked
			joinNotice={t('groupChat.removed.overlay.headline')}
		/>
	);
};

/* The refusal row of the bar: its sentence, a shut "Beitreten", and a row of
   its own. */
const expectRefusalRow = async (canvasElement: HTMLElement, text: string) => {
	const canvas = within(canvasElement);
	const notice = await canvas.findByRole('alert');
	await expect(notice).toHaveTextContent(text);
	await expect(notice).toBeVisible();
	const join = canvas.getByTestId('group-entry-join');
	await expect(join).toBeDisabled();
	// Its own row: clear of "Beitreten" and of every other bar control.
	const box = notice.getBoundingClientRect();
	const overlaps = (other: DOMRect) =>
		box.left < other.right &&
		other.left < box.right &&
		box.top < other.bottom &&
		other.top < box.bottom;
	await expect(overlaps(join.getBoundingClientRect())).toBe(false);
	for (const control of Array.from(
		canvasElement.querySelectorAll<HTMLElement>('button, a')
	).filter((el) => el.getBoundingClientRect().width > 0)) {
		await expect(overlaps(control.getBoundingClientRect())).toBe(false);
	}
	await expect(box.left).toBeGreaterThanOrEqual(0);
	await expect(box.right).toBeLessThanOrEqual(window.innerWidth);
	await expectWaitingRoomLayout(canvasElement);
};

const playRemoved = ({ canvasElement }: { canvasElement: HTMLElement }) =>
	expectRefusalRow(canvasElement, 'Sie wurden aus dieser Gruppe entfernt.');

export const WaitingAreaRemoved: StoryObj = {
	play: playRemoved,
	name: '2d — Aus der Gruppe entfernt · 1366 (#1923)',
	globals: { viewport: { value: 'desktop1366' } },
	render: () => <RemovedRoom />,
	parameters: { layout: 'fullscreen' }
};

export const WaitingAreaRemovedMobile: StoryObj = {
	play: playRemoved,
	name: '3d — Aus der Gruppe entfernt, mobil (#1923)',
	globals: phone390Globals,
	render: () => <RemovedRoom />,
	parameters: { layout: 'fullscreen' }
};

/* A join the server refused without it being an error (Dev, 4 Dec 2026).
   Not invited (403 without a reason): the room says the circle needs an
   invitation and keeps "Beitreten" shut. */
const NoAccessRoom = () => {
	const { t } = useTranslation();
	return (
		<Room
			start={RUNNING}
			active
			joinBlocked
			joinNotice={t('groupChat.joinError.noAccess')}
		/>
	);
};

const playNoAccess = ({ canvasElement }: { canvasElement: HTMLElement }) =>
	expectRefusalRow(
		canvasElement,
		'An dieser Gruppe können Sie nur mit einer Einladung teilnehmen.'
	);

export const WaitingAreaNoAccess: StoryObj = {
	play: playNoAccess,
	name: '2e — Nur mit Einladung · 1366',
	globals: { viewport: { value: 'desktop1366' } },
	render: () => <NoAccessRoom />,
	parameters: { layout: 'fullscreen' }
};

export const WaitingAreaNoAccessMobile: StoryObj = {
	play: playNoAccess,
	name: '3e — Nur mit Einladung, mobil',
	globals: phone390Globals,
	render: () => <NoAccessRoom />,
	parameters: { layout: 'fullscreen' }
};

/* The admission of an audio or video circle ran out (403
   GROUP_ADMISSION_REQUIRED): the person waits again, "Angemeldet" as before,
   and the row says why. */
const AdmissionExpiredRoom = () => {
	const { t } = useTranslation();
	return (
		<Room
			start={RUNNING}
			active
			joinNotice={t('groupChat.joinError.admissionExpired')}
			admissionWaiting={t('groupChat.waitingAdmission.waiting')}
		/>
	);
};

const playAdmissionExpired = async ({
	canvasElement
}: {
	canvasElement: HTMLElement;
}) => {
	await expectRefusalRow(
		canvasElement,
		'Ihr Einlass ist abgelaufen. Sie warten wieder, bis die Gruppenleitung Sie hereinlässt.'
	);
	await expect(
		within(canvasElement).getByTestId('group-entry-join')
	).toHaveTextContent('Angemeldet');
};

export const WaitingAreaAdmissionExpired: StoryObj = {
	play: playAdmissionExpired,
	name: '2f — Einlass abgelaufen · 1366',
	globals: { viewport: { value: 'desktop1366' } },
	render: () => <AdmissionExpiredRoom />,
	parameters: { layout: 'fullscreen' }
};

export const WaitingAreaAdmissionExpiredMobile: StoryObj = {
	play: playAdmissionExpired,
	name: '3f — Einlass abgelaufen, mobil',
	globals: phone390Globals,
	render: () => <AdmissionExpiredRoom />,
	parameters: { layout: 'fullscreen' }
};

const expectRunningClock = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	await expect(canvas.getByRole('timer')).toHaveAttribute(
		'aria-label',
		'Läuft seit: 0 Stunden, 12 Minuten'
	);
	await expect(
		canvasElement.querySelector('[data-cy="group-running-clock"]')
	).toBeVisible();
	const row = canvas.getByTestId('group-entry-more')
		.parentElement as HTMLElement;
	const bar = canvasElement.ownerDocument.querySelector(
		'[data-cy="registration-footer"]'
	) as HTMLElement;
	const gap =
		bar.getBoundingClientRect().top - row.getBoundingClientRect().bottom;
	await expect(Math.abs(gap - 12)).toBeLessThanOrEqual(3);
};

const delayedRoom = (minutes: number): StoryObj => ({
	name: `Wartebereich · ${minutes} Minuten nach dem geplanten Start`,
	render: () => <Room start={new Date(NOW - (minutes * 60 + 17) * 1000)} />,
	parameters: { layout: 'fullscreen' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole('switch')).toBeNull();
		await expect(canvas.getByRole('timer')).toHaveTextContent(
			`+${String(minutes).padStart(2, '0')}:17`
		);
		await expectOverdueClockOnOneRow(canvasElement);
		await expectRingVisible(canvasElement);
		await expectWaitingRoomLayout(canvasElement);
	}
});
export const WaitingAreaThreeMinutesLate = delayedRoom(3);
export const WaitingAreaTenMinutesLate = delayedRoom(10);

/**
 * Frank, 2026-10-16: the live chat's consent ("Sie sind dran", waving hand,
 * checkbox) in every waiting room. Here it slides into the bar on
 * "Beitreten", instead of a dialog inside the chat afterwards.
 */
export const WaitingAreaConsent: StoryObj = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		(await canvas.findByTestId('group-entry-join')).click();
		await expect(
			await within(canvasElement.ownerDocument.body).findByRole(
				'checkbox'
			)
		).toBeInTheDocument();
		// The rules once, numbered in order, while the bar asks.
		const intro = canvasElement.querySelector(
			'[data-cy="group-rules-intro"]'
		) as HTMLElement;
		await expect(intro.querySelectorAll('li')).toHaveLength(RULES.length);
		await expect(intro).toHaveTextContent('Läuft seit 12:47');
		await expect(
			canvasElement.ownerDocument.querySelector(
				'[data-cy="consent-completion"]'
			)
		).not.toBeNull();
		await expectWaitingRoomLayout(canvasElement);
	},
	name: '2b — Beitreten: Regeln und Einwilligung · 1440',
	globals: desktop1440Globals,
	render: () => <Room start={RUNNING} active />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: '„Beitreten" zeigt einmal die Regeln der Gruppe — nummeriert, alle auf einmal, nichts bewegt sich (Frank, 19.10.: „ohne dass die eben rot sind") — und öffnet die Einwilligung des Live-Chats in der Leiste: winkende Hand, Kästchen, rundes X. Erst mit Haken geht es in die Gruppe; die Zustimmung wird dabei gespeichert.'
			}
		}
	}
};

const variedRules = [
	RULES[0],
	'Wir sprechen aus unserer eigenen Erfahrung und lassen anderen die Zeit, ihre Gedanken in Ruhe zu formulieren.',
	RULES[2],
	'Wenn Sie eine Pause brauchen, können Sie sich jederzeit kurz zurückziehen und später wieder dazukommen.',
	RULES[3]
];
export const WaitingAreaLongRules: StoryObj = {
	...WaitingAreaConsent,
	name: 'Beitreten · unterschiedlich lange Regeln',
	render: () => <Room start={RUNNING} active rules={variedRules} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByTestId('group-entry-join'));
		const items = canvasElement.querySelectorAll(
			'[data-cy="group-rules-intro"] li'
		);
		await expect(items).toHaveLength(variedRules.length);
		for (const item of items)
			await expect(item.scrollWidth).toBeLessThanOrEqual(
				item.clientWidth
			);
		await expectWaitingRoomLayout(canvasElement);
	}
};
export const WaitingAreaConsentReady: StoryObj = {
	name: 'Beitreten · nach Zustimmung',
	globals: phone390Globals,
	parameters: { layout: 'fullscreen' },
	render: () => <Room start={RUNNING} active />,
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(await page.findByTestId('group-entry-join'));
		const checkbox = await page.findByRole('checkbox');
		const gate = page.getByTestId('group-entry-join');
		await expect(gate).toHaveAttribute('aria-disabled', 'true');
		const lock = () => gate.querySelector('[data-cy="consent-lock"]');
		await waitFor(() => expect(lock()).toBeVisible());
		await userEvent.click(gate);
		await waitFor(() => expect(lock()).toBeVisible());
		await expect(checkbox).toHaveFocus();
		await expect(checkbox).not.toBeChecked();
		await userEvent.click(checkbox);
		await expect(gate).toHaveAttribute('data-cy-state', 'ready');
		await expect(gate).toBeEnabled();
		await expect(lock()).toBeNull();
		await expectWaitingRoomLayout(canvasElement);
	}
};

export const WaitingAreaConsentMobile: StoryObj = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		(await canvas.findByTestId('group-entry-join')).click();
		const intro = await waitFor(() => {
			const found = canvasElement.querySelector(
				'[data-cy="group-rules-intro"]'
			);
			expect(found).not.toBeNull();
			return found as HTMLElement;
		});
		await expect(intro.querySelectorAll('li')).toHaveLength(RULES.length);
		await expectWaitingRoomLayout(canvasElement);
	},
	name: '3d — Beitreten: Regeln und Einwilligung, mobil',
	globals: phone390Globals,
	render: () => <Room start={RUNNING} active />,
	parameters: { layout: 'fullscreen' }
};

/**
 * #1499 bug A — the overdue clock at 1440 on the page a client lands on from
 * the invite link. This is the exact state of Frank's screenshot of 22.09.2026:
 * 140 minutes past the start. The two digit groups used to be allowed to wrap,
 * and the seconds group dropped onto a second row and painted over the "Das
 * Warten wird langsam etwas unangenehm …" caption. The minutes group now draws
 * three digits and the row stays one row — the mini-clocks shrink instead.
 */
export const WaitingAreaOverdue3Digits: StoryObj = {
	name: '2a — Läuft schon, über 99 Minuten (1440)',
	globals: desktop1440Globals,
	render: () => <Room start={OVERDUE_3_DIGITS} />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Auch bei über 99 Minuten bleiben die vollständigen Minuten und Sekunden in einer Zeile.'
			}
		}
	},
	play: async ({ canvasElement }) => {
		await expectOverdueClockOnOneRow(canvasElement, 3);
		await expectCaptionClear(canvasElement);
	}
};

export const WaitingAreaOverdue3DigitsMobile: StoryObj = {
	name: '2b — Läuft schon, über 99 Minuten (390)',
	globals: phone390Globals,
	render: () => <Room start={OVERDUE_3_DIGITS} />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Derselbe Fall auf 390 pt. Auch hier eine Reihe; die Miniaturuhren werden kleiner, nicht die Reihe zweizeilig.'
			}
		}
	},
	play: async ({ canvasElement }) => {
		await expectOverdueClockOnOneRow(canvasElement, 3);
		await expectCaptionClear(canvasElement);
	}
};

/** Where the calendar row sits: one line above "Beitreten". */
const calendarRow = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const add = await canvas.findByTestId('group-entry-calendar');
	const dates = canvas.getByTestId('group-entry-dates');
	const join = canvas.getByTestId('group-entry-join');
	const bar = canvasElement.ownerDocument.querySelector(
		'[data-cy="registration-footer"]'
	) as HTMLElement;
	await expect(bar.contains(add)).toBe(true);
	await expect(bar.contains(dates)).toBe(true);
	await waitFor(() =>
		expect(add.getBoundingClientRect().width).toBeGreaterThan(0)
	);
	const a = add.getBoundingClientRect();
	const d = dates.getBoundingClientRect();
	// Side by side, both above "Beitreten".
	await expect(Math.abs(a.top - d.top)).toBeLessThanOrEqual(1);
	await expect(a.right).toBeLessThanOrEqual(d.left);
	await expect(a.bottom).toBeLessThanOrEqual(
		join.getBoundingClientRect().top
	);
	return { add, dates };
};

/**
 * Frank, 2026-10-19 ("auf dem Desktop … ein bisschen schwach"): the calendar
 * is a split pill beside "Beitreten" in the bar's one row, the date and the
 * rhythm stand under the headline, and the shut "Beitreten" says when it
 * opens.
 */
export const WaitingAreaCalendarSplit: StoryObj = {
	name: '1c — Kalender neben „Beitreten": geteilte Pille · 1440',
	globals: desktop1440Globals,
	render: () => <Room />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const add = await canvas.findByTestId('group-entry-calendar');
		const dates = canvas.getByTestId('group-entry-dates');
		const join = canvas.getByTestId('group-entry-join');
		await waitFor(() =>
			expect(add.getBoundingClientRect().width).toBeGreaterThan(0)
		);
		await expect(add).toHaveTextContent('Termin eintragen');
		await expect(dates).toHaveTextContent('Alle Termine');
		// One row: pill left, "Beitreten" right, centred on one line.
		const a = add.getBoundingClientRect();
		const d = dates.getBoundingClientRect();
		const j = join.getBoundingClientRect();
		await expect(a.right).toBeLessThanOrEqual(d.left);
		await expect(d.right).toBeLessThanOrEqual(j.left);
		await expect(
			Math.abs(a.top + a.height / 2 - (j.top + j.height / 2))
		).toBeLessThanOrEqual(2);
		await expect(add.scrollWidth).toBeLessThanOrEqual(add.clientWidth);
		await expect(join).toHaveTextContent(/ab .*\d{2}:\d{2}/);
		await expect(
			canvasElement.querySelector('[data-cy="group-entry-rhythm"]')
		).toHaveTextContent('jede Woche');
		await expectWaitingRoomLayout(canvasElement);
	},
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'In der Leiste eine Zeile: links die geteilte Pille „Termin eintragen | Alle Termine →", rechts „Beitreten" mit „ab Do., 18:00". Unter der Überschrift Datum, Uhrzeit und Rhythmus. Sobald die Gruppe läuft, bleibt nur „Nächste Termine" (2c).'
			}
		}
	}
};

/** The dates view: the middle changes, "Beitreten" stays. */
export const WaitingAreaDates: StoryObj = {
	name: '1d — Die nächsten Treffen · 1440',
	globals: desktop1440Globals,
	render: () => <Room />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		(await canvas.findByTestId('group-entry-dates')).click();
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll(
					'[data-cy="group-upcoming-date"]'
				)
			).toHaveLength(3)
		);
		// The panel slides in from the right; judge it once it has arrived.
		await waitFor(() =>
			expect(canvas.getByText('Die nächsten Treffen')).toBeVisible()
		);
		await expect(canvas.getByTestId('group-upcoming-series')).toBeVisible();
		await expect(
			canvasElement.querySelector('[data-next="true"]')
		).toHaveTextContent('Nächster');
		await expect(canvas.getByTestId('group-dates-back')).toBeVisible();
		await expect(
			canvas.getAllByTestId('group-upcoming-date-add')
		).toHaveLength(3);
		await expect(canvas.getByTestId('group-entry-join')).toBeVisible();
		// The list has its own buttons; the bar does not repeat them.
		await expect(canvas.queryByTestId('group-entry-dates')).toBeNull();
	},
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: '„Alle Termine" ersetzt die Uhr wie „Mehr erfahren": oben „Zurück zum Countdown", dann die Treffen als Kacheln wie die Öffnungszeiten des Live-Chats — der nächste markiert, jeder mit „Eintragen" — und eine Kachel „Alle auf einmal" für die ganze Serie (Google und .ics; Outlooks Weblink kennt keine Serie). Unten bleibt „Beitreten".'
			}
		}
	}
};

export const WaitingAreaDatesMobile: StoryObj = {
	name: '3b — Kalender-Zeile und Termine, mobil',
	globals: phone375Globals,
	render: () => <Room />,
	play: async ({ canvasElement }) => {
		const { add, dates } = await calendarRow(canvasElement);
		await expect(add).toHaveTextContent('Eintragen');
		await expect(dates).toHaveTextContent('Alle Termine');
		// Assist pills: a finger's 44 px, not the bar's 56.
		await expect(Math.round(add.getBoundingClientRect().height)).toBe(44);
		dates.click();
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll(
					'[data-cy="group-upcoming-date"]'
				)
			).toHaveLength(3)
		);
	},
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Auf dem Handy zwei ruhige Pillen nebeneinander über „Beitreten": „Eintragen" und „Alle Termine →". „Beitreten" behält die ganze Breite und sagt, ab wann es offen ist. Die Termine als Zeilen mit Datumsmarke.'
			}
		}
	}
};

export const WaitingAreaMobile: StoryObj = {
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement),
	name: '3 — Wartebereich, mobil',
	globals: phone375Globals,
	render: () => <Room />,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				story: 'Das Zifferblatt passt sich der verfügbaren Breite und Höhe an.'
			}
		}
	}
};

/**
 * Dev test of #1499: Träger 2's light-blue brand colour (#b4ddee) made
 * "Zum Kalender hinzufügen" and "Mehr erfahren" unreadable (~1.4:1 on
 * white). Their labels now use the legible brand text tone; filled areas
 * such as the stage keep the Träger's pastel.
 */
export const WaitingAreaLightBrandColour: StoryObj = {
	name: '1b — Wartebereich, helle Trägerfarbe (Träger 2) · 1440',
	globals: desktop1440Globals,
	render: () => <Room />,
	parameters: { layout: 'fullscreen', orisoSeed: '#b4ddee' },
	play: async ({ canvasElement }) => {
		const calendar = within(canvasElement).getByRole('button', {
			name: /zum Kalender hinzufügen/i
		});
		const dates = within(canvasElement).getByRole('button', {
			name: /Alle Termine/
		});
		const more = within(canvasElement).getByRole('button', {
			name: /Mehr erfahren/
		});
		for (const button of [calendar, dates, more]) {
			await expect(
				wcagContrast(
					getComputedStyle(button).color,
					effectiveBackground(button)
				)
			).toBeGreaterThanOrEqual(4.5);
		}
	}
};
