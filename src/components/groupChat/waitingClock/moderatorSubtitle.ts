/** What the moderator of a group starts from its waiting room. */
export type ModeratorCallKind = 'video' | 'audio';

/**
 * The waiting room's line for the moderator, under
 * `groupChat.join.waitingArea.countdown`. An audio or video circle's room
 * starts the call ("Video-Call starten" / "Audio-Call starten"), not the
 * chat, so it must not say "Sie können den Chat starten". A text circle
 * keeps "Chat starten" and its line.
 */
export const moderatorSubtitleKey = (
	callKind?: ModeratorCallKind
): 'moderatorSubtitle' | 'moderatorSubtitleVideo' | 'moderatorSubtitleAudio' =>
	callKind === 'video'
		? 'moderatorSubtitleVideo'
		: callKind === 'audio'
			? 'moderatorSubtitleAudio'
			: 'moderatorSubtitle';
