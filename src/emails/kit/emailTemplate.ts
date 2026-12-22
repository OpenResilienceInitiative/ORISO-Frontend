/**
 * The content model every transactional e-mail is written against, plus the two
 * renderers (HTML and text/plain) that turn it into a send-ready file.
 *
 * One model, two outputs: the plain-text twin is generated from the *same*
 * fields as the HTML, so the two can no longer drift apart the way hand-kept
 * pairs always do.
 */

import { EmailDataRow, emailListRowMarkup } from './emailAtoms';
import { emailDocument } from './emailDocument';
import {
	EmailDataNotice,
	EmailFooterContent,
	emailAssurance,
	emailCardEnd,
	emailAuthoredProse,
	emailCallToAction,
	emailCodePanel,
	emailDataNotice,
	emailDataNoticeText,
	emailDataPanel,
	emailFooter,
	emailFootnote,
	emailHeaderBar,
	emailProse,
	emailSecondaryAction,
	emailTitleGroup
} from './emailMolecules';
import { emailCard, emailShell } from './emailOrganisms';
import { EmailBrand } from './emailTokens';

export interface EmailAction {
	label: string;
	/** Usually a `{{placeholder}}`; a literal URL only in previews. */
	href: string;
	/**
	 * Lead-in for the URL spelled out under the button (HTML part only; the
	 * text part already prints the URL on its own line). Set it where the link
	 * is single-use and cannot be found again, so a broken button is not a
	 * dead end.
	 */
	fallbackHint?: string;
}

interface EmailContentBase {
	/** Inbox subject line. */
	subject: string;
	/** Hidden preview text shown next to the subject. */
	preheader: string;
	headline: string;
	/** One or more body paragraphs, in reading order. */
	paragraphs: string[];
	/** Allow long account identifiers to wrap in this mail's prose cells. */
	wrapLongTokens?: boolean;
	/**
	 * Body copy the sender supplies already rendered, instead of `paragraphs`:
	 * a mail whose text an operator wrote (the free-text invite). `html` is
	 * inserted unescaped — the sender sanitises it — and `text` is its
	 * plain-text twin. Both are placeholders in a template file.
	 */
	authoredBody?: { html: string; text: string };
	/**
	 * A placeholder the sender expands into the whole action block (button and
	 * copy-link fallback), or into nothing when the mail has no action. Takes
	 * the place of `cta` for a mail whose action is optional at send time.
	 */
	actionSlot?: string;
	/** Optional tinted label/value panel between the copy and the button. */
	panel?: EmailDataRow[];
	/**
	 * A two-column list whose rows the sender supplies (#2500), on the same
	 * tinted panel. `header` is fixed copy; `html` and `text` are
	 * placeholders the sender expands into rows built from the exported
	 * `absence-row` fragment. Plain dialect only: the engine dialects would
	 * escape the rows.
	 */
	listSlot?: { header: [string, string]; html: string; text: string };
	/**
	 * A one-time code, shown large on its own panel. Mutually exclusive with
	 * `panel` in practice — a mail that carries a code carries nothing else.
	 */
	code?: EmailDataRow;
	/**
	 * The primary action. At most one — an ORISO mail never offers a choice.
	 *
	 * Optional because a one-time code has nothing to click: the recipient is
	 * already in the window that asked for it, and a button back to the login
	 * screen would compete with the flow they are halfway through.
	 */
	cta?: EmailAction;
	/** Optional lower-weight action directly under the button. */
	secondaryAction?: EmailAction;
	/** The reassuring line under the actions. */
	footnote?: string;
	/**
	 * The data-protection notice an invitation owes its recipient (US#1029).
	 * Rendered above the closing assurance, unless `dataNoticeSlot` is set.
	 */
	dataNotice?: EmailDataNotice;
	/**
	 * A placeholder rendered where the notice would stand, for a frame that
	 * also carries mails without an invitation: the sender expands it into the
	 * notice (exported from `dataNotice`) or into nothing.
	 */
	dataNoticeSlot?: string;
	footer: EmailFooterContent;
}

/**
 * The closing fine print inside the card: either a fixed line, or — for a
 * mail whose action is optional at send time — a placeholder the sender
 * expands into the whole fine-print row (divider plus line) or into nothing.
 * The free-text frame needs the second form: its line warns the recipient
 * not to pass the link on, which is wrong in a mail that has no link.
 */
type EmailAssuranceContent =
	| {
			/** Closing fine print inside the card. */
			assurance: string;
			assuranceSlot?: never;
			withoutAssurance?: never;
	  }
	| {
			assurance?: never;
			/**
			 * Placeholder the sender expands into what `emailAssurance` would
			 * render (text part: the rule plus the line), or into nothing.
			 * Pairs with `actionSlot`.
			 */
			assuranceSlot: string;
			withoutAssurance?: never;
	  }
	| {
			assurance?: never;
			assuranceSlot?: never;
			/** No fine print: the encryption promise is not true of its subject. */
			withoutAssurance: true;
	  };

export type EmailContent = EmailContentBase & EmailAssuranceContent;

export interface EmailRenderOptions {
	brand: EmailBrand;
	/** BCP-47 tag for `<html lang>`. */
	lang: string;
}

/** Renders the send-ready `text/html` part. */
export const renderEmailHtml = (
	content: EmailContent,
	{ brand, lang }: EmailRenderOptions
): string => {
	const cardRows =
		emailTitleGroup(content.headline, brand) +
		(content.authoredBody
			? emailAuthoredProse(content.authoredBody.html)
			: emailProse(content.paragraphs, content.wrapLongTokens)) +
		(content.listSlot
			? emailDataPanel(
					[],
					emailListRowMarkup(content.listSlot.header, {
						header: true
					}) + content.listSlot.html
				)
			: '') +
		(content.panel ? emailDataPanel(content.panel) : '') +
		(content.code ? emailCodePanel(content.code) : '') +
		(content.cta ? emailCallToAction(content.cta, brand) : '') +
		(content.actionSlot ?? '') +
		(content.secondaryAction
			? emailSecondaryAction(content.secondaryAction, brand)
			: '') +
		(content.footnote ? emailFootnote(content.footnote) : '') +
		(content.dataNoticeSlot !== undefined
			? content.dataNoticeSlot
			: content.dataNotice
				? emailDataNotice(content.dataNotice)
				: '') +
		(content.withoutAssurance
			? emailCardEnd()
			: content.assuranceSlot !== undefined
				? content.assuranceSlot
				: emailAssurance(content.assurance));

	const body = emailShell(
		emailHeaderBar(brand) +
			emailCard(cardRows) +
			emailFooter(content.footer, brand)
	);

	return emailDocument({
		lang,
		subject: content.subject,
		preheader: content.preheader,
		body
	});
};

/** Width of the plain-text divider under the body. */
const RULE_WIDTH = 64;

/** Strips the `<br>` a panel value may carry, for the plain-text twin. */
const flatten = (value: string): string =>
	value.replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]+>/g, '');

/**
 * Renders the send-ready `text/plain` part — the same statement without images
 * or colour. Sent as the alternative part of every mail, and the only thing
 * screen-reader users of text-only clients ever see.
 */
export const renderEmailText = (
	content: EmailContent,
	{ brand }: EmailRenderOptions
): string => {
	const lines: string[] = [
		content.headline,
		// An authored mail's headline is the sender's subject, whose length
		// is unknown here, so its rule takes the divider's width instead.
		'='.repeat(content.authoredBody ? RULE_WIDTH : content.headline.length),
		'',
		...(content.authoredBody
			? [content.authoredBody.text, '']
			: content.paragraphs.flatMap((p) => [p, '']))
	];

	if (content.listSlot) {
		lines.push(
			content.listSlot.header.join(' – '),
			content.listSlot.text,
			''
		);
	}

	if (content.panel) {
		content.panel.forEach((row) =>
			lines.push(`${row.label}: ${flatten(row.value)}`)
		);
		lines.push('');
	}

	if (content.code) {
		lines.push(`${content.code.label}: ${flatten(content.code.value)}`, '');
	}

	if (content.cta) {
		lines.push(`${content.cta.label}:`, content.cta.href, '');
	}

	if (content.actionSlot) {
		lines.push(content.actionSlot, '');
	}

	if (content.secondaryAction) {
		lines.push(
			`${content.secondaryAction.label}:`,
			content.secondaryAction.href,
			''
		);
	}
	if (content.footnote) {
		lines.push(content.footnote, '');
	}

	if (content.dataNoticeSlot !== undefined) {
		lines.push(content.dataNoticeSlot, '');
	} else if (content.dataNotice) {
		lines.push(emailDataNoticeText(content.dataNotice), '');
	}

	lines.push(
		// A slot carries its own rule, like the HTML row it stands for, so a
		// mail without the fine print keeps no orphan divider either.
		...(content.withoutAssurance
			? ['-'.repeat(RULE_WIDTH)]
			: content.assuranceSlot !== undefined
				? [content.assuranceSlot, '']
				: ['-'.repeat(RULE_WIDTH), content.assurance, '']),
		brand.orgName,
		brand.orgAddress,
		brand.contactLine,
		'',
		content.footer.offeredBy,
		'',
		...content.footer.links.map((link) => `${link.label}: ${link.href}`),
		'',
		content.footer.automatedNote,
		''
	);

	return lines.join('\n');
};
