import * as React from 'react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { CarimatMessageBubble } from '../carimat/CarimatMessageFrame';
import { ErstantwortActionKind } from './erstantwortPayload';
import { bausteinById } from './erstantwortCatalogue';
import { ResolvedBaustein } from './erstantwortResolve';
import {
	ERSTANTWORT_STAGGER_MS,
	ErstantwortMessageList,
	useStaggeredReveal
} from './ErstantwortMessageList';
import '../pseudonym/PseudonymCard.styles.scss';
import './ErstantwortSequence.styles.scss';

/**
 * ADR-018: renders the Erstantwort as a **staged** sequence of Carimat bubbles.
 * In the compact (agency) layout that is one complete message — greeting,
 * questions with the emergency numbers as last, red, collapsed row, goodbye —
 * followed by the optional actions as their own bubbles (Frank, 15.10.).
 *
 * Staged, not all at once, for a reason that is not decoration: this is a
 * ~10-bubble message that lands on someone who has just written about something
 * hard. Dropping ten paragraphs into the room in one frame reads as a wall of
 * terms and conditions. Each message is its own Carimat message; a short beat
 * of typing dots precedes it and the bubble grows out of the dots (Frank,
 * 04.12.: no slow typing-then-fade).
 *
 * Carimat is a **rendering identity, not a Matrix account** (ADR-018 §3) — the
 * name and avatar are drawn here, client-side. Nothing in this component joins
 * a room or holds a key.
 *
 * Deliberately **not** a dialog: the old consent gate carries
 * `role="dialog" aria-modal="true"` although it renders inline in the message
 * stream, which tells a screen reader something untrue. This is an inline
 * `aria-live="polite"` region — announced as it arrives, never trapping focus,
 * never blocking the composer.
 */

export interface ErstantwortSequenceProps {
	bausteine: ResolvedBaustein[];
	compactFaq?: boolean;
	/** Delay between two messages. */
	staggerMs?: number;
	/** Render everything at once — Storybook, tests, and re-renders of history. */
	skipAnimation?: boolean;
	/** Fired once, when the first bubble has revealed. */
	onFirstReveal?: () => void;
	/** Fired when an action Baustein's button is pressed. */
	onAction?: (kind: ErstantwortActionKind) => void;
	/**
	 * Sender shown in the kicker line. Defaults to "Carimat"; the supervision
	 * side room's notice (T49) reuses this organism under its own name.
	 */
	name?: string;
	/** Subtitle beside the Carimat name; defaults to the platform wording. */
	subtitle?: string;
	/**
	 * Extra content rendered inside a specific Baustein's bubble, keyed by id.
	 * Used by the post-dispatch slice, where "Zugangsdaten sichern" is a card
	 * rather than a button — the person needs the login name in front of them,
	 * not a dialog they have to open first.
	 */
	slots?: Record<string, React.ReactNode>;
}

// Presentation only: the persisted text stays the source of every answer.
const FAQ_IDS = new Set([
	'whoReadsAlong',
	'responseDeadline',
	'modalityNote',
	'noPersonalData',
	'dataProtection'
]);
const EMERGENCY_ID = 'emergencyNumbers';
/* One complete message (Frank, 15.10.): greeting, the questions with the
   emergency numbers as their last row, the free notice and the goodbye share
   one bubble. Optional actions (e-mail, 2FA, …) follow as their own bubbles. */
const MESSAGE_IDS = new Set([
	'greeting',
	...FAQ_IDS,
	EMERGENCY_ID,
	'freeNotice',
	'closing'
]);

interface Bubble {
	key: string;
	items: ResolvedBaustein[];
	combined: boolean;
}

const toBubbles = (
	bausteine: ResolvedBaustein[],
	compactFaq: boolean
): Bubble[] => {
	const single = (item: ResolvedBaustein): Bubble => ({
		key: item.id,
		items: [item],
		combined: false
	});
	if (!compactFaq) return bausteine.map(single);
	const message = bausteine.filter((item) => MESSAGE_IDS.has(item.id));
	return [
		...(message.length
			? [{ key: 'message', items: message, combined: true }]
			: []),
		...bausteine.filter((item) => !MESSAGE_IDS.has(item.id)).map(single)
	];
};

/**
 * No handler, no button. An enabled control that does nothing is worse than an
 * absent one anywhere, and worst of all in the message that is meant to be the
 * transparency record — the person presses it, nothing happens, and they are
 * left unsure whether they just did something.
 */
const renderAction = (
	action: NonNullable<ResolvedBaustein['action']>,
	onAction?: (kind: ErstantwortActionKind) => void
) =>
	onAction ? (
		<button
			type="button"
			className="erstantwort__action"
			onClick={() => onAction(action.kind)}
		>
			{action.label}
		</button>
	) : null;

const BausteinContent = ({
	baustein,
	slots,
	onAction
}: {
	baustein: ResolvedBaustein;
	slots?: Record<string, React.ReactNode>;
	onAction?: (kind: ErstantwortActionKind) => void;
}) => (
	<>
		<p className="pseudonymCard__bubbleText erstantwort__body">
			{baustein.body}
		</p>
		{baustein.links?.length ? (
			<ul className="erstantwort__links">
				{baustein.links.map((link) => (
					<li key={link.url}>
						<a
							href={link.url}
							target="_blank"
							rel="noopener noreferrer"
						>
							{link.label}
						</a>
					</li>
				))}
			</ul>
		) : null}
		{slots?.[baustein.id]}
		{baustein.action && renderAction(baustein.action, onAction)}
	</>
);

const CombinedMessage = ({
	items,
	slots,
	onAction,
	topic
}: {
	items: ResolvedBaustein[];
	slots?: Record<string, React.ReactNode>;
	onAction?: (kind: ErstantwortActionKind) => void;
	topic?: React.ReactNode;
}) => {
	const { t } = useTranslation();
	const isQuestion = (item: ResolvedBaustein) =>
		FAQ_IDS.has(item.id) || item.id === EMERGENCY_ID;
	const lead = items.filter((item) => item.id === 'greeting');
	// The emergency row always closes the list, collapsed but marked red.
	const questions = [
		...items.filter((item) => FAQ_IDS.has(item.id)),
		...items.filter((item) => item.id === EMERGENCY_ID)
	];
	const tail = items.filter(
		(item) => item.id !== 'greeting' && !isQuestion(item)
	);
	const content = (item: ResolvedBaustein) => (
		<BausteinContent baustein={item} slots={slots} onAction={onAction} />
	);

	return (
		<CarimatMessageBubble
			topic={topic}
			className="erstantwort__bubble erstantwort__bubble--message"
		>
			{lead.map((item) => (
				<React.Fragment key={item.id}>{content(item)}</React.Fragment>
			))}
			{questions.length > 0 && (
				<div className="erstantwort__questions">
					<h4 className="erstantwort__headline">
						{t('erstantwort.faq.title', 'Häufige Fragen')}
					</h4>
					{questions.map((item) => {
						const emergency = item.id === EMERGENCY_ID;
						return (
							<details
								key={item.id}
								className={`erstantwort__faq${
									emergency
										? ' erstantwort__faq--emergency'
										: ''
								}`}
							>
								<summary>
									{emergency && (
										<CallRoundedIcon
											className="erstantwort__faqIcon"
											aria-hidden="true"
										/>
									)}
									<span className="erstantwort__faqLabel">
										{item.headline ??
											t(
												item.id === 'whoReadsAlong'
													? 'erstantwort.whoReadsAlong.headline'
													: (bausteinById(item.id)
															?.headlineKey ??
															`erstantwort.faq.${item.id}`)
											)}
									</span>
									<ExpandMoreRoundedIcon
										className="erstantwort__faqChevron"
										aria-hidden="true"
									/>
								</summary>
								{content(item)}
							</details>
						);
					})}
				</div>
			)}
			{tail.map((item) => (
				<div key={item.id} className="erstantwort__part">
					{item.headline && (
						<h4 className="erstantwort__headline">
							{item.headline}
						</h4>
					)}
					{content(item)}
				</div>
			))}
		</CarimatMessageBubble>
	);
};

export const ErstantwortSequence: React.FC<ErstantwortSequenceProps> = ({
	bausteine,
	compactFaq = true,
	staggerMs = ERSTANTWORT_STAGGER_MS,
	skipAnimation = false,
	onFirstReveal,
	onAction,
	name,
	subtitle,
	slots
}) => {
	const { t } = useTranslation();
	const bubbles = useMemo(
		() => toBubbles(bausteine, compactFaq),
		[bausteine, compactFaq]
	);
	const total = bubbles.length;

	const { revealed, animate } = useStaggeredReveal({
		total,
		staggerMs,
		skipAnimation,
		onFirstReveal
	});

	if (!total) return null;

	const bubbleFor = (bubble: Bubble, index: number) =>
		bubble.combined ? (
			<CombinedMessage
				items={bubble.items}
				slots={slots}
				onAction={onAction}
				topic={index === 0 ? name : undefined}
			/>
		) : (
			<CarimatMessageBubble
				topic={index === 0 ? name : undefined}
				className="erstantwort__bubble"
			>
				{bubble.items[0].headline && (
					<h4 className="erstantwort__headline">
						{bubble.items[0].headline}
					</h4>
				)}
				<BausteinContent
					baustein={bubble.items[0]}
					slots={slots}
					onAction={onAction}
				/>
			</CarimatMessageBubble>
		);

	return (
		<ErstantwortMessageList
			messages={bubbles.map((bubble, index) => ({
				key: bubble.key,
				content: bubbleFor(bubble, index)
			}))}
			revealed={revealed}
			animate={animate}
			subtitle={subtitle ?? t('erstantwort.subtitle')}
			testId="erstantwort-sequence"
		/>
	);
};
