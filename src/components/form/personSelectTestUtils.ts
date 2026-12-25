import { fireEvent, screen } from '@testing-library/react';

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Picks a person in an `OrisoPersonSelect` the way a user does: open the
 * combobox named `label`, then click the row whose name starts with `name`
 * (a row's accessible name also carries its second line).
 */
export const choosePerson = (label: string, name: string) => {
	fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
	fireEvent.click(
		screen.getByRole('option', {
			name: new RegExp(`^${escapeRegExp(name)}`)
		})
	);
};
