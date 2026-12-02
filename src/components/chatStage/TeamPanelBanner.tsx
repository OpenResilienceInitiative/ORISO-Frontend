/**
 * The notice above the Teamberatung timeline — one component for the app
 * (`SessionItemComponent`) and Storybook, so the stories show the real
 * wording. Which notice comes from `resolveTeamPanelNotice`.
 *
 * Archived (ADR-016, Frank 01.12.): "Archiviert" plus the existing
 * read-only sentence with the archive date — never the bare "Noch keine
 * Nachrichten" an archived room used to show.
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { InfoBanner } from './SidePanel';
import { teamCopy } from './teamChannelCopy';
import { formatTeamArchiveDate, type TeamPanelNotice } from './teamPanelState';

export interface TeamPanelBannerProps {
	notice: TeamPanelNotice;
	/** Server archive timestamp of the room (`TeamDiscussion.archiveDate`). */
	archiveDate?: string | null;
}

export const TeamPanelBanner = ({
	notice,
	archiveDate
}: TeamPanelBannerProps) => {
	const { t: translate, i18n } = useTranslation();
	const copy = teamCopy(translate);
	switch (notice) {
		case 'archived':
			return (
				<InfoBanner
					data-cy="team-chat-archived-banner"
					title={translate('teamDiscussion.archivedChip')}
					text={translate('teamDiscussion.archivedBanner', {
						date:
							formatTeamArchiveDate(
								archiveDate,
								i18n?.language || 'de'
							) || '–'
					})}
				/>
			);
		case 'closed':
			return (
				<InfoBanner
					data-cy="team-chat-closed-banner"
					title={translate('teamDiscussion.closed.title')}
					text={translate('teamDiscussion.closed.text')}
				/>
			);
		case 'start':
			return (
				<InfoBanner
					data-cy="team-chat-empty-banner"
					title={copy('chatStage.panel.team.empty.title')}
					text={copy('chatStage.panel.team.empty.text')}
				/>
			);
		case 'empty':
			return (
				<InfoBanner
					data-cy="team-chat-empty-banner"
					title={copy('chatStage.panel.team.title')}
					text={translate('notifications.center.preview.empty')}
				/>
			);
		default:
			return null;
	}
};

export default TeamPanelBanner;
