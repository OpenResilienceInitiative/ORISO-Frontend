/**
 * Exact first-party contract shared with ORISO-ElementCall.
 *
 * The iframe acts as the logged-in Matrix user, so this list intentionally
 * excludes room administration, general chat events and legacy 1:1 signalling.
 */
export const ALLOWED_ROOM_EVENT_TYPES: ReadonlySet<string> = new Set([
	'io.element.call.encryption_keys',
	'org.matrix.msc4075.rtc.notification',
	'm.reaction',
	'io.element.call.reaction'
]);

/**
 * Timeline events the widget may READ but not send.
 *
 * Split from the set above for one event. Identity travels as an encrypted
 * timeline event rather than as room state, because room state is not
 * encrypted and an identity in state is a record the homeserver can read —
 * on this platform, which advice seeker chose which animal. The widget has to
 * receive it to draw anybody, and must not be able to send it: a widget that
 * could write these could write somebody else's, and the whole rule of the
 * design is that the call does not decide who anyone is.
 */
export const ALLOWED_RECEIVE_ROOM_EVENT_TYPES: ReadonlySet<string> = new Set([
	...ALLOWED_ROOM_EVENT_TYPES,
	'org.oriso.call.identity'
]);

export const ALLOWED_SEND_STATE_EVENT_TYPES: ReadonlySet<string> = new Set([
	'org.matrix.msc3401.call.member'
]);

// create/name/member are read-only boot metadata for createRoomWidgetClient.
// OrisoWidgetDriver still confines every state read to its single call room.
export const ALLOWED_RECEIVE_STATE_EVENT_TYPES: ReadonlySet<string> = new Set([
	...ALLOWED_SEND_STATE_EVENT_TYPES,
	'm.room.create',
	'm.room.name',
	'm.room.member',
	'm.room.encryption'
]);

export const ALLOWED_TO_DEVICE_EVENT_TYPES: ReadonlySet<string> = new Set([
	'io.element.call.encryption_keys'
]);

const ALLOWED_PLAIN_CAPABILITIES: ReadonlySet<string> = new Set([
	'org.matrix.msc4157.send.delayed_event',
	'org.matrix.msc4157.update_delayed_event',
	// MSC4039: lets the widget ask us to fetch media it cannot fetch itself,
	// because it holds no access token. Granting the capability does not grant
	// access to arbitrary media — `OrisoWidgetDriver.downloadFile` confines
	// every request to avatars of the active call room. Note we deliberately do
	// NOT allow `org.matrix.msc4039.upload_file`: a call widget has no reason
	// to put anything into the media repository.
	'org.matrix.msc4039.download_file'
]);

const SEND_ROOM_EVENT_PREFIX = 'org.matrix.msc2762.send.event:';
const RECEIVE_ROOM_EVENT_PREFIX = 'org.matrix.msc2762.receive.event:';
const ROOM_TIMELINE_PREFIX = 'org.matrix.msc2762.timeline:';
const SEND_STATE_EVENT_PREFIX = 'org.matrix.msc2762.send.state_event:';
const RECEIVE_STATE_EVENT_PREFIX = 'org.matrix.msc2762.receive.state_event:';
const TO_DEVICE_PREFIXES = [
	'org.matrix.msc3819.send.to_device:',
	'org.matrix.msc3819.receive.to_device:'
];

/**
 * A state-event capability may be scoped to a state key with `#`, e.g.
 * `...send.state_event:m.call.member#@a:hs_DEVICE_m.call`. Strip it — we
 * validate the event type, the widget API enforces the state key itself.
 */
const eventTypeFromCapability = (
	capability: string,
	prefix: string
): string => {
	const rest = capability.slice(prefix.length);
	const hashIndex = rest.indexOf('#');
	return hashIndex === -1 ? rest : rest.slice(0, hashIndex);
};

const stateKeyFromCapability = (
	capability: string,
	prefix: string
): string | null => {
	const rest = capability.slice(prefix.length);
	const hashIndex = rest.indexOf('#');
	return hashIndex === -1 ? null : rest.slice(hashIndex + 1);
};

const matchPrefix = (
	capability: string,
	prefixes: ReadonlyArray<string>
): string | null =>
	prefixes.find((prefix) => capability.startsWith(prefix)) ?? null;

/**
 * True when the capability is one we are willing to grant an embedded call
 * widget.
 *
 * MSC4407 sticky events (`org.matrix.msc4407.send/receive.sticky_event`) stay
 * denied: the host reads call membership only from `call.member` STATE
 * (`matrixRtcActiveMembership.ts`), which ignores sticky
 * `org.matrix.msc4143.rtc.member` events. Granting sticky events would let
 * the widget announce members the host's checks cannot see.
 *
 * Anything unknown is denied — silently ignoring an unexpected request is
 * safer than granting it, and Element Call degrades visibly rather than doing
 * something unauthorised.
 */
export const isAllowedWidgetCapability = (
	capability: string,
	userId: string,
	deviceId: string,
	roomId: string
): boolean => {
	if (ALLOWED_PLAIN_CAPABILITIES.has(capability)) return true;
	if (capability.startsWith(ROOM_TIMELINE_PREFIX)) {
		return capability === `${ROOM_TIMELINE_PREFIX}${roomId}`;
	}

	// Send and receive are checked against different sets, as for state below:
	// the widget reads identities and must not write one.
	if (capability.startsWith(SEND_ROOM_EVENT_PREFIX)) {
		return ALLOWED_ROOM_EVENT_TYPES.has(
			eventTypeFromCapability(capability, SEND_ROOM_EVENT_PREFIX)
		);
	}
	if (capability.startsWith(RECEIVE_ROOM_EVENT_PREFIX)) {
		return ALLOWED_RECEIVE_ROOM_EVENT_TYPES.has(
			eventTypeFromCapability(capability, RECEIVE_ROOM_EVENT_PREFIX)
		);
	}

	// Send and receive are checked against different sets: the widget may read
	// room metadata but must not write it.
	if (capability.startsWith(SEND_STATE_EVENT_PREFIX)) {
		const eventType = eventTypeFromCapability(
			capability,
			SEND_STATE_EVENT_PREFIX
		);
		const stateKey = stateKeyFromCapability(
			capability,
			SEND_STATE_EVENT_PREFIX
		);
		return (
			ALLOWED_SEND_STATE_EVENT_TYPES.has(eventType) &&
			stateKey !== null &&
			new Set([
				userId,
				`_${userId}_${deviceId}_m.call`,
				`${userId}_${deviceId}_m.call`
			]).has(stateKey)
		);
	}
	if (capability.startsWith(RECEIVE_STATE_EVENT_PREFIX)) {
		return ALLOWED_RECEIVE_STATE_EVENT_TYPES.has(
			eventTypeFromCapability(capability, RECEIVE_STATE_EVENT_PREFIX)
		);
	}

	const toDevicePrefix = matchPrefix(capability, TO_DEVICE_PREFIXES);
	if (toDevicePrefix) {
		return ALLOWED_TO_DEVICE_EVENT_TYPES.has(
			eventTypeFromCapability(capability, toDevicePrefix)
		);
	}

	return false;
};
