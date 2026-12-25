/**
 * Frank (01.12.): once the enquiry is accepted and its Teamberatung archived
 * (ADR-016), the team room ends with a platform notice saying so. It is a
 * platform fact, so it is the chat's info card (`ChatSystemMessageCard`,
 * AGENTS.md "Notices in a chat"), never the Carimat chatbot.
 *
 * Frontend-rendered (`appendTeamArchivedNotice`): the item carries only the
 * archive time; the words are translated here, in the reader's language.
 */
import { formatTeamArchiveDate } from '../chatStage/teamPanelState';

/** `MessageItem.t` of the frontend-rendered "team room archived" notice. */
export const TEAM_ARCHIVED_MESSAGE_TYPE = 'team-archived' as const;

/** The slice of `useTranslation().t` this notice needs. */
export type TeamArchivedNoticeTranslate = (
	key: string,
	options?: { date: string }
) => string;

/**
 * `archiveDate` is the server's archive date, never the notice's ordering
 * time: without it the acceptance date is unknown and shown as "–".
 */
export const teamArchivedNoticeText = (
	archiveDate: string | null | undefined,
	translate: TeamArchivedNoticeTranslate,
	language: string
) => {
	const date = formatTeamArchiveDate(archiveDate, language);
	return {
		title: translate('chatStage.panel.team.archivedNotice.title'),
		text: translate('chatStage.panel.team.archivedNotice.text', {
			date: date || '–'
		})
	};
};
