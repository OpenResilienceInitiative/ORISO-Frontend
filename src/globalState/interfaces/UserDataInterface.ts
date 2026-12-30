import type { SessionItemInterface } from './SessionsDataInterface';
import type {
	AgencyFeaturePolicies,
	ConversationFeatureKey
} from './ConversationFeatureSettings';
import { ConsultingTypeInterface } from './ConsultingTypeInterface';
import { TWO_FACTOR_TYPES } from '../../components/twoFactorAuth/twoFactorAuthConstants';

export interface UserDataInterface {
	chatRecoveryMode?: 'RECOVERY_KEY' | 'LOGIN_PASSWORD' | null;
	chatRecoveryPolicyRevision?: number | null;
	absenceMessage?: string;
	absent?: boolean;
	/**
	 * Planned absence (ORISO-Frontend#2303), YYYY-MM-DD, inclusive. Set only
	 * while the absence is on and not over; absent=false with a start means
	 * planned, not begun.
	 */
	absenceStart?: string | null;
	absenceEnd?: string | null;
	agencies: AgencyDataInterface[];
	appointmentFeatureEnabled?: boolean;
	available?: boolean;
	consultingTypes?: { [consultingType: number]: ConsultingTypeDataInterface };
	displayName?: string;
	e2eEncryptionEnabled: boolean;
	email?: string;
	magicLinkLoginEnabled?: boolean;
	emailToggles: { name: string; state: boolean }[];
	firstName?: string;
	formalLanguage: boolean;
	grantedAuthorities: [string];
	hasArchive: boolean;
	isDisplayNameEditable: boolean;
	/** Read-only server decision from fresh account policy and actual owned seeker contexts. */
	isAskerEmailCollectionAllowed?: boolean;
	isWalkThroughEnabled?: boolean;
	languages?: string[];
	lastName?: string;
	/**
	 * Consultant preference "Live Chat über Menü Leiste aktivieren": show the
	 * Live Chat availability toggle in the navigation (desktop and mobile).
	 * Optional: UserService builds before this field never send it — the
	 * frontend then falls back to the old browser-only value.
	 */
	liveChatViaSidebar?: boolean;
	/**
	 * #2558 E: counsellor's favourite defaults per area (UserService
	 * `uiPreferences`). Absent on older backends: each area keeps its default.
	 */
	uiPreferences?: import('../../utils/uiPreferences').RawUiPreferences | null;
	/**
	 * "Anzeige in der Menüleiste" (FE#1134): pins the "Anzeige" item into the
	 * navigation rail, for counsellors and askers. On by default: `null` or a
	 * missing field (UserService before this field) count as pinned.
	 */
	displayViaSidebar?: boolean | null;
	/**
	 * "Sprache in der Menüleiste": pins the language switch into the
	 * navigation rail. On by default, like `displayViaSidebar`.
	 */
	languageViaSidebar?: boolean | null;
	/** Counsellors (#1046): ICON shows the motif in `avatarId`; otherwise the default avatar. */
	avatarKind?: 'ICON' | 'INITIALS' | 'PICTURE' | null;
	/**
	 * The avatar picked in the profile (#1240), as the lower-case file stem
	 * (`magpie`): a counsellor motif, or an advice seeker's animal.
	 */
	avatarId?: string | null;
	publicSlug?: string;
	pendingPublicSlug?: string;
	publicSlugStatus?: 'PENDING' | 'APPROVED' | 'REJECTED';
	preferredLanguage: string;
	twoFactorAuth?: TwoFactorAuthInterface;
	/**
	 * The account still carries the password its administrator chose. Optional: backends
	 * predating the flag never send it.
	 */
	passwordChangeRequired?: boolean;
	/**
	 * UserService#1662: an asker who joined through an invitation without an
	 * account. Display name, e-mail and notifications stay hidden until the
	 * account is kept. Optional: older backends never send it.
	 */
	temporaryAccount?: boolean;
	/**
	 * UserService#1662: the temporary account may be kept ("Konto behalten"
	 * will succeed). Optional: older backends never send it, and nothing is
	 * offered then.
	 */
	temporaryAccountKeepAllowed?: boolean;
	/**
	 * The advice seeker's own conversations, as far as needed to tell which
	 * kind they are (see `isLiveChatGuest`). Counsellors do not get this field.
	 */
	sessions?: {
		conversationType?: SessionItemInterface['conversationType'];
		registrationType?: string | null;
	}[];
	userId: string;
	userName: string;
	userRoles: string[];
	termsAndConditionsConfirmation: string;
	dataPrivacyConfirmation: string;
	emailNotifications?: EmailNotificationsInterface;
}

export interface ConsultantDataInterface
	extends Omit<UserDataInterface, 'userId'> {
	consultantId: string;
	agencies: AgencyDataInterface[];
}

export interface AgencyDataInterface {
	city: string;
	consultingType: number;
	description: string;
	id: number;
	name: string;
	offline: boolean;
	/** ORISO-Frontend#3068: blocked for new counselling, own legal texts missing. */
	legalTextsMissing?: boolean;
	/** Topics of the centre blocked for the same reason. */
	legallyBlockedTopicIds?: number[];
	postcode: string;
	street?: string;
	houseNumber?: string;
	lat?: number | null;
	lng?: number | null;
	phone?: string;
	openingHours?: string;
	url?: string;
	external?: boolean;
	/**
	 * When true, the whole counselling team can see the request;
	 * when false/undefined the centre is treated as single-counsellor.
	 */
	teamAgency?: boolean;
	tenantId?: number;
	agencySpecificPrivacy?: string;
	consultingTypeRel?: ConsultingTypeInterface;
	topicIds?: number[];
	agencyLogo?: string | null;
	/**
	 * The agency's departments (one per assigned topic) with the publication
	 * state of their own legal texts. Only present on backends with
	 * AgencyService #90 - older backends simply never send it.
	 */
	departments?: AgencyDepartmentDataInterface[];
	/**
	 * The agency's feature settings from the public agency response. The
	 * canonical permissionPolicies map contains server-resolved values. Older
	 * flat-only responses retain their restriction-only compatibility semantics.
	 */
	settings?: AgencySettingsInterface | null;
}

export interface AgencySettingsInterface
	extends Partial<Record<ConversationFeatureKey, boolean | null>> {
	permissionPolicies?: AgencyFeaturePolicies | null;
	/** "Direkteinladung erlauben" per medium (TenantService#332, AgencyService#347). */
	featureDirectInviteChatEnabled?: boolean | null;
	featureDirectInviteAudioEnabled?: boolean | null;
	featureDirectInviteVideoEnabled?: boolean | null;
	/**
	 * Centre-owned "Weitere Beratung im Live-Chat empfehlen" (FE#2251), served
	 * as stored by the AgencyService: absent or null means off.
	 */
	featureLiveChatFurtherCounsellingEnabled?: boolean | null;
}

export interface AgencyDepartmentDataInterface {
	topicId: number;
	hasPublishedDpp?: boolean;
	hasPublishedImprint?: boolean;
	/**
	 * Per-department contact overrides (AgencyService #242). Optional -
	 * older backends simply never send them.
	 */
	openingHours?: string;
	phoneExtension?: string;
	floorLocation?: string;
}

export interface ConsultingTypeDataInterface {
	agency: AgencyDataInterface;
	isRegistered: boolean;
	sessionData: Object;
}

export interface TwoFactorAuthInterface {
	isEnabled: boolean;
	isActive: boolean;
	/**
	 * The account may not be used until a factor is active. Optional: backends predating the
	 * flag never send it.
	 */
	isRequired?: boolean;
	secret: string;
	qrCode: string;
	isShown: boolean;
	type?: (typeof TWO_FACTOR_TYPES)[keyof typeof TWO_FACTOR_TYPES];
}

export interface AgencyLanguagesInterface {
	languages: string[];
}

export interface EmailNotificationsInterface {
	emailNotificationsEnabled?: boolean;
	settings?: EmailNotificationsSettingsInterface;
}

export interface EmailNotificationsSettingsInterface {
	initialEnquiryNotificationEnabled?: boolean;
	newChatMessageNotificationEnabled?: boolean;
	reassignmentNotificationEnabled?: boolean;
	appointmentNotificationEnabled?: boolean;
}
