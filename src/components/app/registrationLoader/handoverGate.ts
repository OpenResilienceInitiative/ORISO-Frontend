/**
 * The state of the gate that stands between "registered" and "writing".
 *
 * Frank, 2026-08-06: the button is only clickable once everything behind it has
 * loaded, because the click lands the user in the message field ready to type.
 * Bot detection (Altcha) and a queue for server overload will hang off the same
 * button, so they are modelled here rather than bolted on later.
 */
export type HandoverGateState =
	/** App bootstrap in flight: user data, consulting types, Matrix session. */
	| 'preparing'
	| 'incomplete'
	| 'waiting'
	| 'retry'
	/** Reserved: Altcha or an equivalent human check is running. */
	| 'verifying'
	/** Reserved: the backend is at capacity and holding the user in a queue. */
	| 'queued'
	/** Everything behind the button is loaded. */
	| 'ready'
	/** Taking longer than expected — the button opens as an escape hatch. */
	| 'slow'
	/** The user clicked; the handover is running. */
	| 'entering';

export const GATE_IS_OPEN: Record<HandoverGateState, boolean> = {
	incomplete: false,
	waiting: false,
	retry: true,
	preparing: false,
	verifying: false,
	queued: false,
	ready: true,
	slow: true,
	entering: false
};

/** i18n key for the status line inside the button, per state. */
export const GATE_STATUS_KEY: Record<HandoverGateState, string> = {
	incomplete: 'registration.handover.status.incomplete',
	waiting: 'registration.handover.status.waiting',
	retry: 'registration.handover.status.retry',
	preparing: 'registration.handover.status.preparing',
	verifying: 'registration.handover.status.verifying',
	queued: 'registration.handover.status.queued',
	ready: 'registration.handover.status.ready',
	slow: 'registration.handover.status.slow',
	entering: 'registration.handover.status.entering'
};
