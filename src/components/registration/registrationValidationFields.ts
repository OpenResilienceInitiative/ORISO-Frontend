export type RegistrationStepFields = {
	mandatoryFields?: string[];
};

const REGISTRATION_FIELD_TO_VALIDATION_KEY: Record<string, string> = {
	mainTopic: 'mainTopicId',
	agency: 'agencyId'
};

export const toRegistrationValidationField = (field: string): string =>
	REGISTRATION_FIELD_TO_VALIDATION_KEY[field] ?? field;

/**
 * A journey's check-in may ask no postcode (ADR-040 decision 9): then only a step that asks it
 * makes it a field to check.
 */
export const getRegistrationValidationFields = (
	availableSteps: RegistrationStepFields[],
	{ postcodeAlways = true }: { postcodeAlways?: boolean } = {}
): string[] => {
	const fields = new Set([
		'mainTopicId',
		'agencyId',
		...(postcodeAlways ? ['zipcode'] : []),
		'username',
		'password'
	]);

	availableSteps.forEach((step) => {
		step.mandatoryFields?.forEach((field) =>
			fields.add(toRegistrationValidationField(field))
		);
	});

	return [...fields];
};
