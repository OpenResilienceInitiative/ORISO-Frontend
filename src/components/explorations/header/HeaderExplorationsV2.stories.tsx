/**
 * Exploration round 2 (Frank, 2026-12-07), not product code.
 *
 * Decisions so far: a sole pennant opens at once; a collected pennant shows
 * an overview to pick from. The appointment stays visible longest. Tools
 * (video, audio, document) stay at the top of the header; side rooms
 * (threads, supervision) hang as pennants. Importance: grow + slow pulse.
 * The right-hand area is the "Seitenraum" (side room).
 */
import * as React from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import clsx from 'clsx';
import '../../sessionsList/timeline/appointmentPennant.styles.scss';
import './headerExplorations.styles.scss';
import './headerExplorationsV2.styles.scss';
import { ReactComponent as ThreadGlyph } from '../../../resources/img/icons/fab-menu-thread.svg';
import { ReactComponent as SupervisionGlyph } from '../../../resources/img/icons/supervision_circ_400_24px.svg';
import { ReactComponent as CalendarGlyph } from '../../../resources/img/icons/calendar.svg';
import { ReactComponent as VideoGlyph } from '../../../resources/img/icons/video-call.svg';
import { ReactComponent as CallGlyph } from '../../../resources/img/icons/call.svg';
import { ReactComponent as DocGlyph } from '../../../resources/img/icons/file-doc.svg';
import { ReactComponent as BackGlyph } from '../../../resources/img/icons/arrow-left.svg';

type Glyph = React.FC<React.SVGProps<SVGSVGElement>>;
type Tone = 'rose' | 'grey';

// --- Motion helper ----------------------------------------------------------

const reduced = () =>
	typeof window !== 'undefined' &&
	window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Tweens a number towards `target` (ease-out cubic). */
const useTween = (target: number, ms = 440) => {
	const [value, setValue] = useState(target);
	const current = useRef(target);
	useEffect(() => {
		const from = current.current;
		if (from === target) return;
		if (reduced()) {
			current.current = target;
			setValue(target);
			return;
		}
		const start = performance.now();
		let raf = 0;
		const step = (now: number) => {
			const k = Math.min(1, (now - start) / ms);
			const eased = 1 - Math.pow(1 - k, 3);
			current.current = from + (target - from) * eased;
			setValue(current.current);
			if (k < 1) raf = requestAnimationFrame(step);
		};
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	}, [target, ms]);
	return value;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

// --- Small pieces -----------------------------------------------------------

const Bub = ({
	icon: Icon,
	tone,
	style,
	className
}: {
	icon: Glyph;
	tone: Tone;
	style?: React.CSSProperties;
	className?: string;
}) => (
	<span className={clsx('xh-bub', `xh-tone--${tone}`, className)} style={style}>
		<Icon />
	</span>
);

const Topic = ({ label = 'Sozialberatung' }: { label?: string }) => (
	<span className="xh__topic">{label}</span>
);

interface PennantProps {
	icon: Glyph;
	text?: string;
	count?: number;
	tone?: Tone;
	pressed?: boolean;
	big?: boolean;
	pulse?: boolean;
	close?: boolean;
	ghost?: boolean;
	onClick?: () => void;
	onClose?: () => void;
}

const Pennant = ({
	icon: Icon,
	text,
	count,
	tone = 'grey',
	pressed,
	big,
	pulse,
	close,
	ghost,
	onClick,
	onClose
}: PennantProps) => (
	<span
		className={clsx(
			'appointmentPennant xh-p',
			tone === 'rose' && 'xh-p--rose',
			pressed && 'xh-p--pressed',
			!text && count === undefined && 'xh-p--iconOnly',
			big && 'xh-p--big',
			pulse && 'xh-p--pulse',
			close && 'xs-p',
			ghost && 'xh-ghost'
		)}
		role="button"
		tabIndex={0}
		onClick={onClick}
	>
		<span className="appointmentPennant__bubble">
			<Icon />
		</span>
		{text && <span className="xh-p__text">{text}</span>}
		{count !== undefined && <span className="xh-p__count">{count}</span>}
		{close && (
			<span
				className="xs-close"
				aria-label="Seitenraum schließen"
				onClick={(event) => {
					event.stopPropagation();
					onClose?.();
				}}
			>
				×
			</span>
		)}
	</span>
);

const Caption = ({ label, note }: { label: string; note?: string }) => (
	<>
		<p className="xh__caption">{label}</p>
		{note && <p className="xh__note" style={{ margin: '-2px 0 8px' }}>{note}</p>}
	</>
);

// --- Collected pennant with the unfolding menu ------------------------------

interface GroupItem {
	icon: Glyph;
	tone: Tone;
	label: string;
	sub?: string;
	unread?: boolean;
}

interface GroupProps {
	items: GroupItem[];
	title: string;
	sortNote?: string;
	/** 0 = closed, 1 = open. With `interactive` the trigger animates it. */
	progress?: number;
	interactive?: boolean;
	flat?: boolean;
	dot?: boolean;
	hoverRow?: number;
	menuWidth?: number;
	align?: 'right' | 'left';
}

type Box = { x: number; y: number; w: number; h: number };

const boxOf = (el: Element | null | undefined, root: DOMRect): Box | null => {
	if (!el) return null;
	const r = el.getBoundingClientRect();
	return { x: r.left - root.left, y: r.top - root.top, w: r.width, h: r.height };
};

/**
 * The collected pennant. Opening, its right edge unfolds into the menu
 * (top right to bottom left) and each bubble flies to its own row, in its
 * own colour, so the eye sees which bubble is which entry.
 */
const Group = ({
	items,
	title,
	sortNote,
	progress = 0,
	interactive,
	flat,
	dot,
	hoverRow,
	menuWidth = 300,
	align = 'right'
}: GroupProps) => {
	const rootRef = useRef<HTMLSpanElement | null>(null);
	const slotRefs = useRef<(HTMLSpanElement | null)[]>([]);
	const rowRefs = useRef<(HTMLSpanElement | null)[]>([]);
	const [geo, setGeo] = useState<{ from: (Box | null)[]; to: (Box | null)[] } | null>(null);
	const [open, setOpen] = useState(progress >= 1);
	const tweened = useTween(open ? 1 : 0);
	const p = interactive ? tweened : progress;
	const stacked = items.slice(0, 3);

	useLayoutEffect(() => {
		const measure = () => {
			const root = rootRef.current?.getBoundingClientRect();
			if (!root) return;
			setGeo({
				from: items.map((_, i) => (i < 3 ? boxOf(slotRefs.current[i], root) : null)),
				to: items.map((_, i) => boxOf(rowRefs.current[i], root))
			});
		};
		measure();
		// Hidden at first (compact header): measure again once it shows.
		const observer = new ResizeObserver(measure);
		if (rootRef.current) observer.observe(rootRef.current);
		return () => observer.disconnect();
	}, [items]);

	// The menu unfolds slightly ahead; the bubbles follow with a stagger.
	const reveal = clamp01(p * 1.25);
	const clip =
		align === 'right'
			? `inset(0 0 ${(1 - reveal) * 100}% ${(1 - reveal) * 100}% round 18px)`
			: `inset(0 ${(1 - reveal) * 100}% ${(1 - reveal) * 100}% 0 round 18px)`;

	return (
		<span className="xg" ref={rootRef}>
			<button
				type="button"
				className={clsx('xg__trigger', flat && 'xg__trigger--flat', p > 0 && 'xg__trigger--open')}
				aria-haspopup="menu"
				aria-expanded={p >= 1}
				onClick={() => interactive && setOpen((o) => !o)}
			>
				{stacked.map((_, i) => (
					<span key={i} className="xg__slot" ref={(el) => void (slotRefs.current[i] = el)} />
				))}
				<span className="xg__count" style={{ opacity: 1 - reveal }}>
					{items.length}
				</span>
				{dot && p === 0 && <span className="xg__dot" />}
				{reveal > 0.5 && (
					<span className="xg__x" style={{ opacity: (reveal - 0.5) * 2 }} aria-hidden>
						×
					</span>
				)}
			</button>
			<span
				className="xg__menu"
				role="menu"
				style={{
					width: menuWidth,
					clipPath: clip,
					pointerEvents: p >= 1 ? 'auto' : 'none',
					visibility: p <= 0 ? 'hidden' : 'visible',
					...(align === 'left'
						? { left: 0, right: 'auto', borderRadius: '0 18px 18px 18px', transformOrigin: 'top left' }
						: {})
				}}
			>
				<span className="xg__head">
					{title}
					{sortNote && <small>{sortNote}</small>}
				</span>
				{items.map((item, i) => (
					<button
						key={i}
						type="button"
						role="menuitem"
						className={clsx('xg__row', hoverRow === i && 'is-hover')}
						onClick={() => interactive && setOpen(false)}
					>
						<span className="xg__iconSlot" ref={(el) => void (rowRefs.current[i] = el)} />
						<span className="xg__label">
							<b>{item.label}</b>
							{item.sub && <small>{item.sub}</small>}
						</span>
						{item.unread && <span className="xg__unread" />}
						<span className="xg__chev" aria-hidden>
							›
						</span>
					</button>
				))}
			</span>
			{geo &&
				items.map((item, i) => {
					const to = geo.to[i];
					const from = geo.from[i];
					if (!to) return null;
					// Each bubble starts a little later than the one before.
					const t = clamp01((p - i * 0.06) / (1 - Math.min(items.length - 1, 4) * 0.06));
					if (!from) {
						// Not in the stack (4th and later): fades in at its row.
						return (
							<Bub
								key={i}
								icon={item.icon}
								tone={item.tone}
								className="xg__fly"
								style={{
									left: to.x,
									top: to.y,
									width: to.w,
									height: to.h,
									opacity: clamp01((p - 0.8) / 0.2),
									boxShadow: 'none'
								}}
							/>
						);
					}
					const size = lerp(from.w, to.w, t);
					return (
						<Bub
							key={i}
							icon={item.icon}
							tone={item.tone}
							className="xg__fly"
							style={{
								left: lerp(from.x, to.x, t),
								top: lerp(from.y, to.y, t),
								width: size,
								height: size,
								zIndex: 10 + (3 - i)
							}}
						/>
					);
				})}
		</span>
	);
};

const SIDE_ROOMS: GroupItem[] = [
	{ icon: SupervisionGlyph, tone: 'rose', label: 'Supervision', sub: 'Rückfrage zur Gefährdung · vor 2 Std.', unread: true },
	{ icon: ThreadGlyph, tone: 'grey', label: 'Wie lange dauert der Antrag …', sub: 'Mona S.: „Ich frage nach“ · vor 3 Std.', unread: true },
	{ icon: ThreadGlyph, tone: 'grey', label: 'Kurze Frage zum Wohngeld', sub: '1 Antwort · gestern' },
	{ icon: ThreadGlyph, tone: 'grey', label: 'Der Brief vom Vermieter', sub: '3 Antworten · Mo' }
];

const ChatHint = () => (
	<div className="xh__chat" aria-hidden>
		<i />
		<i />
		<i />
	</div>
);

const PhoneHead = ({
	users = 1,
	title = 'Sonnenblume_47',
	sub = 'Ratsuchende:r',
	tools,
	titleNode
}: {
	users?: 1 | 2 | 3;
	title?: string;
	sub?: string;
	tools?: React.ReactNode;
	titleNode?: React.ReactNode;
}) => {
	const colours = ['#0d5f63', '#8f1d1d', '#4b5563'];
	const initials = ['S', 'M', 'K'];
	return (
		<div className="xp__head">
			<span className="xp__back" aria-label="Zurück">
				<BackGlyph />
			</span>
			<span className="xp__avatars">
				{Array.from({ length: users }, (_, i) => (
					<span key={i} className="xp__av" style={{ background: colours[i] }}>
						{initials[i]}
					</span>
				))}
			</span>
			<span className="xp__title">
				{titleNode ?? <b>{title}</b>}
				{sub && <small>{sub}</small>}
			</span>
			{tools}
			<button type="button" className="xh__kebab" aria-label="Mehr">
				⋮
			</button>
		</div>
	);
};

const PhoneCard = ({
	width = 390,
	height = 300,
	head,
	row,
	children
}: {
	width?: number;
	height?: number;
	head: React.ReactNode;
	row: React.ReactNode;
	children?: React.ReactNode;
}) => (
	<div className="xp" style={{ width, height, overflow: 'visible' }}>
		{head}
		<div className="xp__row">{row}</div>
		{children}
		<ChatHint />
	</div>
);

const Page = ({ children }: { children: React.ReactNode }) => <div className="xh">{children}</div>;

const Grid = ({ children, min = 400 }: { children: React.ReactNode; min?: number }) => (
	<div className="xh__grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))` }}>
		{children}
	</div>
);

// --- R1 · The collected pennant unfolds -------------------------------------

const groupRow = (progress: number, interactive?: boolean, hoverRow?: number) => (
	<>
		<Topic />
		<Pennant icon={CalendarGlyph} text="12.12." tone="rose" />
		<span className="xh__spacer" />
		<Group
			items={SIDE_ROOMS}
			title="4 Seitenräume"
			sortNote="Neues zuerst, dann zuletzt aktiv"
			progress={progress}
			interactive={interactive}
			dot
			hoverRow={hoverRow}
		/>
	</>
);

const GroupFrames = () => (
	<Page>
		<Grid min={410}>
			{[
				[0, 'Bild 1 · zu: Blasen in ihren Farben, roter Punkt = Neues'],
				[0.35, 'Bild 2 · die rechte Kante klappt auf, die Blasen lösen sich'],
				[0.7, 'Bild 3 · jede Blase fliegt zu ihrer Zeile'],
				[1, 'Bild 4 · offen; Zeile 2 mit Hover (Desktop) bzw. Druck (Touch)']
			].map(([p, label]) => (
				<div key={String(p)}>
					<Caption label={String(label)} />
					<PhoneCard height={470} head={<PhoneHead />} row={groupRow(Number(p), false, p === 1 ? 1 : undefined)} />
				</div>
			))}
		</Grid>
		<p className="xh__note" style={{ marginTop: 16 }}>
			Sortierung: Ungelesenes zuerst (das Neueste oben), danach nach letzter Aktivität. Der Termin steht nicht im
			Menü, er hängt als eigener Wimpel daneben und bleibt am längsten sichtbar. Ein Thread ist immer grau, die
			Supervision immer rosa – in der Reihe, im Stapel und im Menü.
		</p>
	</Page>
);

const GroupLive = () => (
	<Page>
		<Caption label="Live · auf den Stapel drücken, Zeile wählen oder nochmal drücken" />
		<PhoneCard height={470} head={<PhoneHead />} row={groupRow(0, true)} />
	</Page>
);

// --- R2 · Inline rename -----------------------------------------------------

const Rename = () => (
	<Page>
		<Grid min={420}>
			<div>
				<Caption label="Desktop · ruhend" note="Stift erst beim Hovern." />
				<div className="xh__card">
					<div className="xh__head">
						<span className="xh__avatar">S</span>
						<span className="xh__title">
							<b>Wohnungssuche nach Trennung ✎</b>
							<small>Sonnenblume_47 · Ratsuchende:r</small>
						</span>
						<button type="button" className="xh__kebab">⋮</button>
					</div>
					<div className="xh__row">
						<Topic />
					</div>
					<ChatHint />
				</div>
			</div>
			<div>
				<Caption label="Desktop · beim Umbenennen" note="Eine Zeile, blinkender Cursor, Primärfarbe, nur eine Linie darunter. Enter speichert, Esc verwirft." />
				<div className="xh__card">
					<div className="xh__head">
						<span className="xh__avatar">S</span>
						<span className="xh__title">
							<span className="xr">
								Wohnungssuche nach Trennung
								<span className="xr__caret" />
							</span>
							<small>Sonnenblume_47 · Ratsuchende:r</small>
						</span>
						<button type="button" className="xh__kebab">⋮</button>
					</div>
					<div className="xh__row">
						<Topic />
					</div>
					<ChatHint />
				</div>
			</div>
			<div>
				<Caption label="Phone · ruhend" />
				<PhoneCard
					width={358}
					height={230}
					head={<PhoneHead title="Wohnungssuche nach Trennung" sub="Sonnenblume_47" tools={<Group flat items={TOOLS} title="Werkzeuge" />} />}
					row={<Topic />}
				/>
			</div>
			<div>
				<Caption label="Phone · beim Umbenennen" note="Die Werkzeuge treten zur Seite, der Titel bekommt die ganze Zeile." />
				<PhoneCard
					width={358}
					height={230}
					head={
						<PhoneHead
							sub="Sonnenblume_47"
							titleNode={
								<span className="xr">
									Wohnungssuche nach
									<span className="xr__caret" />
								</span>
							}
						/>
					}
					row={<Topic />}
				/>
			</div>
		</Grid>
	</Page>
);

// --- R3 · Side room: open, close with the big ×, ⋮ instead of × -----------

const SideRoom = ({ progress, interactive }: { progress: number; interactive?: boolean }) => {
	const boxRef = useRef<HTMLDivElement | null>(null);
	const fromRef = useRef<HTMLSpanElement | null>(null);
	const toRef = useRef<HTMLSpanElement | null>(null);
	const [geo, setGeo] = useState<{ from: Box; to: Box } | null>(null);
	const [open, setOpen] = useState(progress >= 1);
	const tweened = useTween(open ? 1 : 0, 520);
	const t = interactive ? tweened : progress;

	useLayoutEffect(() => {
		const root = boxRef.current?.getBoundingClientRect();
		if (!root) return;
		const from = boxOf(fromRef.current, root);
		const to = boxOf(toRef.current, root);
		if (from && to) setGeo({ from, to });
	}, []);

	return (
		<div className="xh-split" ref={boxRef} style={{ width: 1180, minHeight: 280 }}>
			<div className="xh-split__main">
				<div className="xh__head">
					<span className="xh__avatar">S</span>
					<span className="xh__title">
						<b>Wohnungssuche nach Trennung</b>
						<small>Sonnenblume_47 · Ratsuchende:r</small>
					</span>
					<button type="button" className="xh__kebab">⋮</button>
				</div>
				<div className="xh__row">
					<Topic />
					<Pennant icon={CalendarGlyph} text="Do 12.12. · 10:00" tone="rose" />
					<Pennant icon={ThreadGlyph} text="Jobcenter" count={2} />
					<span ref={fromRef}>
						<Pennant icon={SupervisionGlyph} text="Supervision" count={2} tone="rose" ghost={t > 0} onClick={() => interactive && setOpen(true)} />
					</span>
					<Pennant icon={ThreadGlyph} text="Wohngeld" count={1} />
				</div>
				<ChatHint />
			</div>
			<div className="xh-split__side" style={{ opacity: 0.2 + 0.8 * t }}>
				<div className="xs-sidehead">
					<span className="xh__note" style={{ marginRight: 'auto', paddingLeft: 6 }}>
						Seitenraum
					</span>
					<button type="button" className="xh__kebab" aria-label="Mehr zur Supervision">
						⋮
					</button>
				</div>
				<div className="xh__row">
					<span ref={toRef} style={{ visibility: 'hidden' }}>
						<Pennant icon={SupervisionGlyph} text="Supervision" count={2} tone="rose" pressed close />
					</span>
				</div>
				<div className="xh-doc" style={{ marginTop: 34 }}>
					<i />
					<i style={{ width: '60%' }} />
				</div>
			</div>
			{geo && t > 0 && (
				<span
					className="xs-flyer"
					style={{
						position: 'absolute',
						left: lerp(geo.from.x, geo.to.x, t),
						top: lerp(geo.from.y, geo.to.y, t),
						transform: `scale(${1 + 0.06 * Math.sin(Math.PI * t)})`
					}}
				>
					<Pennant
						icon={SupervisionGlyph}
						text="Supervision"
						count={2}
						tone="rose"
						pressed
						close={t > 0.4}
						onClose={() => interactive && setOpen(false)}
					/>
				</span>
			)}
		</div>
	);
};

const SideRoomFrames = () => (
	<Page>
		<div style={{ display: 'grid', gap: 18 }}>
			<Caption
				label="Öffnen: Druck auf „Supervision“ – er fährt auf der Linie rüber"
				note="Das × ist so groß wie die Blase vorne und hängt genauso. Oben rechts im Seitenraum steht kein × mehr, sondern das ⋮-Menü der Supervision: dieselben Funktionen wie im Hauptchat."
			/>
			<SideRoom progress={0.5} />
			<SideRoom progress={1} />
			<Caption label="Schließen: Druck auf das große × – derselbe Weg zurück" />
			<SideRoom progress={0.5} />
			<SideRoom progress={0} />
		</div>
	</Page>
);

// --- R4 · Tools in the theme colours, with compact info ---------------------

const TOOLS: GroupItem[] = [
	{ icon: VideoGlyph, tone: 'rose', label: 'Videocall', sub: 'läuft seit 12:04 · 3 Personen' },
	{ icon: CallGlyph, tone: 'grey', label: 'Audiocall starten' },
	{ icon: DocGlyph, tone: 'grey', label: 'Hilfeplan', sub: 'zuletzt Mona S., gestern' }
];

const ToolsWide = () => (
	<span className="xh-widgets">
		<span className="xt xt--on">
			<Bub icon={VideoGlyph} tone="rose" />
			Video <small>12:04 · 3</small>
			<span className="xt__live" />
		</span>
		<span className="xt">
			<Bub icon={CallGlyph} tone="grey" />
			Audio
		</span>
		<span className="xt">
			<Bub icon={DocGlyph} tone="grey" />
			Hilfeplan <small>Mona S., gestern</small>
		</span>
	</span>
);

const ToolsIcons = () => (
	<span className="xh-widgets">
		<span className="xt xt--icon xt--on">
			<Bub icon={VideoGlyph} tone="rose" />
			<span className="xt__live" />
		</span>
		<span className="xt xt--icon">
			<Bub icon={CallGlyph} tone="grey" />
		</span>
		<span className="xt xt--icon">
			<Bub icon={DocGlyph} tone="grey" />
		</span>
	</span>
);

const Tools = ({ progress = 0 }: { progress?: number }) => (
	<Page>
		<div style={{ display: 'grid', gap: 24 }}>
			<div>
				<Caption label="Desktop · mit kompakter Info" note="Kein Grün: läuft = rosa gefüllt mit atmendem Punkt in Primärrot. Video zeigt Dauer und Personen, das Dokument, wer zuletzt dran war." />
				<div className="xh__card" style={{ width: 1180 }}>
					<div className="xh__head">
						<span className="xh__avatar">S</span>
						<span className="xh__title">
							<b>Wohnungssuche nach Trennung</b>
							<small>Sonnenblume_47 · Ratsuchende:r</small>
						</span>
						<ToolsWide />
						<button type="button" className="xh__kebab">⋮</button>
					</div>
					<div className="xh__row">
						<Topic />
					</div>
					<ChatHint />
				</div>
			</div>
			<div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
				<div>
					<Caption label="Tablet · nur Symbole" />
					<div className="xh__card" style={{ width: 760 }}>
						<div className="xh__head">
							<span className="xh__avatar">S</span>
							<span className="xh__title">
								<b>Wohnungssuche nach Trennung</b>
								<small>Sonnenblume_47 · Ratsuchende:r</small>
							</span>
							<ToolsIcons />
							<button type="button" className="xh__kebab">⋮</button>
						</div>
						<div className="xh__row">
							<Topic />
						</div>
						<ChatHint />
					</div>
				</div>
				<div>
					<Caption label={progress >= 1 ? 'Phone · Menü offen (Animation wie beim Wimpel)' : 'Phone · zusammengeschoben'} />
					<PhoneCard
						width={390}
						height={330}
						head={<PhoneHead sub="Sonnenblume_47" title="Wohnungssuche nach Trennung" tools={<Group flat items={TOOLS} title="Werkzeuge" progress={progress} menuWidth={290} />} />}
						row={<Topic />}
					/>
				</div>
			</div>
		</div>
	</Page>
);

const ToolsLive = () => (
	<Page>
		<Caption label="Live · auf die Werkzeug-Blasen drücken" />
		<PhoneCard
			width={390}
			height={330}
			head={<PhoneHead sub="Sonnenblume_47" title="Wohnungssuche nach Trennung" tools={<Group flat interactive items={TOOLS} title="Werkzeuge" menuWidth={290} />} />}
			row={<Topic />}
		/>
	</Page>
);

// --- R5 · Header and composer shrink while scrolling ------------------------

const MESSAGES = [
	['Guten Tag, ich habe eine Frage zum Wohngeld.', false],
	['Gerne, erzählen Sie mehr.', true],
	['Ich bin im Oktober umgezogen und weiß nicht, ob ich neu beantragen muss.', false],
	['Ja, bei einem Umzug müssen Sie neu beantragen. Haben Sie den Mietvertrag?', true],
	['Den habe ich, aber nur als Foto.', false],
	['Das reicht für den Anfang. Schicken Sie ihn gern hier rein.', true],
	['Mache ich heute Abend.', false],
	['Prima. Wir sprechen am Donnerstag beim Termin darüber.', true],
	['Danke! Muss ich noch etwas mitbringen?', false],
	['Die letzten drei Kontoauszüge, falls vorhanden.', true],
	['Okay, die suche ich raus.', false],
	['Bis Donnerstag!', true]
] as const;

const ScrollPhone = ({ compact: fixed, interactive }: { compact?: boolean; interactive?: boolean }) => {
	const [compact, setCompact] = useState(Boolean(fixed));
	const last = useRef(0);
	const travel = useRef(0);
	const lockedUntil = useRef(0);
	// Collapse after 32px down, expand after 32px up. While the layout
	// changes (header and composer animate) scroll events are ignored, so
	// the resize itself never flips the state back.
	const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
		if (!interactive) return;
		const y = event.currentTarget.scrollTop;
		const delta = y - last.current;
		last.current = y;
		if (performance.now() < lockedUntil.current) return;
		travel.current = Math.sign(delta) === Math.sign(travel.current) ? travel.current + delta : delta;
		const next = travel.current > 32 ? true : travel.current < -32 || y < 8 ? false : compact;
		if (next !== compact) {
			setCompact(next);
			travel.current = 0;
			lockedUntil.current = performance.now() + 350;
		}
	};
	const shown = interactive ? compact : Boolean(fixed);
	return (
		<div className={clsx('xp', shown && 'xp--compact')} style={{ width: 390, height: 720 }}>
			<PhoneHead
				sub="Sonnenblume_47"
				title="Wohnungssuche nach Trennung"
				tools={
					<>
						<span className="xp__compactStack">
							<Group items={SIDE_ROOMS} title="4 Seitenräume" flat dot />
						</span>
						{!shown && <Group flat items={TOOLS} title="Werkzeuge" />}
					</>
				}
			/>
			<div className="xp__row">
				<Topic />
				<Pennant icon={CalendarGlyph} text="12.12." tone="rose" />
				<span className="xh__spacer" />
				<Group items={SIDE_ROOMS} title="4 Seitenräume" dot />
			</div>
			<div className="xp__chat" onScroll={onScroll}>
				{MESSAGES.map(([text, me], i) => (
					<div key={i} className={clsx('xp__msg', me && 'xp__msg--me')}>
						{text}
					</div>
				))}
			</div>
			<div className="xp__composer">
				<div className="xp__tools">
					<span>←</span>
					<span>↓</span>
					<span>T</span>
					<span>◉</span>
					<span>+</span>
				</div>
				<div className="xp__input">
					<span>Nachricht schreiben …</span>
					<i>➤</i>
				</div>
			</div>
		</div>
	);
};

const ScrollFrames = () => (
	<Page>
		<div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-start' }}>
			<div>
				<Caption label="Normal · zwei Zeilen Kopf, Wimpel-Reihe, Werkzeugleiste" />
				<ScrollPhone />
			</div>
			<div>
				<Caption label="Beim Lesen (Scrollen) · alles schrumpft auf eine Zeile" note="Kopf: nur Titel, Seitenräume als Stapel rechts. Eingabe: eine Zeile mit Senden. Hochscrollen oder unten ankommen bringt alles zurück." />
				<ScrollPhone compact />
			</div>
		</div>
	</Page>
);

// --- R6 · The real phone header: priorities when space runs out -------------

const Priorities = () => (
	<Page>
		<div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
			<div>
				<Caption label="430 · 1 Person" note="Termin, zwei Threads einzeln, Rest gesammelt. Werkzeuge oben." />
				<PhoneCard
					width={430}
					height={250}
					head={<PhoneHead tools={<Group flat items={TOOLS} title="Werkzeuge" />} />}
					row={
						<>
							<Topic />
							<Pennant icon={CalendarGlyph} text="12.12." tone="rose" />
							<Pennant icon={ThreadGlyph} count={2} />
							<span className="xh__spacer" />
							<Group items={SIDE_ROOMS.slice(0, 3)} title="3 Seitenräume" dot />
						</>
					}
				/>
			</div>
			<div>
				<Caption label="390 · 2 Personen" note="Termin bleibt sichtbar, alle Seitenräume gesammelt." />
				<PhoneCard
					width={390}
					height={250}
					head={<PhoneHead users={2} title="Familie Yilmaz" sub="2 Ratsuchende" tools={<Group flat items={TOOLS} title="Werkzeuge" />} />}
					row={
						<>
							<Topic />
							<Pennant icon={CalendarGlyph} text="12.12." tone="rose" />
							<span className="xh__spacer" />
							<Group items={SIDE_ROOMS} title="4 Seitenräume" dot />
						</>
					}
				/>
			</div>
			<div>
				<Caption label="360 · 3 Personen" note="Zu eng: auch der Termin geht in den Stapel, er steht dann oben im Menü." />
				<PhoneCard
					width={360}
					height={250}
					head={<PhoneHead users={3} title="Gruppe Schulden" sub="3 Personen" tools={<Group flat items={TOOLS} title="Werkzeuge" />} />}
					row={
						<>
							<Topic />
							<span className="xh__spacer" />
							<Group
								items={[{ icon: CalendarGlyph, tone: 'rose', label: 'Termin Do 12.12. · 10:00' }, ...SIDE_ROOMS]}
								title="5 Einträge"
								dot
							/>
						</>
					}
				/>
			</div>
			<div>
				<Caption label="Wichtig: Termin heute · größer + leuchtet langsam (3A + 3C)" />
				<PhoneCard
					width={390}
					height={250}
					head={<PhoneHead tools={<Group flat items={TOOLS} title="Werkzeuge" />} />}
					row={
						<>
							<Topic />
							<Pennant icon={CalendarGlyph} text="heute 10:00" tone="rose" big pulse />
							<span className="xh__spacer" />
							<Group items={SIDE_ROOMS} title="4 Seitenräume" dot />
						</>
					}
				/>
			</div>
		</div>
	</Page>
);

// --- Stories ----------------------------------------------------------------

const meta: Meta = {
	title: 'Explorations/Header v2',
	parameters: { layout: 'fullscreen' }
};
export default meta;

type Story = StoryObj;
const desktop = { viewport: { value: 'desktop1280', isRotated: false } };

export const R1GroupFrames: Story = { render: () => <GroupFrames />, globals: desktop };
export const R1GroupLive: Story = { render: () => <GroupLive />, globals: desktop };
export const R2Rename: Story = { render: () => <Rename />, globals: desktop };
export const R3SideRoomFrames: Story = { render: () => <SideRoomFrames />, globals: desktop };
export const R3SideRoomLive: Story = {
	render: () => (
		<Page>
			<Caption label="Live · „Supervision“ drücken, dann das große ×" />
			<SideRoom progress={0} interactive />
		</Page>
	),
	globals: desktop
};
export const R4Tools: Story = { render: () => <Tools />, globals: desktop };
export const R4ToolsOpen: Story = { render: () => <Tools progress={1} />, globals: desktop };
export const R4ToolsLive: Story = { render: () => <ToolsLive />, globals: desktop };
export const R5ScrollFrames: Story = { render: () => <ScrollFrames />, globals: desktop };
export const R5ScrollLive: Story = {
	render: () => (
		<Page>
			<Caption label="Live · im Chat scrollen" />
			<ScrollPhone interactive />
		</Page>
	),
	globals: desktop
};
export const R6Priorities: Story = { render: () => <Priorities />, globals: desktop };
