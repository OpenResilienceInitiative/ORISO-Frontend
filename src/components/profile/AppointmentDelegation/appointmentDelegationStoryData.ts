import type { OrisoPersonOption } from '../../form/OrisoPersonSelect';
import { SPRINGFIELD_COLLEAGUES } from '../../form/personSelectStoryData';
import type { AppointmentDelegationCentre } from './appointmentDelegationModel';

/**
 * #2712's example: Marge drops out, Herb takes her appointments. The viewer
 * is Marge (marge.simpson, Beratungsstelle Nord), so she is not in her own
 * list. The second line keeps only the username: the centre is the section.
 */
const colleaguesOf = (centre: string): OrisoPersonOption[] =>
	SPRINGFIELD_COLLEAGUES.filter(
		(person) =>
			person.secondary?.endsWith(centre) &&
			!person.secondary.startsWith('marge.simpson')
	).map(({ disabled: _disabled, ...person }) => ({
		...person,
		secondary: person.secondary?.split(' · ')[0]
	}));

const HERB: OrisoPersonOption = {
	id: 'u-herb',
	name: 'Herb Powell',
	secondary: 'herb.powell'
};

export const CENTRE_NORD: AppointmentDelegationCentre = {
	id: 'agency-nord',
	name: 'Beratungsstelle Nord',
	colleagues: [...colleaguesOf('Beratungsstelle Nord'), HERB].sort((a, b) =>
		a.name.localeCompare(b.name, 'de')
	)
};

export const CENTRE_SUED: AppointmentDelegationCentre = {
	id: 'agency-sued',
	name: 'Beratungsstelle Süd',
	colleagues: colleaguesOf('Beratungsstelle Süd')
};
