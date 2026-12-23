/**
 * Molecules of the transactional e-mail kit: atoms plus the padding that
 * positions them. Each molecule returns one or more `<tr>` rows, so they can be
 * concatenated straight into the card or the shell.
 */

import {
	EmailDataRow,
	emailAccentRule,
	emailBlock,
	emailBodyTextStyle,
	emailButton,
	emailCaptionStyle,
	emailCodeMarkup,
	emailCopyLink,
	emailCopyLinkStyle,
	emailDataRowMarkup,
	emailDivider,
	emailEscape,
	emailFooterLink,
	emailFooterSeparator,
	emailFootnoteStyle,
	emailHeadline,
	emailLogoLockup,
	emailLogoIsWide,
	emailTextLink
} from './emailAtoms';
import {
	EmailBrand,
	emailColor,
	emailFontStack,
	emailRadius,
	emailSpace,
	emailType
} from './emailTokens';

const G = emailSpace.gutter;

/** Logo and platform name, sitting above the card on the bare canvas. */
export const emailHeaderBar = (brand: EmailBrand): string =>
	emailBlock(emailLogoLockup(brand), {
		padding: [0, G, 20, G],
		className: `logo-header${emailLogoIsWide(brand) ? ' logo-header-wide' : ''}`
	});

/** The accent stroke plus the headline it belongs to. */
export const emailTitleGroup = (headline: string, brand: EmailBrand): string =>
	emailBlock(emailAccentRule(brand), { padding: [36, G, 0, G] }) +
	emailBlock(emailHeadline(headline), { padding: [18, G, 14, G] });

/**
 * Body copy. The final paragraph gets the larger bottom gap because whatever
 * follows it (panel or button) starts a new visual group.
 */
export const emailProse = (
	paragraphs: string[],
	wrapLongTokens = false
): string =>
	paragraphs
		.map((text, index) =>
			emailBlock(emailEscape(text), {
				padding: [0, G, index === paragraphs.length - 1 ? 28 : 16, G],
				style:
					emailBodyTextStyle() +
					(wrapLongTokens ? ';word-break:break-word' : '')
			})
		)
		.join('');

/**
 * Body copy the sender supplies as sanitised HTML, in one cell.
 *
 * Inserted unescaped: the markup is the point. The bottom gap is 12px rather
 * than prose's 28px because the authored body arrives wrapped in `<p>`
 * elements whose own bottom margin stacks on the cell padding — 12px plus that
 * margin lands on the same distance to the button as `emailProse` does.
 */
export const emailAuthoredProse = (html: string): string =>
	emailBlock(html, {
		padding: [0, G, 12, G],
		style: emailBodyTextStyle()
	});

/**
 * The tinted label/value panel: appointment details, the assigned request, the
 * user name to keep. Stacks to one column below the mobile breakpoint.
 */
export const emailDataPanel = (
	rows: EmailDataRow[],
	/** Rows appended as they are, e.g. a list header and a sender's row slot. */
	extraRows = ''
): string => {
	const body =
		rows
			.map((row, index) =>
				emailDataRowMarkup(row, { first: index === 0 })
			)
			.join('') + extraRows;
	return emailBlock(
		'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
			`bgcolor="${emailColor.surfaceMuted}" style="border-collapse:separate;background-color:${emailColor.surfaceMuted};` +
			`border:1px solid ${emailColor.outline};border-radius:${emailRadius.panel}px;">` +
			`<tr><td class="panel-pad" style="padding:${emailSpace.panel.block}px ${emailSpace.panel.inline}px;">` +
			'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
			body +
			'</table></td></tr></table>',
		{ padding: [0, G, 8, G], className: 'panel' }
	);
};

/**
 * The same tinted panel, carrying a one-time code instead of label/value pairs.
 * Centred, because the code is the only thing on it.
 */
export const emailCodePanel = (row: EmailDataRow): string =>
	emailBlock(
		'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
			`bgcolor="${emailColor.surfaceMuted}" style="border-collapse:separate;background-color:${emailColor.surfaceMuted};` +
			`border:1px solid ${emailColor.outline};border-radius:${emailRadius.panel}px;">` +
			`<tr><td class="panel-pad" align="center" style="padding:${emailSpace.panel.block}px ${emailSpace.panel.inline}px;text-align:center;">` +
			emailCodeMarkup(row) +
			'</td></tr></table>',
		{ padding: [0, G, 8, G], className: 'panel' }
	);

/** The primary action. Left-aligned on desktop, full width on phones. */
export const emailCallToAction = (
	cta: { href: string; label: string; fallbackHint?: string },
	brand: EmailBrand
): string =>
	emailBlock(emailButton(cta, brand), {
		padding: [20, G, 0, G],
		className: 'btn',
		align: 'left'
	}) + (cta.fallbackHint ? emailCopyLinkFallback(cta, brand) : '');

/**
 * The button's URL spelled out under it, for mail clients that break the
 * button. Only for links the recipient cannot find again anywhere else — a
 * single-use contract link, not a link into the app.
 */
export const emailCopyLinkFallback = (
	{ href, fallbackHint }: { href: string; fallbackHint?: string },
	brand: EmailBrand
): string =>
	emailBlock(
		`${emailEscape(fallbackHint ?? '')}<br>${emailCopyLink(href, brand)}`,
		{ padding: [16, G, 0, G], style: emailCopyLinkStyle() }
	);

/** An optional second, lower-weight action directly under the button. */
export const emailSecondaryAction = (
	link: { href: string; label: string },
	brand: EmailBrand
): string =>
	emailBlock(emailTextLink(link, brand), {
		padding: [16, G, 0, G],
		className: 'link',
		style:
			`font-family:${emailFontStack};font-size:${emailType.label.size}px;` +
			`line-height:${emailType.label.line}px;letter-spacing:${emailType.label.tracking}px`
	});

/** The "you don't have to hurry" line. Tone-setting, never load-bearing. */
export const emailFootnote = (text: string): string =>
	emailBlock(emailEscape(text), {
		padding: [24, G, 0, G],
		style: emailFootnoteStyle()
	});

/**
 * Closing fine print inside the card — in ORISO always the end-to-end
 * encryption promise, because that is the one thing a recipient must be able to
 * trust without logging in.
 */
export const emailAssurance = (text: string): string =>
	emailBlock(emailDivider(), { padding: [28, G, 0, G] }) +
	emailBlock(emailEscape(text), {
		padding: [16, G, 32, G],
		style: emailCaptionStyle()
	});

/**
 * The data-protection notice an invitation owes its recipient (US#1029): the
 * invitee did not give their name and address to the platform themselves, so
 * Art. 14 GDPR / § 16 KDG require telling them who processes it, why, where it
 * came from and what their rights are, at the latest with this first mail.
 */
export interface EmailDataNotice {
	heading: string;
	text: string;
	link: { href: string; label: string };
}

/**
 * Marks the notice in the HTML part, so a test on either side of the sync can
 * prove an invitation carries it without matching translated copy.
 */
export const EMAIL_DATA_NOTICE_MARKER = 'data-notice="art14"';

/** The notice as a fine-print row in the card, above the closing assurance. */
export const emailDataNotice = (notice: EmailDataNotice): string =>
	emailBlock(
		`<div ${EMAIL_DATA_NOTICE_MARKER} style="color:${emailColor.onSurface};font-weight:600;">${emailEscape(
			notice.heading
		)}</div>` +
			`<div style="padding-top:4px;">${emailEscape(notice.text)}</div>` +
			`<div style="padding-top:4px;"><a href="${emailEscape(
				notice.link.href
			)}" style="color:${emailColor.onSurfaceVariant};text-decoration:underline;">${emailEscape(
				notice.link.label
			)}</a></div>`,
		{
			padding: [24, G, 0, G],
			style: `${emailCaptionStyle()};word-break:break-word`
		}
	);

/** The plain-text twin of {@link emailDataNotice}. */
export const emailDataNoticeText = (notice: EmailDataNotice): string =>
	[
		notice.heading,
		notice.text,
		`${notice.link.label}: ${notice.link.href}`
	].join('\n');

/** The card's bottom margin for a mail that ends without the fine print. */
export const emailCardEnd = (): string =>
	emailBlock('', { padding: [0, G, 32, G] });

export interface EmailFooterContent {
	/** e.g. "{{platformName}} ist ein Angebot von {{orgName}}." */
	offeredBy: string;
	links: { href: string; label: string }[];
	/** e.g. "Diese E-Mail wurde automatisch versendet…" */
	automatedNote: string;
}

/** Sender identity, legal links and the do-not-reply note, below the card. */
export const emailFooter = (
	footer: EmailFooterContent,
	brand: EmailBrand
): string => {
	const links = footer.links
		.map(emailFooterLink)
		.join(emailFooterSeparator());
	return emailBlock(
		`<div style="color:${emailColor.onSurface};font-weight:${emailType.orgName.weight};` +
			`font-size:${emailType.orgName.size}px;line-height:${emailType.orgName.line}px;">${emailEscape(
				brand.orgName
			)}</div>` +
			`<div style="padding-top:2px;">${emailEscape(brand.orgAddress)}</div>` +
			`<div>${emailEscape(brand.contactLine)}</div>` +
			`<div style="padding-top:14px;">${emailEscape(footer.offeredBy)}</div>` +
			`<div class="flinks" style="padding-top:14px;">${links}</div>` +
			`<div style="padding-top:14px;color:${emailColor.onSurfaceFaint};">${emailEscape(
				footer.automatedNote
			)}</div>`,
		// Same reason as the panel values: `contactLine` is an address plus a
		// phone number, and a long tenant e-mail would otherwise widen the page.
		{
			padding: [28, G, 0, G],
			style: `${emailCaptionStyle()};word-break:break-word`
		}
	);
};

/** Shared by the body-copy rows; exported for the Storybook atom previews. */
export const emailProseStyle = emailBodyTextStyle;

/** Font stack re-export so previews can match the rendered mail exactly. */
export const emailPreviewFontStack = emailFontStack;
