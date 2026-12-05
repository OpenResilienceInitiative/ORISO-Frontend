/**
 * Exploration, not product code (Frank, 2026-12-05). Builds on the thread
 * pennants of FE#2848 / PR #2849 and asks how far the pennant principle
 * carries: label cascade, peek menus, importance, a corner stack instead of
 * the phone FAB, the title area, the widget area, the close "x" on the
 * pennant and the slide into the side panel.
 *
 * Every story is a static mock-up made from the shipped `.appointmentPennant`
 * shape, so the variants read like the real header. Nothing here is wired
 * to data, and nothing here is final.
 */
import * as React from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import clsx from 'clsx';
import '../../sessionsList/timeline/appointmentPennant.styles.scss';
import './headerExplorations.styles.scss';
import { ReactComponent as ThreadGlyph } from '../../../resources/img/icons/fab-menu-thread.svg';
import { ReactComponent as SupervisionGlyph } from '../../../resources/img/icons/supervision_circ_400_24px.svg';
import { ReactComponent as TeamGlyph } from '../../../resources/img/icons/speech-bubble-team.svg';
import { ReactComponent as CalendarGlyph } from '../../../resources/img/icons/calendar.svg';
import { ReactComponent as VideoGlyph } from '../../../resources/img/icons/video-call.svg';
import { ReactComponent as CallGlyph } from '../../../resources/img/icons/call.svg';
import { ReactComponent as DocGlyph } from '../../../resources/img/icons/file-doc.svg';
import { ReactComponent as PenGlyph } from '../../../resources/img/icons/pen.svg';
import { ReactComponent as FabGlyph } from '../../../resources/img/icons/fab-menu-thread.svg';

type Glyph = React.FC<React.SVGProps<SVGSVGElement>>;

const THREADS = [
	{ text: 'Wie lange dauert der Antrag beim Jobcenter?', short: 'Jobcenter', n: 2, unread: true },
	{ text: 'Kurze Frage zum Wohngeld', short: 'Wohngeld', n: 1 },
	{ text: 'Der Brief vom Vermieter', short: 'Vermieter', n: 3 },
	{ text: 'Können wir über die Schulden sprechen?', short: 'Schulden', n: 12, unread: true },
	{ text: 'Das Formular ist angekommen', short: 'Formular', n: 2 }
];

// --- Building blocks --------------------------------------------------------

interface PProps {
	icon: Glyph;
	text?: string;
	count?: number;
	tone?: 'grey' | 'rose';
	pressed?: boolean;
	dot?: boolean;
	big?: boolean;
	pulse?: boolean;
	hot?: boolean;
	close?: boolean;
	other?: boolean;
	title?: string;
	className?: string;
	style?: React.CSSProperties;
	children?: React.ReactNode;
}

/** One pennant in the shipped shape, with the exploration states. */
const P = ({
	icon: Icon,
	text,
	count,
	tone = 'grey',
	pressed,
	dot,
	big,
	pulse,
	hot,
	close,
	other,
	title,
	className,
	style,
	children
}: PProps) => (
	<span
		className={clsx(
			'appointmentPennant xh-p',
			tone === 'rose' && 'xh-p--rose',
			pressed && 'xh-p--pressed',
			!text && count === undefined && !close && 'xh-p--iconOnly',
			big && 'xh-p--big',
			pulse && 'xh-p--pulse',
			hot && 'xh-p--hot',
			other && 'appointmentPennant--other',
			className
		)}
		title={title ?? text}
		style={style}
	>
		<span className="appointmentPennant__bubble">
			<Icon />
			{dot && <span className="xh-p__dot" />}
		</span>
		{text && <span className="xh-p__text">{text}</span>}
		{count !== undefined && <span className="xh-p__count">{count}</span>}
		{close && <span className="xh-p__close">×</span>}
		{children}
	</span>
);

const Topic = ({ label = 'Sozialberatung' }: { label?: string }) => (
	<span className="xh__topic">{label}</span>
);

interface HeadProps {
	title?: React.ReactNode;
	sub?: React.ReactNode;
	right?: React.ReactNode;
	avatar?: boolean;
}

const Head = ({
	title = 'Sonnenblume_47',
	sub = 'Ratsuchende:r',
	right,
	avatar = true
}: HeadProps) => (
	<div className="xh__head">
		{avatar && <span className="xh__avatar">S</span>}
		<span className="xh__title">
			{typeof title === 'string' ? <b>{title}</b> : title}
			{sub && <small>{sub}</small>}
		</span>
		{right}
		<button type="button" className="xh__kebab" aria-label="Mehr">
			⋮
		</button>
	</div>
);

const Card = ({
	width,
	head,
	row,
	children,
	style
}: {
	width?: number;
	head?: React.ReactNode;
	row: React.ReactNode;
	children?: React.ReactNode;
	style?: React.CSSProperties;
}) => (
	<div className="xh__card" style={{ width, ...style }}>
		{head ?? <Head />}
		<div className="xh__row">{row}</div>
		{children}
		<div className="xh__chat" aria-hidden>
			<i />
			<i />
			<i />
		</div>
	</div>
);

const Variant = ({
	label,
	note,
	children
}: {
	label: string;
	note?: string;
	children: React.ReactNode;
}) => (
	<section className="xh__variant">
		<p className="xh__caption">{label}</p>
		{children}
		{note && <p className="xh__note">{note}</p>}
	</section>
);

const Stack = ({
	items,
	n,
	open,
	flat,
	style
}: {
	items: { icon: Glyph; tone?: 'rose' | 'grey' | 'live' }[];
	n?: number;
	open?: boolean;
	flat?: boolean;
	style?: React.CSSProperties;
}) => (
	<span
		className={clsx(
			'xh-stack',
			open && 'xh-stack--open',
			flat && 'xh-stack--flat'
		)}
		style={style}
	>
		{items.map(({ icon: Icon, tone = 'grey' }, i) => (
			<span key={i} className={`xh-stack__b xh-stack__b--${tone}`}>
				<Icon />
			</span>
		))}
		{n !== undefined && <span className="xh-stack__n">{n}</span>}
	</span>
);

interface MenuRow {
	icon: Glyph;
	label: string;
	sub?: string;
	unread?: boolean;
	active?: boolean;
	tone?: 'rose' | 'grey' | 'live';
}

const toneVars = (tone: MenuRow['tone']): React.CSSProperties =>
	tone === 'grey'
		? ({
				'--b-bg': 'var(--xh-on-grey)',
				'--b-fg': 'var(--xh-grey)'
			} as React.CSSProperties)
		: tone === 'live'
			? ({ '--b-bg': '#1b6c2e', '--b-fg': '#fff' } as React.CSSProperties)
			: {};

const Menu = ({
	title,
	rows,
	look = 'rose',
	style
}: {
	title?: string;
	rows: MenuRow[];
	look?: 'rose' | 'grey';
	style?: React.CSSProperties;
}) => (
	<div className={`xh-menu xh-menu--${look}`} style={style} role="menu">
		{title && <header>{title}</header>}
		{rows.map((row, i) => (
			<div
				key={i}
				role="menuitem"
				className={clsx(
					'xh-menu__item',
					row.active && 'xh-menu__item--active'
				)}
			>
				<span className="xh-menu__icon" style={toneVars(row.tone)}>
					<row.icon />
				</span>
				<span>
					{row.label}
					{row.sub && <small>{row.sub}</small>}
				</span>
				{row.unread && <span className="xh-menu__dot" />}
			</div>
		))}
	</div>
);

const Page = ({ children }: { children: React.ReactNode }) => (
	<div className="xh">{children}</div>
);

// --- 1 · Label cascade ------------------------------------------------------

const cascadeRow = (level: 0 | 1 | 2 | 3) => {
	const team = <P icon={TeamGlyph} text={level < 2 ? 'Team-Chat' : undefined} />;
	const appt = (
		<P
			icon={CalendarGlyph}
			tone="rose"
			text={level === 0 ? 'Do 12.12. · 10:00' : level === 1 ? '12.12.' : undefined}
		/>
	);
	if (level === 3) {
		return (
			<>
				<Topic />
				<span className="xh__spacer" />
				<Stack
					items={[
						{ icon: CalendarGlyph, tone: 'rose' },
						{ icon: TeamGlyph },
						{ icon: ThreadGlyph }
					]}
					n={7}
				/>
			</>
		);
	}
	const shown = level === 2 ? 2 : 2;
	return (
		<>
			<Topic />
			{team}
			{appt}
			{THREADS.slice(0, shown).map((t, i) => (
				<P
					key={i}
					icon={ThreadGlyph}
					text={level === 0 ? t.text : level === 1 ? t.short : undefined}
					count={t.n}
					dot={t.unread}
					pressed={i === 1}
				/>
			))}
			<P icon={ThreadGlyph} text={`+${THREADS.length - shown}`} dot />
		</>
	);
};

const LabelCascade = () => (
	<Page>
		<div style={{ display: 'grid', gap: 28 }}>
			<Variant
				label="Stufe 1 · viel Platz (Desktop 1180): Auszug + Zahl"
				note="Wie PR #2849 Variante A. Termin mit Wochentag und Uhrzeit."
			>
				<Card width={1180} row={cascadeRow(0)} />
			</Variant>
			<Variant
				label="Stufe 2 · Tablet 820: Stichwort + Zahl"
				note="Statt des abgeschnittenen Satzes ein Stichwort: das selbst vergebene Kurz-Label oder das erste Hauptwort."
			>
				<Card width={820} row={cascadeRow(1)} />
			</Variant>
			<Variant
				label="Stufe 3 · eng (600): nur Blase + Zahl"
				note="Name per Tooltip und Screenreader. Team und Termin nur noch als Blase."
			>
				<Card width={600} row={cascadeRow(2)} />
			</Variant>
			<Variant
				label="Stufe 4 · Phone 390: alles sammelt sich rechts als Stapel"
				note="Ein Druck auf den Stapel öffnet das Menü (siehe Idee 4)."
			>
				<Card width={390} row={cascadeRow(3)} />
			</Variant>
			<div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
				<Variant
					label="Tooltip beim Hovern"
					note="Volle Wurzelnachricht, Antworten, neu seit."
				>
					<Card
						width={560}
						row={
							<>
								<Topic />
								<P icon={ThreadGlyph} count={2} dot />
								<P icon={ThreadGlyph} count={1} pressed />
								<P icon={ThreadGlyph} count={3} />
								<P icon={ThreadGlyph} count={12} dot />
							</>
						}
					>
						<span className="xh-tooltip" style={{ left: 200, top: 110 }}>
							Thread 4 · „Können wir über die Schulden sprechen?“
							<br />
							12 Antworten · 2 neu
						</span>
					</Card>
				</Variant>
				<Variant
					label="Umbenennen mit einem Klick"
					note="Doppelklick oder Stift im Peek-Menü; das Label gilt für alle im Team."
				>
					<Card
						width={560}
						row={
							<>
								<Topic />
								<P icon={ThreadGlyph} text="Jobcenter" count={2} />
								<span className="xh-rename">
									<span
										className="appointmentPennant__bubble"
										style={
											{
												'--pennant-on-accent': 'var(--xh-on-rose)',
												'--pennant-accent': 'var(--xh-rose)'
											} as React.CSSProperties
										}
									>
										<ThreadGlyph />
									</span>
									<input defaultValue="Wohngeld 2027" aria-label="Thread umbenennen" />
									↵
								</span>
								<P icon={ThreadGlyph} text="Vermieter" count={3} />
							</>
						}
					/>
				</Variant>
			</div>
		</div>
	</Page>
);

// --- 2 · Peek menus ---------------------------------------------------------

const hiddenRows: MenuRow[] = [
	{ icon: ThreadGlyph, label: 'Können wir über die Schulden sprechen?', sub: '12 Antworten · 2 neu', unread: true },
	{ icon: ThreadGlyph, label: 'Das Formular ist angekommen', sub: '2 Antworten' },
	{ icon: ThreadGlyph, label: 'Meine Tochter hat Probleme', sub: '4 Antworten' }
];

const PeekMenus = () => (
	<Page>
		<div className="xh__grid">
			<Variant
				label="A · heute: graues Menü"
				note="Logisch gut, aber stilistisch fremd neben den rosa Wimpeln; „+3“ verrät nicht, wo Neues ist."
			>
				<Card
					style={{ minHeight: 470 }}
					row={
						<>
							<Topic />
							<P icon={ThreadGlyph} count={2} />
							<P icon={ThreadGlyph} count={1} pressed />
							<P icon={ThreadGlyph} text="+3" />
						</>
					}
				>
					<Menu look="grey" rows={hiddenRows} style={{ left: 60, top: 108 }} />
				</Card>
			</Variant>
			<Variant
				label="B · rosa Menü, „+3“ zeigt Mini-Blasen"
				note="Das Menü trägt die Wimpel-Optik. Am „+n“ sieht man schon, welcher versteckte Thread neu ist."
			>
				<Card
					style={{ minHeight: 470 }}
					row={
						<>
							<Topic />
							<P icon={ThreadGlyph} count={2} />
							<P icon={ThreadGlyph} count={1} pressed />
							<Stack
								open
								items={[
									{ icon: ThreadGlyph, tone: 'rose' },
									{ icon: ThreadGlyph },
									{ icon: ThreadGlyph }
								]}
								n={3}
							/>
						</>
					}
				>
					<Menu title="3 weitere Threads" rows={hiddenRows} style={{ left: 60, top: 108 }} />
				</Card>
			</Variant>
			<Variant
				label="C · Peek auf einen Wimpel"
				note="Ein Druck auf „Supervision“ zeigt kurz, was drin ist (5 offen), statt sofort das Panel zu öffnen. Zweiter Druck oder „Öffnen“ öffnet."
			>
				<Card
					style={{ minHeight: 470 }}
					row={
						<>
							<Topic />
							<P icon={SupervisionGlyph} text="Supervision" count={5} tone="rose" pressed dot />
							<P icon={ThreadGlyph} count={2} />
						</>
					}
				>
					<Menu
						title="Supervision · 5 offen"
						rows={[
							{ icon: CalendarGlyph, label: 'Termin Fr 13.12. · 14:00', sub: 'mit Dr. Weber' },
							{ icon: SupervisionGlyph, label: 'Rückfrage zur Gefährdung', sub: 'unbeantwortet seit 2 Tagen', unread: true },
							{ icon: SupervisionGlyph, label: 'Notiz zum Erstgespräch', sub: 'unbeantwortet', unread: true },
							{ icon: SupervisionGlyph, label: 'Supervision öffnen →', active: true }
						]}
						style={{ left: 60, top: 108 }}
					/>
				</Card>
			</Variant>
		</div>
	</Page>
);

// --- 3 · Importance, urgency, nesting --------------------------------------

const Importance = () => (
	<Page>
		<div className="xh__grid">
			<Variant
				label="A · wird größer"
				note="Termin war gerade: der Wimpel hängt tiefer und die Blase wächst. Die anderen bleiben ruhig."
			>
				<Card
					row={
						<>
							<Topic />
							<P icon={CalendarGlyph} text="Termin war heute" tone="rose" big />
							<P icon={ThreadGlyph} count={2} />
						</>
					}
				/>
			</Variant>
			<Variant label="B · wird roter" note="Kräftiger Rand und tiefere Füllung, ohne Bewegung.">
				<Card
					row={
						<>
							<Topic />
							<P icon={SupervisionGlyph} text="Supervision" count={3} tone="rose" hot />
							<P icon={ThreadGlyph} count={2} />
						</>
					}
				/>
			</Variant>
			<Variant
				label="C · „wabert“ dezent"
				note="Ein langsamer weicher Schein (2,4 s), aus bei „Bewegung reduzieren“."
			>
				<Card
					row={
						<>
							<Topic />
							<P icon={SupervisionGlyph} text="Supervision" count={3} tone="rose" pulse />
							<P icon={ThreadGlyph} count={2} />
						</>
					}
				/>
			</Variant>
			<Variant
				label="D · Abzeichen hängen am Wimpel"
				note="Die Supervision hat ihr eigenes Leben: ein Termin und eine unbeantwortete Nachricht hängen als runde Abzeichen unter dem Wimpel."
			>
				<Card
					row={
						<>
							<Topic />
							<P icon={SupervisionGlyph} text="Supervision" tone="rose" big>
								<span className="xh-hang">
									<span className="xh-hang__b">
										<CalendarGlyph />
									</span>
									<span className="xh-hang__b xh-hang__b--alert">1</span>
								</span>
							</P>
							<P icon={ThreadGlyph} count={2} />
						</>
					}
				/>
			</Variant>
			<Variant
				label="E · Mini-Wimpel hängen am Wimpel"
				note="Die Kinder der Supervision als kleine Wimpel mit Datum und Zahl; ein Druck darauf springt direkt hin."
			>
				<Card
					row={
						<>
							<Topic />
							<P icon={SupervisionGlyph} text="Supervision" tone="rose" big>
								<span className="xh-mini">
									<span className="xh-mini__p">
										<CalendarGlyph />
										13.12.
									</span>
									<span className="xh-mini__p">
										<SupervisionGlyph />2 offen
									</span>
								</span>
							</P>
							<P icon={ThreadGlyph} count={2} />
						</>
					}
				/>
			</Variant>
		</div>
	</Page>
);

// --- 4 · Corner stack instead of the phone FAB -----------------------------

const phoneHead = <Head title="Teamberatung" sub="Sonnenblume_47" avatar={false} />;

const CornerStack = () => (
	<Page>
		<div className="xh__grid">
			<Variant
				label="Heute · FAB unten rechts"
				note="Verdeckt Nachrichten, sitzt neben dem Senden-Knopf, zeigt nicht, was drin ist."
			>
				<Card width={358} head={phoneHead} row={<Topic label="Teamberatung" />} style={{ minHeight: 360 }}>
					<span className="xh-fab">
						<FabGlyph />
					</span>
				</Card>
			</Variant>
			<Variant
				label="A · Stapel hängt rechts oben am Strich"
				note="Kein FAB mehr. Die Blasen schieben sich ineinander wie Avatare; der rote Punkt zeigt Neues."
			>
				<Card
					width={358}
					head={phoneHead}
					style={{ minHeight: 360 }}
					row={
						<>
							<Topic label="Teamberatung" />
							<span className="xh__spacer" />
							<span style={{ position: 'relative' }}>
								<Stack
									items={[
										{ icon: CalendarGlyph, tone: 'rose' },
										{ icon: SupervisionGlyph, tone: 'rose' },
										{ icon: ThreadGlyph }
									]}
									n={5}
								/>
								<span className="xh-p__dot" style={{ top: 10, right: -2 }} />
							</span>
						</>
					}
				/>
			</Variant>
			<Variant
				label="A geöffnet · rosa Menü"
				note="Ein Druck öffnet die Liste. Der aktive Nebenchat ist markiert, Neues mit Punkt; der Hauptchat ist immer erste Zeile."
			>
				<Card
					width={358}
					head={phoneHead}
					style={{ minHeight: 420 }}
					row={
						<>
							<Topic label="Teamberatung" />
							<span className="xh__spacer" />
							<Stack
								open
								items={[
									{ icon: CalendarGlyph, tone: 'rose' },
									{ icon: SupervisionGlyph, tone: 'rose' },
									{ icon: ThreadGlyph }
								]}
								n={5}
							/>
						</>
					}
				>
					<Menu
						rows={[
							{ icon: TeamGlyph, label: 'Hauptchat', sub: 'Teamberatung', tone: 'grey', active: true },
							{ icon: CalendarGlyph, label: 'Termin Do 12.12. · 10:00' },
							{ icon: SupervisionGlyph, label: 'Supervision', sub: '1 unbeantwortet', unread: true },
							{ icon: ThreadGlyph, label: 'Wie lange dauert der Antrag …', sub: '2 Antworten', tone: 'grey', unread: true },
							{ icon: ThreadGlyph, label: 'Kurze Frage zum Wohngeld', sub: '1 Antwort', tone: 'grey' }
						]}
						style={{ right: 10, top: 108, width: 300 }}
					/>
				</Card>
			</Variant>
			<Variant
				label="B · der wichtigste bleibt sichtbar"
				note="Ein Wimpel mit Neuem tritt aus dem Stapel heraus (hier der Thread), der Rest bleibt gestapelt."
			>
				<Card
					width={358}
					head={phoneHead}
					style={{ minHeight: 360 }}
					row={
						<>
							<Topic label="Teamberatung" />
							<span className="xh__spacer" />
							<P icon={ThreadGlyph} count={2} dot pulse />
							<Stack items={[{ icon: CalendarGlyph, tone: 'rose' }, { icon: SupervisionGlyph, tone: 'rose' }]} n={4} />
						</>
					}
				/>
			</Variant>
			<Variant
				label="C · Stapel oben in der Kopfzeile"
				note="Neben dem ⋮ statt am Strich: spart die Wimpel-Reihe ganz, wirkt aber eher wie ein Menü als wie Wimpel."
			>
				<Card
					width={358}
					style={{ minHeight: 360 }}
					head={
						<Head
							title="Teamberatung"
							sub="Sonnenblume_47"
							avatar={false}
							right={
								<Stack
									flat
									items={[
										{ icon: CalendarGlyph, tone: 'rose' },
										{ icon: SupervisionGlyph, tone: 'rose' },
										{ icon: ThreadGlyph }
									]}
									n={5}
								/>
							}
						/>
					}
					row={<Topic label="Teamberatung" />}
				/>
			</Variant>
		</div>
	</Page>
);

// --- 5 · Title area ---------------------------------------------------------

const TitleArea = () => (
	<Page>
		<div className="xh__grid">
			<Variant label="Heute" note="Das Pseudonym ist der Titel; die zweite Zeile ist die Rolle.">
				<Card row={<Topic />} />
			</Variant>
			<Variant
				label="A · eigener Titel oben, Pseudonym darunter"
				note="Wie bei der Supervision zwei Zeilen. Ein Druck auf den Titel macht ihn editierbar (Stift erscheint beim Hovern)."
			>
				<Card
					head={
						<Head
							title={
								<button type="button" className="xh__titleBtn">
									<b>Wohnungssuche nach Trennung</b>
									<PenGlyph />
								</button>
							}
							sub="Sonnenblume_47 · Ratsuchende:r"
						/>
					}
					row={<Topic />}
				/>
			</Variant>
			<Variant label="A · beim Bearbeiten" note="Enter speichert, Esc verwirft; leer = zurück zum Pseudonym.">
				<Card
					head={
						<Head
							title={<input className="xh__titleInput" defaultValue="Wohnungssuche nach Trennung" aria-label="Titel" />}
							sub="Sonnenblume_47 · Ratsuchende:r"
						/>
					}
					row={<Topic />}
				/>
			</Variant>
			<Variant
				label="B · Gruppe als Chip über dem Titel"
				note="Für Sammel-Ansichten: „Wohnen“ gruppiert mehrere Anfragen. Titel bleibt das Pseudonym."
			>
				<Card
					head={
						<Head
							title={
								<>
									<span className="xh__groupChip">Wohnen</span>
									<b>Sonnenblume_47</b>
								</>
							}
							sub={null}
						/>
					}
					row={<Topic />}
				/>
			</Variant>
		</div>
	</Page>
);

// --- 6 · Widget area --------------------------------------------------------

const widgetsFull = (
	<span className="xh-widgets">
		<span className="xh-widget xh-widget--live">
			<VideoGlyph />
			Video · 12:04
		</span>
		<span className="xh-widget">
			<CallGlyph />
			Audio
		</span>
		<span className="xh-widget xh-widget--on">
			<DocGlyph />
			Dokument
		</span>
	</span>
);

const widgetsIcons = (
	<span className="xh-widgets">
		<span className="xh-widget xh-widget--live xh-widget--icon">
			<VideoGlyph />
		</span>
		<span className="xh-widget xh-widget--icon">
			<CallGlyph />
		</span>
		<span className="xh-widget xh-widget--on xh-widget--icon">
			<DocGlyph />
		</span>
	</span>
);

const widgetsStack = (open = false) => (
	<Stack
		flat
		open={open}
		items={[
			{ icon: VideoGlyph, tone: 'live' },
			{ icon: CallGlyph, tone: 'rose' },
			{ icon: DocGlyph, tone: 'rose' }
		]}
	/>
);

const Widgets = () => (
	<Page>
		<div style={{ display: 'grid', gap: 28 }}>
			<Variant
				label="Desktop · Widget-Bereich mit Worten"
				note="Blau in deiner Skizze: Funktionen, die man an- und ausschaltet. Grün = läuft (Video seit 12:04)."
			>
				<Card width={1180} head={<Head right={widgetsFull} />} row={<Topic />} />
			</Variant>
			<Variant label="Tablet · nur Symbole" note="Der Titel bekommt den Platz zurück.">
				<Card width={820} head={<Head right={widgetsIcons} />} row={<Topic />} />
			</Variant>
			<div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
				<Variant label="Phone · Symbole schieben sich ineinander" note="Wie die Avatare. Der laufende Call liegt vorne.">
					<Card width={358} head={<Head title="Sonnenblume_47" right={widgetsStack()} />} row={<Topic />} />
				</Variant>
				<Variant label="Phone · Druck = Menü" note="Video, Audio, Dokument … und was später dazukommt.">
					<Card
						width={358}
						style={{ minHeight: 330 }}
						head={<Head title="Sonnenblume_47" right={widgetsStack(true)} />}
						row={<Topic />}
					>
						<Menu
							title="Werkzeuge"
							rows={[
								{ icon: VideoGlyph, label: 'Videocall', sub: 'läuft seit 12:04', tone: 'live', active: true },
								{ icon: CallGlyph, label: 'Audiocall starten' },
								{ icon: DocGlyph, label: 'Dokument', sub: 'Hilfeplan · zuletzt gestern' }
							]}
							style={{ right: 10, top: 62, width: 290 }}
						/>
					</Card>
				</Variant>
				<Variant
					label="Dokument-Widget öffnet rechts wie ein Nebenchat"
					note="Gleiche Mechanik wie Thread und Supervision; der Wimpel „Dokument“ zeigt, was rechts offen ist."
				>
					<div className="xh-split" style={{ width: 720 }}>
						<div className="xh-split__main">
							<Head title="Sonnenblume_47" right={widgetsIcons} />
							<div className="xh__row">
								<Topic />
								<P icon={DocGlyph} text="Hilfeplan" tone="rose" pressed close />
							</div>
						</div>
						<div className="xh-split__side">
							<div className="xh-doc">
								<h4>Hilfeplan</h4>
								Ziele für die nächsten 4 Wochen
								<i />
								<i style={{ width: '70%' }} />
								<i style={{ width: '85%' }} />
								<i style={{ width: '50%' }} />
							</div>
						</div>
					</div>
				</Variant>
			</div>
		</div>
	</Page>
);

// --- 7 · Close on the pennant, slide into the side panel --------------------

interface MotionProps {
	/** 0 = in the row, 1 = arrived in the side panel header. */
	progress: number;
	/** Live demo: a click animates instead of the fixed progress. */
	interactive?: boolean;
}

const Motion = ({ progress, interactive }: MotionProps) => {
	const splitRef = useRef<HTMLDivElement | null>(null);
	const fromRef = useRef<HTMLSpanElement | null>(null);
	const toRef = useRef<HTMLSpanElement | null>(null);
	const [geo, setGeo] = useState<{ from: DOMRect; to: DOMRect; box: DOMRect } | null>(null);
	const [live, setLive] = useState(progress);
	const t = interactive ? live : progress;

	useLayoutEffect(() => {
		const box = splitRef.current?.getBoundingClientRect();
		const from = fromRef.current?.getBoundingClientRect();
		const to = toRef.current?.getBoundingClientRect();
		if (box && from && to) setGeo({ box, from, to });
	}, []);

	const pos = geo && {
		left: geo.from.left - geo.box.left + (geo.to.left - geo.from.left) * t,
		top: geo.from.top - geo.box.top + (geo.to.top - geo.from.top) * t
	};
	const open = t >= 1;

	return (
		<div className="xh-split" ref={splitRef} style={{ width: 1180 }}>
			<div className="xh-split__main">
				<Head title="Sonnenblume_47" />
				<div className="xh__row">
					<Topic />
					<P icon={TeamGlyph} text="Team-Chat" />
					<P icon={ThreadGlyph} text="Jobcenter" count={2} />
					<span ref={fromRef} onClick={() => interactive && setLive(open ? 0 : 1)}>
						<P
							icon={SupervisionGlyph}
							text="Supervision"
							count={2}
							tone="rose"
							className={t > 0 ? 'xh-ghost' : undefined}
						/>
					</span>
					<P icon={ThreadGlyph} text="Wohngeld" count={1} />
				</div>
				<div className="xh__chat" aria-hidden>
					<i />
					<i />
					<i />
				</div>
			</div>
			<div className="xh-split__side" style={{ opacity: 0.25 + 0.75 * t }}>
				<div className="xh__head" style={{ minHeight: 64 }} />
				<div className="xh__row">
					<span ref={toRef} style={{ visibility: 'hidden' }}>
						<P icon={SupervisionGlyph} text="Supervision" count={2} tone="rose" pressed close />
					</span>
				</div>
				<div className="xh-doc" style={{ marginTop: 40 }}>
					<i />
					<i style={{ width: '60%' }} />
				</div>
			</div>
			{pos && (
				<span
					className="xh-flyer"
					style={{ left: pos.left, top: pos.top, transform: `scale(${1 + 0.06 * Math.sin(Math.PI * t)})` }}
					onClick={() => interactive && setLive(open ? 0 : 1)}
				>
					<P icon={SupervisionGlyph} text="Supervision" count={2} tone="rose" pressed={t > 0} close={t > 0.5} />
				</span>
			)}
		</div>
	);
};

const MotionFrames = () => (
	<Page>
		<div style={{ display: 'grid', gap: 18 }}>
			{[0, 0.33, 0.66, 1].map((p) => (
				<Variant
					key={p}
					label={
						p === 0
							? 'Bild 1 · Druck auf „Supervision“'
							: p === 1
								? 'Bild 4 · angekommen: Wimpel ist der Kopf des Panels, mit × darauf'
								: `Bild ${Math.round(p * 3) + 1} · der Wimpel gleitet auf der Linie nach rechts, über den anderen`
					}
				>
					<Motion progress={p} />
				</Variant>
			))}
			<p className="xh__note">
				Schließen: Druck auf das × am Wimpel, er gleitet denselben Weg zurück an seinen Platz. Ein anderer Wimpel
				tauscht: der neue fährt rechts hinein, der alte gleichzeitig zurück in die Reihe.
			</p>
		</div>
	</Page>
);

// --- Stories ----------------------------------------------------------------

const meta: Meta = {
	title: 'Explorations/Header',
	parameters: { layout: 'fullscreen' }
};
export default meta;

type Story = StoryObj;

const phone = { viewport: { value: 'phone390', isRotated: false } };
const desktop = { viewport: { value: 'desktop1280', isRotated: false } };

/** 1 · Text cascade with fallbacks, tooltip, one-click rename. */
export const E1LabelCascade: Story = { render: () => <LabelCascade />, globals: desktop };
/** 2 · Overflow and peek menus in the pennant look. */
export const E2PeekMenus: Story = { render: () => <PeekMenus />, globals: desktop };
/** 3 · Importance, urgency, nested badges. */
export const E3Importance: Story = { render: () => <Importance />, globals: desktop };
/** 4 · Corner stack instead of the phone FAB. */
export const E4CornerStack: Story = { render: () => <CornerStack />, globals: phone };
/** 5 · Title area: own title, rename, group. */
export const E5TitleArea: Story = { render: () => <TitleArea />, globals: desktop };
/** 6 · Widget area that collapses like avatars. */
export const E6Widgets: Story = { render: () => <Widgets />, globals: desktop };
/** 7 · The pennant slides into the side panel; close "x" on the pennant. */
export const E7MotionFrames: Story = { render: () => <MotionFrames />, globals: desktop };
/** 7 · Live: click "Supervision" (and its ×) to see the slide. */
export const E7MotionLive: Story = {
	render: () => (
		<Page>
			<Motion progress={0} interactive />
		</Page>
	),
	globals: desktop
};
