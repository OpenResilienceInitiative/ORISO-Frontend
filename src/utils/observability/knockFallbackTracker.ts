import { metrics, type Counter } from '@opentelemetry/api';

/**
 * B14 (Frank, 8 Dec 2026): a missed or declined call must never end in a
 * dead end, and a counsellor must not be rung again and again by retries.
 * Three OpenTelemetry counters to our self-hosted SigNoz collector via the
 * MeterProvider in `meterProvider.ts` (same contract as
 * `loginFailureTracker.ts`):
 *
 * - `call_fallback_offered{reason}`: the knock dialog first offers
 *   "Nachricht hinterlassen" for a knock (declined, unanswered, quiet).
 * - `call_fallback_chosen{reason}`: the person pressed it.
 *   chosen / offered = the share of unanswered or declined knocks that lead
 *   to a message (a proxy until the composer's send is counted too).
 * - `call_knock_ring{after_decline,audible}`: every new knock the
 *   counsellor's notice receives. After a decline it must stay silent:
 *   `after_decline=true,audible=true` should be 0, which is one audible
 *   ring per person per quiet window.
 *
 * Meter and counter names are a dashboard contract. Deliberately NOT
 * included, ever: user, account, session, room, knock or tenant ids, names
 * or any text. The attributes describe the flow, not a person (ADR-011).
 */
export type KnockFallbackReason = 'declined' | 'unanswered' | 'quiet';

const DESCRIPTIONS = {
	call_fallback_offered:
		'Knocks for which the dialog offered "leave a message", by reason',
	call_fallback_chosen:
		'Knocks for which the person chose "leave a message", by reason',
	call_knock_ring:
		'New knocks reaching a counsellor, by whether they follow a decline and whether they made a sound'
} as const;

type CounterName = keyof typeof DESCRIPTIONS;

const counters = new Map<CounterName, Counter>();

/**
 * Lazily resolved so the meter is created after `initMeterProvider()` ran;
 * a meter obtained at import time would keep the no-op provider.
 */
const counter = (name: CounterName): Counter => {
	let found = counters.get(name);
	if (!found) {
		found = metrics.getMeter('call-fallback').createCounter(name, {
			description: DESCRIPTIONS[name]
		});
		counters.set(name, found);
	}
	return found;
};

/** Best-effort: telemetry must never break a call or a knock. */
const count = (name: CounterName, attributes: Record<string, string>): void => {
	try {
		counter(name).add(1, attributes);
	} catch {
		/* telemetry is best-effort */
	}
};

export const recordKnockFallbackOffered = (reason: KnockFallbackReason) =>
	count('call_fallback_offered', { reason });

export const recordKnockFallbackChosen = (reason: KnockFallbackReason) =>
	count('call_fallback_chosen', { reason });

export const recordKnockRing = ({
	afterDecline,
	audible
}: {
	afterDecline: boolean;
	audible: boolean;
}) =>
	count('call_knock_ring', {
		after_decline: String(afterDecline),
		audible: String(audible)
	});

/** Test seam. */
export const resetKnockFallbackTrackerForTests = (): void => {
	counters.clear();
};
