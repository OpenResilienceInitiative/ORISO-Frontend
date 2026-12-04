/**
 * Global do-not-disturb (decided 2026-07-18): the counsellor mutes all
 * announcements for a chosen duration; it auto-reverts. Pure, time-injectable
 * option → ISO-timestamp mapping so the control stays testable.
 */
export type DndOption = 'off' | '1h' | '8h' | 'tomorrow';

export const DND_OPTIONS: ReadonlyArray<DndOption> = [
	'off',
	'1h',
	'8h',
	'tomorrow'
];

/**
 * Resolves a chosen option to the ISO timestamp DND should last until, or null
 * for "off". "tomorrow" means the next day at 08:00 local time.
 */
export const computeDndUntil = (
	option: DndOption,
	now: Date = new Date()
): string | null => {
	switch (option) {
		case '1h':
			return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
		case '8h':
			return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString();
		case 'tomorrow': {
			const tomorrow = new Date(now);
			tomorrow.setDate(tomorrow.getDate() + 1);
			tomorrow.setHours(8, 0, 0, 0);
			return tomorrow.toISOString();
		}
		case 'off':
		default:
			return null;
	}
};

/** The option picked on this device, kept with the end time it produced. */
export interface DndChoice {
	option: DndOption;
	until: string | null;
}

/**
 * W11 / L-W1: which option shows as chosen. Only the end time is stored
 * (cross-device), so the option picked on this device wins while its end time
 * still matches; otherwise "until tomorrow morning" is recognised by its 08:00
 * end and any other end time maps to the duration that still covers it.
 */
export const selectedDndOption = (
	dndUntil: string | null,
	now: Date = new Date(),
	choice?: DndChoice | null
): DndOption => {
	const until = dndUntil ? new Date(dndUntil) : null;
	if (!until || Number.isNaN(until.getTime()) || until <= now) return 'off';
	if (choice && choice.until === dndUntil) return choice.option;
	if (
		until.getHours() === 8 &&
		until.getMinutes() === 0 &&
		until.toDateString() !== now.toDateString()
	) {
		return 'tomorrow';
	}
	return until.getTime() - now.getTime() <= 60 * 60 * 1000 ? '1h' : '8h';
};
