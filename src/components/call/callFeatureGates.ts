/**
 * Which kinds of call a tenant allows in a given kind of chat.
 *
 * This is the pair of nested ternaries `SessionMenu.tsx` grew for the header
 * call buttons, lifted out so the supervision side room asks the same
 * question instead of a second, subtly different one.
 *
 * The settings already carry a `…SupervisionChats…` flag per kind. In
 * `SessionMenu` the supervision branch is reached via `props.isSupervisor`,
 * i.e. by WHO is looking; for a side room it is reached by WHICH room is on
 * screen — the supervision room is a supervision chat for both of its
 * members. Passing the chat type in makes that difference explicit.
 *
 * Every flag defaults to `true` and only an explicit `false` switches a call
 * off — the legacy master `featureCallsEnabled` included.
 */
export type CallChatType = 'anonymous' | 'oneOnOne' | 'group' | 'supervision';

export interface CallFeatureSettings {
	featureCallsEnabled?: boolean;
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
}

export interface CallFeatureGates {
	audio: boolean;
	video: boolean;
}

const perChatType = (
	settings: CallFeatureSettings,
	chatType: CallChatType,
	keys: {
		anonymous: keyof CallFeatureSettings;
		oneOnOne: keyof CallFeatureSettings;
		group: keyof CallFeatureSettings;
		supervision: keyof CallFeatureSettings;
	}
) => settings[keys[chatType]] !== false;

export const resolveCallFeatureGates = (
	settings: CallFeatureSettings,
	chatType: CallChatType
): CallFeatureGates => {
	const callsOn = settings.featureCallsEnabled !== false;
	return {
		audio:
			callsOn &&
			settings.featureAudioCallsEnabled !== false &&
			perChatType(settings, chatType, {
				anonymous: 'featureAudioCallsAnonymousChatsEnabled',
				oneOnOne: 'featureAudioCallsOneOnOneChatsEnabled',
				group: 'featureAudioCallsGroupChatsEnabled',
				supervision: 'featureAudioCallsSupervisionChatsEnabled'
			}),
		video:
			callsOn &&
			settings.featureVideoCallsEnabled !== false &&
			perChatType(settings, chatType, {
				anonymous: 'featureVideoCallsAnonymousChatsEnabled',
				oneOnOne: 'featureVideoCallsOneOnOneChatsEnabled',
				group: 'featureVideoCallsGroupChatsEnabled',
				supervision: 'featureVideoCallsSupervisionChatsEnabled'
			})
	};
};

export const resolveSupervisionCallFeatureGates = (
	settings: CallFeatureSettings
): CallFeatureGates => resolveCallFeatureGates(settings, 'supervision');

/**
 * #2790: a call from a guest link (direct link, share link) is a 1:1 call,
 * and the server grants video only when the Träger allows video in 1:1 chats
 * (`MatrixRtcCallPolicyService`, token service `allowed_publish_sources`).
 * A video call there got a microphone-only grant, Element Call failed to
 * publish the camera and nobody heard anybody. Such a call starts as audio.
 * So does one while the Träger's settings are not loaded yet: video only
 * once they are known to allow it.
 */
export const guestLinkCallIsVideo = (
	requestedVideo: boolean,
	settings: CallFeatureSettings | null | undefined
): boolean =>
	requestedVideo &&
	settings != null &&
	resolveCallFeatureGates(settings, 'oneOnOne').video;
