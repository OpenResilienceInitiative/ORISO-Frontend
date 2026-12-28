import { OverlayItem, OVERLAY_FUNCTIONS } from '../overlay/Overlay';
import { BUTTON_TYPES } from '../button/Button';
import { ReactComponent as CheckIllustration } from '../../resources/img/illustrations/check.svg';
import { ReactComponent as XIllustration } from '../../resources/img/illustrations/x.svg';
import { ReactComponent as ErrorBubbleIllustration } from '../../resources/img/illustrations/error-bubble.svg';

export const stopGroupChatSecurityOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'groupChat.stopChat.securityOverlay.headline',
	copy: '',
	buttonSet: [
		{
			label: 'groupChat.stopChat.securityOverlay.button1Label',
			function: OVERLAY_FUNCTIONS.STOP_GROUP_CHAT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'groupChat.stopChat.securityOverlay.button2Label',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const stopGroupChatSuccessOverlayItem: OverlayItem = {
	svg: CheckIllustration,
	headline: 'groupChat.stopChat.successOverlay.headline',
	buttonSet: [
		{
			label: 'groupChat.stopChat.successOverlay.button1Label',
			function: OVERLAY_FUNCTIONS.REDIRECT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'groupChat.stopChat.successOverlay.button2Label',
			function: OVERLAY_FUNCTIONS.LOGOUT,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const finishAnonymousChatSecurityOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'sessionHeader.anonymous.endChat.confirm.headline',
	copy: 'sessionHeader.anonymous.endChat.confirm.copy',
	buttonSet: [
		{
			label: 'sessionHeader.anonymous.endChat.confirm.buttonConfirm',
			function: OVERLAY_FUNCTIONS.FINISH_ANONYMOUS_CHAT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'sessionHeader.anonymous.endChat.confirm.buttonCancel',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const finishAnonymousChatSuccessOverlayItem: OverlayItem = {
	svg: CheckIllustration,
	headline: 'sessionHeader.anonymous.endChat.success.headline',
	copy: 'sessionHeader.anonymous.endChat.success.copy',
	buttonSet: [
		{
			label: 'sessionHeader.anonymous.endChat.success.buttonClose',
			function: OVERLAY_FUNCTIONS.REDIRECT,
			type: BUTTON_TYPES.PRIMARY
		}
	]
};

export const finishAnonymousChatErrorOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'sessionHeader.anonymous.endChat.error.headline',
	copy: 'sessionHeader.anonymous.endChat.error.copy',
	buttonSet: [
		{
			label: 'sessionHeader.anonymous.endChat.error.buttonClose',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.PRIMARY
		}
	]
};

export const finishAnonymousChatConsultantSecurityOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'sessionHeader.anonymous.endChat.consultant.confirm.headline',
	copy: 'sessionHeader.anonymous.endChat.consultant.confirm.copy',
	buttonSet: [
		{
			label: 'sessionHeader.anonymous.endChat.consultant.confirm.buttonConfirm',
			function: OVERLAY_FUNCTIONS.FINISH_ANONYMOUS_CHAT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'sessionHeader.anonymous.endChat.confirm.buttonCancel',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const finishAnonymousChatConsultantSuccessOverlayItem: OverlayItem = {
	svg: CheckIllustration,
	headline: 'sessionHeader.anonymous.endChat.consultant.success.headline',
	copy: 'sessionHeader.anonymous.endChat.consultant.success.copy',
	buttonSet: [
		{
			label: 'sessionHeader.anonymous.endChat.consultant.success.buttonClose',
			function: OVERLAY_FUNCTIONS.REDIRECT,
			type: BUTTON_TYPES.PRIMARY
		}
	]
};

export const groupChatErrorOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'groupChat.createError.overlay.headline',
	buttonSet: [
		{
			label: 'groupChat.createError.overlay.buttonLabel',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.PRIMARY
		}
	]
};

export const leaveGroupChatSecurityOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'groupChat.leaveChat.securityOverlay.headline',
	buttonSet: [
		{
			label: 'groupChat.leaveChat.securityOverlay.button1Label',
			function: OVERLAY_FUNCTIONS.LEAVE_GROUP_CHAT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'groupChat.leaveChat.securityOverlay.button2Label',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const leaveGroupChatSuccessOverlayItem: OverlayItem = {
	svg: CheckIllustration,
	headline: 'groupChat.leaveChat.successOverlay.headline',
	buttonSet: [
		{
			label: 'groupChat.leaveChat.successOverlay.button1Label',
			function: OVERLAY_FUNCTIONS.REDIRECT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'groupChat.leaveChat.successOverlay.button2Label',
			function: OVERLAY_FUNCTIONS.LOGOUT,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const archiveSessionSuccessOverlayItem: OverlayItem = {
	svg: CheckIllustration,
	illustrationBackground: 'info',
	copy: 'archive.overlay.session.success.copy',
	buttonSet: [
		{
			label: 'archive.overlay.session.success.button',
			function: OVERLAY_FUNCTIONS.ARCHIVE,
			type: BUTTON_TYPES.AUTO_CLOSE
		}
	]
};

/** #3099: action name of the "archive this running live chat" confirmation. */
export const ARCHIVE_RUNNING_LIVE_CHAT = 'ARCHIVE_RUNNING_LIVE_CHAT';

/** #3099: archiving a running live chat ends it for the guest, so it asks. */
export const archiveLiveChatConfirmOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'chatFlyout.archive',
	copy: 'chatFlyout.archiveLiveChatDescription',
	buttonSet: [
		{
			label: 'chatFlyout.archive',
			function: ARCHIVE_RUNNING_LIVE_CHAT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'app.cancel',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const videoCallErrorOverlayItem: OverlayItem = {
	svg: ErrorBubbleIllustration,
	headline: 'videoCall.overlay.unsupported.headline',
	copy: `videoCall.overlay.unsupported.copy`,
	showCloseButton: true,
	illustrationStyle: 'large',
	buttonSet: [
		{
			label: 'videoCall.overlay.unsupported.button.manual',
			function: 'GOTO_MANUAL',
			type: BUTTON_TYPES.PRIMARY
		}
	]
};

/** FE#1876: the asker confirms ending the newer same-topic conversation. */
export const endTopicDuplicateConfirmOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'furtherCounselling.duplicate.confirm.headline',
	copy: 'furtherCounselling.duplicate.confirm.copy',
	buttonSet: [
		{
			label: 'furtherCounselling.duplicate.confirm.confirm',
			function: 'END_TOPIC_DUPLICATE',
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'furtherCounselling.duplicate.confirm.cancel',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};

export const endTopicDuplicateErrorOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'error',
	headline: 'furtherCounselling.duplicate.error',
	buttonSet: [
		{
			label: 'app.close',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.PRIMARY
		}
	]
};

/** FE#2491: action name of the team-chat switch-off confirmation. */
export const SWITCH_OFF_TEAM_CHAT = 'SWITCH_OFF_TEAM_CHAT';

/**
 * FE#2491: switching the team chat off asks first, like removing a
 * supervisor does. It can be switched on again, so the tone stays neutral.
 */
export const teamChatSwitchOffConfirmOverlayItem: OverlayItem = {
	svg: XIllustration,
	illustrationBackground: 'neutral',
	headline: 'teamDiscussion.switchOff.confirm.headline',
	copy: 'teamDiscussion.switchOff.confirm.copy',
	buttonSet: [
		{
			label: 'teamDiscussion.switchOff.confirm.confirm',
			function: SWITCH_OFF_TEAM_CHAT,
			type: BUTTON_TYPES.PRIMARY
		},
		{
			label: 'teamDiscussion.switchOff.confirm.cancel',
			function: OVERLAY_FUNCTIONS.CLOSE,
			type: BUTTON_TYPES.SECONDARY
		}
	]
};
