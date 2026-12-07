import clsx from 'clsx';
import * as React from 'react';
import { useTranslation } from 'react-i18next';

import { CircularProgress } from '@mui/material';
import { Stage } from '../stage/stage';
import './legalPageWrapper.styles.scss';
import { LegalContentRenderer } from '../legalContent/LegalContentRenderer';
import { LegalTextReader } from '../legalContent/LegalTextReader';
import { platformLegalNoteKey } from '../legalLinks/platformLegalNote';
import type { LegalLinkKind } from '../legalLinks/useLegalLinkContent';
import { resolveLegalContent } from '../../utils/legalContent';

/**
 * The Beratungsstelle's own legal text, when the page was opened from a deep
 * link that names it (`?agencyId=…&topicId=…`, e.g. from a notification mail).
 * `content` is the published language map or `null` when none is published;
 * the department-legal endpoint already falls back to the Träger's text, so a
 * Träger that publishes on behalf of its Beratungsstelle shows up here.
 */
export interface LegalPageAgencyText {
	content: string | null;
	loading: boolean;
	/** The request failed — not the same as "nothing published". */
	unavailable: boolean;
}

export interface LegalPageWrapperProps {
	className?: string;
	/**
	 * Server-resolved legal content (single HTML string). Backwards
	 * compatible path: old backends only deliver this.
	 */
	content?: string | null;
	/**
	 * Raw multilingual legal content (language->HTML map with optional
	 * `<lang>__meta` machine-translation markers) from the new additive
	 * TenantService fields `content.impressumLanguages` /
	 * `content.privacyLanguages`. Accepts the object shape delivered by the
	 * backend or an already-serialized JSON string. When it has renderable
	 * content it is preferred over `content`, so the client resolves the UI
	 * language itself and can show the machine-translation /
	 * original-language notices. Absent on older backends.
	 */
	rawContent?: string | Record<string, string> | null;
	/**
	 * True while the tenant data has not arrived yet. Suppresses the
	 * placeholder warning so it does not flash during the initial load.
	 */
	loading?: boolean;
	/**
	 * Which public legal page this is. Given one, the page carries its title
	 * and the platform note of the login popup stands in for a missing tenant
	 * text — the bare placeholder box is only left for pages without a kind
	 * (terms).
	 */
	kind?: LegalLinkKind;
	/** The Beratungsstelle section, shown above the platform text. */
	agency?: LegalPageAgencyText | null;
}

const paragraphsOf = (note: string) =>
	note
		.split('\n\n')
		.map((paragraph) => paragraph.trim())
		.filter(Boolean);

/**
 * Shared layout for the public tenant legal pages (/impressum, /datenschutz,
 * terms). Content preference:
 * 1. `rawContent` (raw language map, new backend) -> client-side resolution
 *    via LegalContentRenderer incl. MT + fallback-language notices.
 * 2. `content` (server-resolved string, old backend) -> rendered unchanged,
 *    no notices — exactly the previous behavior.
 * 3. Neither renderable (missing/empty tenant legal text) -> a clearly
 *    visible placeholder warning instead of silently rendering nothing.
 */
export const LegalPageWrapper = ({
	className,
	content,
	rawContent,
	loading = false,
	kind,
	agency
}: LegalPageWrapperProps) => {
	const { t } = useTranslation();

	// The backend delivers the raw map as an object; the resolver works on
	// the serialized form (same as department legal content).
	const rawContentString =
		typeof rawContent === 'string'
			? rawContent
			: rawContent && typeof rawContent === 'object'
				? JSON.stringify(rawContent)
				: undefined;

	// "Renderable" check is language-independent: resolveLegalContent
	// returns null only when there is no non-empty content in any language
	// (e.g. an empty map from a tenant without stored content).
	const effectiveContent = resolveLegalContent(rawContentString, 'de')
		? rawContentString
		: content;
	const hasContent = !!resolveLegalContent(effectiveContent, 'de');
	const isPlaceholder = !loading && !hasContent;

	if (!kind) {
		return (
			<div className={clsx('legalPageWrapper stageLayout', className)}>
				<Stage className="stageLayout__stage" />
				<div className={clsx('stageLayout__content', className)}>
					<section className="template">
						{isPlaceholder ? (
							<p
								className="legalPageWrapper__placeholderNotice"
								role="note"
							>
								{t('legal.notice.placeholder')}
							</p>
						) : (
							<LegalContentRenderer content={effectiveContent} />
						)}
					</section>
				</div>
			</div>
		);
	}

	const documentTitle = t(`legal.modal.${kind}.title`);
	// The login popup's words, minus what is wrong on this page. The page is
	// where mail footers land, so the reader is already registered with a
	// Beratungsstelle: the opening "you are not signed in with a
	// Beratungsstelle yet" never fits, nor does the imprint's closing "you see
	// its imprint once you have chosen one". Every locale carries the note in
	// the same paragraph order (guarded by platformLegalNoteParagraphs.test).
	const allNote = paragraphsOf(t(platformLegalNoteKey(kind)));
	const platformNote =
		kind === 'imprint' ? allNote.slice(1, -1) : allNote.slice(1);
	const agencyHasText =
		!!agency?.content && !!resolveLegalContent(agency.content, 'de');

	const platformBody = loading ? null : hasContent ? (
		<LegalTextReader content={effectiveContent} label={documentTitle} />
	) : (
		<div className="legalPageWrapper__note">
			{platformNote.map((paragraph) => (
				<p key={paragraph}>{paragraph}</p>
			))}
		</div>
	);

	return (
		<div
			className={clsx(
				'legalPageWrapper legalPageWrapper--page stageLayout',
				className
			)}
		>
			<Stage className="stageLayout__stage" />
			<div className={clsx('stageLayout__content', className)}>
				<article className="legalPageWrapper__page">
					<h1 className="legalPageWrapper__title">{documentTitle}</h1>
					{agency && (
						<section
							className="legalPageWrapper__section"
							data-testid="legal-page-agency"
							aria-labelledby="legal-page-agency-heading"
						>
							<h2
								id="legal-page-agency-heading"
								className="legalPageWrapper__sectionTitle"
							>
								{t('legal.page.agencySection')}
							</h2>
							{agency.loading ? (
								<CircularProgress
									size={20}
									aria-label={t('legal.modal.loading')}
								/>
							) : agency.unavailable && !agency.content ? (
								<p
									className="legalPageWrapper__note"
									role="alert"
								>
									{t('legal.modal.loadError.text')}
								</p>
							) : agencyHasText ? (
								<LegalTextReader
									content={agency.content ?? undefined}
									label={`${documentTitle} — ${t(
										'legal.page.agencySection'
									)}`}
								/>
							) : (
								<p className="legalPageWrapper__note">
									{t('legal.modal.missing.text')}
								</p>
							)}
						</section>
					)}
					<section
						className="legalPageWrapper__section"
						data-testid="legal-page-platform"
						aria-labelledby={
							agency ? 'legal-page-platform-heading' : undefined
						}
						aria-label={agency ? undefined : documentTitle}
					>
						{agency && (
							<h2
								id="legal-page-platform-heading"
								className="legalPageWrapper__sectionTitle"
							>
								{t('legal.page.platformSection')}
							</h2>
						)}
						{platformBody}
					</section>
				</article>
			</div>
		</div>
	);
};
