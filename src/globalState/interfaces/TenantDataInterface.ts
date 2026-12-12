import type { TraegerDpo } from '../../utils/traegerDpo';
import type { GuestAccountSettings } from '../../components/guestAccountMode/guestAccountMode';

export interface TenantDataInterface {
	id: number | null;
	name: string;
	theming: {
		assistantName?: string | null;
		assistantIcon?: string | null;
		logo: string;
		associationLogo: string | null;
		/**
		 * Which of the partner marks the tenant wants on the login stage
		 * (FE-H05 / #178). Absent on backends that do not deliver the setting
		 * yet — then every mark is shown, which is what the operator has to be
		 * able to switch off. Empty array = show none.
		 */
		associationLogos?: string[];
		favicon: string;
		primaryColor: string;
		secondaryColor: string;
		/**
		 * Which decorative effect the login stage runs, chosen by the tenant in
		 * Admin -> Appearance. Absent or `null` means never configured and is
		 * read as `none`, i.e. the plain stage. Additive TenantService field —
		 * older backends simply do not send it.
		 */
		loginEffect?: 'NONE' | 'LINES' | 'CONNECTED_DOTS' | 'CRACKS' | null;
		/**
		 * ORISO-Admin#1527: the avatar set for new advice seekers & guests and
		 * the one counsellors pick from. The public read is effective (the
		 * Träger's choice, else the platform's); absent or null is the animals.
		 */
		avatarSetAskers?: 'animals' | 'geometry' | 'persons' | null;
		avatarSetCounsellors?:
			| 'animals'
			| 'geometry'
			| 'persons'
			| 'initials'
			| null;
	};
	content: {
		impressum: string;
		privacy: string;
		termsAndConditions: string;
		claim: string;
		dataPrivacyConfirmation: string;
		termsAndConditionsConfirmation: string;
		/**
		 * `privacy` with the data-protection placeholders (`${responsible}`,
		 * `${dataProtectionOfficer}`, …) substituted by TenantService. This is
		 * the field to show a help-seeker — `privacy` still carries the raw
		 * placeholders. Optional because a backend predating it simply omits
		 * it, in which case the raw text is the only thing there is.
		 */
		renderedPrivacy?: string;
		/**
		 * Raw stored language->HTML maps incl. `<lang>__meta` machine-
		 * translation metadata keys (additive TenantService fields; absent
		 * on older backends). May be empty when no content is stored.
		 */
		impressumLanguages?: Record<string, string>;
		privacyLanguages?: Record<string, string>;
	};
	settings?: TenantDataSettingsInterface;
	/**
	 * Who may be picked for an internal group chat (ORISO-TenantService#321).
	 * Absent on a backend without the setting; read as `AGENCY` then.
	 */
	internalGroupChat?: {
		recipientScope?: {
			value?: 'PLATFORM' | 'TENANT' | 'AGENCY';
			mode?: 'ENFORCED' | 'SUGGESTED';
		} | null;
	} | null;
	/** Optional DPO of the Träger, public on the restricted tenant read (ORISO-Admin#1067). */
	dataProtectionOfficer?: TraegerDpo | null;
}

export interface TenantDataSettingsInterface extends GuestAccountSettings {
	activeLanguages: string[];
	featureAppointmentsEnabled: boolean;
	featureDemographicsEnabled: boolean;
	featureGroupChatV2Enabled: boolean;
	featureStatisticsEnabled: boolean;
	featureToolsEnabled: boolean;
	featureToolsOICDToken: string;
	featureTopicsEnabled: boolean;
	topicsInRegistrationEnabled: boolean;
	featureMediaUploadEnabled?: boolean;
	/** "Direkteinladung erlauben" per medium (TenantService#332); unset = allowed. */
	featureDirectInviteChatEnabled?: boolean;
	featureDirectInviteAudioEnabled?: boolean;
	featureDirectInviteVideoEnabled?: boolean;
	featureMediaUploadAnonymousChatsEnabled?: boolean;
	featureMediaUploadOneOnOneChatsEnabled?: boolean;
	featureMediaUploadGroupChatsEnabled?: boolean;
	featureMediaUploadSupervisionChatsEnabled?: boolean;
	featureMediaInlineDisplayEnabled?: boolean;
	featureMediaInlineDisplayAnonymousChatsEnabled?: boolean;
	featureMediaInlineDisplayOneOnOneChatsEnabled?: boolean;
	featureMediaInlineDisplayGroupChatsEnabled?: boolean;
	featureMediaInlineDisplaySupervisionChatsEnabled?: boolean;
	featureMediaAiScanEnabled?: boolean;
	featureMediaAiScanAnonymousChatsEnabled?: boolean;
	featureMediaAiScanOneOnOneChatsEnabled?: boolean;
	featureMediaAiScanGroupChatsEnabled?: boolean;
	featureMediaAiScanSupervisionChatsEnabled?: boolean;
	featureAnonymousChatEnabled?: boolean;
	featureCallsEnabled?: boolean;
	featureMultipleSupervisorsEnabled?: boolean;
	featureSupervisionEnabled?: boolean;
	featureSupervisionAnonymousChatsEnabled?: boolean;
	featureSupervisionOneOnOneChatsEnabled?: boolean;
	featureAudioCallsEnabled?: boolean;
	featureAudioCallsAnonymousChatsEnabled?: boolean;
	featureAudioCallsOneOnOneChatsEnabled?: boolean;
	featureAudioCallsGroupChatsEnabled?: boolean;
	featureAudioCallsSupervisionChatsEnabled?: boolean;
	featureVideoCallsEnabled?: boolean;
	featureVideoCallsAnonymousChatsEnabled?: boolean;
	featureVideoCallsOneOnOneChatsEnabled?: boolean;
	featureVideoCallsGroupChatsEnabled?: boolean;
	featureVideoCallsSupervisionChatsEnabled?: boolean;
	featureThreadsEnabled?: boolean;
	/** FE#2491: team chat on open enquiries — a policy like supervision. */
	featureTeamDiscussionEnabled?: boolean;
	/** FE#2491: keep the team chat switchable after accept (default off). */
	featureTeamDiscussionAfterAcceptEnabled?: boolean;
	featureVideoCallsTeamDiscussionsEnabled?: boolean;
	featureAudioCallsTeamDiscussionsEnabled?: boolean;
	featureVoiceMessagesTeamDiscussionsEnabled?: boolean;
	featureThreadsTeamDiscussionsEnabled?: boolean;
	featureMediaUploadTeamDiscussionsEnabled?: boolean;
	featureMediaInlineDisplayTeamDiscussionsEnabled?: boolean;
	featureMediaAiScanTeamDiscussionsEnabled?: boolean;
	featureThreadsAnonymousChatsEnabled?: boolean;
	featureThreadsGroupChatsEnabled?: boolean;
	featureThreadsOneOnOneEnabled?: boolean;
	featureThreadsSupervisionChatsEnabled?: boolean;
	featureVoiceMessagesEnabled?: boolean;
	featureVoiceMessagesAnonymousChatsEnabled?: boolean;
	featureVoiceMessagesOneOnOneChatsEnabled?: boolean;
	featureVoiceMessagesGroupChatsEnabled?: boolean;
	featureVoiceMessagesSupervisionChatsEnabled?: boolean;
	/** FE#1870: label on Erstanfragen from the agency link; absent means on. */
	featureAgencyLinkLabelEnabled?: boolean;
	/** Existing tenants without this switch use the default system mail route. */
	featureSystemNotificationEmailsEnabled?: boolean;
	/** ORISO-Admin#602: explicit false disables asker email invitation; absent keeps legacy behavior. */
	featureAskerEmailEnabled?: boolean;
	/** Collection permission, separate from notification delivery. Absent preserves compatibility. */
	featureAskerEmailCollectionAgencyCounsellingEnabled?: boolean;
	featureAskerEmailCollectionSelfHelpEnabled?: boolean;
	/** Free entry of the visible session alias; login User-ID remains unchanged. */
	featureDisplayNameEditable?: boolean;
	featureDisplayNameEditableAgencyCounsellingEnabled?: boolean;
	featureDisplayNameEditableLiveChatEnabled?: boolean;
	featureDisplayNameEditableSelfHelpEnabled?: boolean;
	featureAskerEmailAgencyCounsellingEnabled?: boolean;
	featureAskerEmailLiveChatEnabled?: boolean;
	featureAskerEmailSelfHelpEnabled?: boolean;
	featureAskerBrowserAgencyCounsellingEnabled?: boolean;
	featureAskerBrowserLiveChatEnabled?: boolean;
	featureAskerBrowserSelfHelpEnabled?: boolean;
	/** Explicit false: counsellors get no e-mail about internal group chats. */
	featureConsultantEmailInternalGroupEnabled?: boolean;

	emailVisible?: boolean;
	emailRequired?: boolean;
}
