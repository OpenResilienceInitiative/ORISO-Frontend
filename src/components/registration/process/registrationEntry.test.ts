import { describe, expect, it } from 'vite-plus/test';
import { registrationEntry } from './registrationEntry';

describe('registrationEntry', () => {
	it('names the link slug before a centre the link preselects', () => {
		expect(
			registrationEntry('?link=sucht&aid=12', { agencyId: 12 })
		).toEqual({ slug: 'sucht' });
	});

	it('names a centre preselected by aid or by a counsellor link', () => {
		expect(registrationEntry('?aid=12&tid=3', {})).toEqual({ aid: 12 });
		expect(
			registrationEntry('?cid=abc', {
				agencyId: 5,
				viaConsultantLink: true
			})
		).toEqual({ aid: 5 });
	});

	it('names nothing for a centre chosen in the registration', () => {
		expect(registrationEntry('?tid=3', { agencyId: 5 })).toBeNull();
	});
});
