/**
 * Quote / edit payloads handed from the timeline to the composer (#435, #978).
 *
 * Stored messages are transport markup: an ORISO prefix ([VISIBLE_TO:…]),
 * optional [[align:…]] / [[hl:…]] tokens and HTML. Neither the plain-text quote
 * preview nor the rich-text editor understands those tokens, so every hand-off
 * has to go through a converter — passing the raw body through a naive
 * `replace(/<[^>]*>/g, '')` left the tokens visible to the user (#978) and, for
 * edits, re-wrapped them into nested tokens on send.
 */

import { toMessagePreviewText } from '../../utils/messagePreviewText';
import { transportMarkupToComposerHtml } from '../messageSubmitInterface/transportMarkupToComposerHtml';
import {
	buildVisibleToPrefix,
	parseMessagePrefixes,
	SUPERVISOR_FEEDBACK_PREFIX
} from '../message/messageConstants';

/** Longest quote preview rendered inside a message bubble. */
export const REPLY_QUOTE_PREVIEW_MAX_LENGTH = 200;

type QuotableMessage = {
	_id?: string;
	message?: string | null;
	displayName?: string | null;
	username?: string | null;
	/** Matrix sender id; with `username` it identifies the quote's author. */
	userId?: string | null;
};

/** The in-bubble quote plus who may read the quoted message. */
export type ReplyQuotePreview = {
	author: string;
	text: string;
	/** Recipients of an older message sent to only some people. */
	visibleToUserIds?: string[];
	authorIds?: string[];
};

export type ReplyQuoteContext = {
	eventId: string;
	author: string;
	text: string;
};

export type EditContext = {
	eventId: string;
	text: string;
	transportPrefix?: string;
};

const resolveAuthor = (message: QuotableMessage): string =>
	message.displayName || message.username || '';

/** Composer reply context ("Antwort an …") — plain text, never markup. */
export const buildReplyQuoteContext = (
	message: QuotableMessage
): ReplyQuoteContext => ({
	eventId: message._id || '',
	author: resolveAuthor(message),
	text: toMessagePreviewText(message.message)
});

/** In-bubble quote of the replied-to message — plain text, length-capped. */
export const buildReplyQuotePreview = (
	message: QuotableMessage
): ReplyQuotePreview => {
	const preview: ReplyQuotePreview = {
		author: resolveAuthor(message),
		text: toMessagePreviewText(message.message).slice(
			0,
			REPLY_QUOTE_PREVIEW_MAX_LENGTH
		)
	};
	const { visibleToUserIds } = parseMessagePrefixes(message.message);
	if (visibleToUserIds.length) {
		preview.visibleToUserIds = visibleToUserIds;
		// Only the Matrix sender id: a name can be anyone's display name.
		preview.authorIds = message.userId ? [message.userId] : [];
	}
	return preview;
};

/**
 * The forms one person's id can take in a VISIBLE_TO list: a Matrix id
 * (`@name:server`), `@name` or the bare username — compared lower-case.
 * Same rule as the message bubble's own visibility check.
 */
export const comparableRecipientIds = (rawValue?: string | null) => {
	const baseValue = (rawValue || '').trim().toLowerCase();
	if (!baseValue) {
		return new Set<string>();
	}
	const identifiers = new Set<string>([baseValue]);
	if (baseValue.startsWith('@')) {
		const [username] = baseValue.slice(1).split(':');
		if (username) {
			identifiers.add(username);
			identifiers.add(`@${username}`);
		}
	} else {
		identifiers.add(`@${baseValue}`);
	}
	return identifiers;
};

/**
 * Whether the viewer may read a quoted message. An older message sent to
 * only some people (VISIBLE_TO) is hidden from everyone but its recipients
 * and its author — its quote must be too, or a reply (which now always goes
 * to the whole room) would show its text to everyone.
 */
export const canSeeQuotedMessage = (
	quote: Pick<ReplyQuotePreview, 'visibleToUserIds' | 'authorIds'>,
	viewerIdentifiers: Set<string>,
	/** The viewer's own Matrix id; the author is recognised by it alone. */
	viewerMatrixUserId?: string | null
): boolean => {
	if (!quote.visibleToUserIds?.length) {
		return true;
	}
	const isViewer = (value: string) =>
		[...comparableRecipientIds(value)].some((id) =>
			viewerIdentifiers.has(id)
		);
	return (
		quote.visibleToUserIds.some(isViewer) ||
		Boolean(
			viewerMatrixUserId &&
				(quote.authorIds ?? []).some(
					// Exact: Matrix server names are case-sensitive.
					(id) => id === viewerMatrixUserId
				)
		)
	);
};

/** Edit context — editor HTML, so formatting survives the round trip. */
export const buildEditContext = (message: QuotableMessage): EditContext => {
	const { visibleToUserIds, isSupervisorFeedback } = parseMessagePrefixes(
		message.message
	);
	const transportPrefix = [
		visibleToUserIds.length ? buildVisibleToPrefix(visibleToUserIds) : '',
		isSupervisorFeedback ? SUPERVISOR_FEEDBACK_PREFIX : ''
	]
		.filter(Boolean)
		.join(' ');
	const context: EditContext = {
		eventId: message._id || '',
		text: transportMarkupToComposerHtml(message.message)
	};
	if (transportPrefix) {
		context.transportPrefix = transportPrefix;
	}
	return context;
};
