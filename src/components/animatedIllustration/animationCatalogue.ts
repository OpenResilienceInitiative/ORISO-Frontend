/**
 * Every file in `resources/animations/`, for the Storybook page
 * "Design principles/Animations" (#935). `animationCatalogue.test.ts` fails
 * when a file is missing here or when "used" no longer matches the code.
 */
export interface AnimationUse {
	/** The place as a person knows it. */
	screen: string;
	/** The component that shows it there. */
	source: string;
}

export interface AnimationCatalogueEntry {
	/** Path below `src/resources/animations/`. */
	file: string;
	title: string;
	/** What people see who asked their system for less motion. */
	fallback: 'own picture' | 'last frame' | 'frame in mid-sweep' | 'none';
	/** Loops as long as it is on screen; every other one plays once. */
	loops?: true;
	/** Empty: no screen shows it. */
	usedOn: AnimationUse[];
}

const conversationList = 'src/components/sessionsList/EmptyListItem.tsx';
const emptyPane = 'src/components/session/SessionViewEmpty.tsx';
const dashboard = 'src/components/counsellorDashboard/CounsellorDashboard.tsx';
const activities = 'src/components/notificationsCenter/NotificationsCenter.tsx';
const searchHelp = 'src/components/sessionsList/CaseHandoverSearchHelp.tsx';

export const animationCatalogue: AnimationCatalogueEntry[] = [
	{
		file: 'success/check.json',
		title: 'Check mark',
		fallback: 'own picture',
		usedOn: [
			{
				screen: 'Two-factor setup finished',
				source: 'src/components/twoFactorAuth/TwoFactorSetupDialog.tsx'
			},
			{
				screen: 'New password set after a reset link',
				source: 'src/components/passwordResetRequest/SetNewPassword.tsx'
			},
			{
				screen: 'Password changed in the profile',
				source: 'src/components/passwordReset/PasswordChangeConfirmation.tsx'
			},
			{
				screen: 'Absence saved',
				source: 'src/components/profile/AbsenceFormular.tsx'
			},
			{
				screen: 'Absence switched off from the reminder after signing in',
				source: 'src/components/app/AbsenceHandler.tsx'
			}
		]
	},
	{
		file: 'success/email-sent.json',
		title: 'E-mail sent',
		fallback: 'own picture',
		usedOn: [
			{
				screen: 'First enquiry sent',
				source: 'src/components/enquiry/WriteEnquiry.tsx'
			}
		]
	},
	{
		file: 'emptyStates/inquiry_json.json',
		title: 'No enquiries',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'Empty list of enquiries', source: conversationList }
		]
	},
	{
		file: 'emptyStates/no_conversations.json',
		title: 'No conversations',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'Empty list of conversations', source: conversationList },
			{
				screen: 'Group chat the person is not a member of',
				source: 'src/components/groupChat/GroupChatNotMember.tsx'
			}
		]
	},
	{
		file: 'emptyStates/archive.json',
		title: 'Empty archive',
		fallback: 'last frame',
		usedOn: [{ screen: 'Empty archive', source: conversationList }]
	},
	{
		file: 'emptyStates/conversation_history.json',
		title: 'Nothing selected',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'No conversation selected', source: emptyPane },
			{
				screen: 'Counsellor overview, no conversation selected',
				source: dashboard
			},
			{
				screen: 'Empty list of activities next to the open pane',
				source: activities
			}
		]
	},
	{
		file: 'emptyStates/conversation_nothing_to_do.json',
		title: 'Nothing to do',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'All conversations done', source: emptyPane },
			{
				screen: 'Counsellor overview, all conversations done',
				source: dashboard
			},
			{ screen: 'No activities', source: activities }
		]
	},
	{
		file: 'emptyStates/search.json',
		title: 'Nothing found',
		fallback: 'last frame',
		usedOn: [
			{
				screen: 'Registration: no counselling centre found',
				source: 'src/components/registration/agencySelection/AgencySelectionResults.tsx'
			}
		]
	},
	{
		file: 'caseHandover/select_cases.json',
		title: 'Case handover: choose cases',
		fallback: 'last frame',
		usedOn: [
			{
				screen: 'Case handover search, first visit',
				source: searchHelp
			}
		]
	},
	{
		file: 'caseHandover/tip_several_cases.json',
		title: 'Case handover tip: several cases',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'Case handover search, later visits', source: searchHelp }
		]
	},
	{
		file: 'caseHandover/tip_all_of_person.json',
		title: 'Case handover tip: all cases of a person',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'Case handover search, later visits', source: searchHelp }
		]
	},
	{
		file: 'caseHandover/tip_circle_count.json',
		title: 'Case handover tip: number in the circle',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'Case handover search, later visits', source: searchHelp }
		]
	},
	{
		file: 'caseHandover/tip_mark_name.json',
		title: 'Case handover tip: mark a name',
		fallback: 'last frame',
		usedOn: [
			{ screen: 'Case handover search, later visits', source: searchHelp }
		]
	},
	{
		file: 'aiImageCheck/scan.json',
		title: 'AI image check running',
		fallback: 'frame in mid-sweep',
		loops: true,
		usedOn: [
			{
				screen: 'Chat: a picture is being checked',
				source: 'src/components/message/MessageAttachment.tsx'
			}
		]
	},
	{
		file: 'Matching-Animation.json',
		title: 'Matching',
		fallback: 'none',
		usedOn: []
	},
	{
		file: 'Matching-Animation.gif',
		title: 'Matching, as a GIF',
		fallback: 'none',
		usedOn: []
	}
];
