/**
 * The one way the app reports a failed action: a pop-up on the snackbar
 * stack with a title, a short text and a close control, never a box in the
 * page and never a legacy notification toast. Errors stay until they are
 * dismissed (#2252, #2322).
 */
import * as React from 'react';
import { Box } from '@mui/material';
import type { TFunction } from 'i18next';
import { M3Snackbar, type M3SnackbarAction } from './M3Snackbar';
import type { SnackbarStackEntryInput } from './snackbarStack';

export const errorSnackbarEntry = ({
	id,
	title,
	text,
	action,
	t
}: {
	/** The same failure twice replaces the first pop-up instead of stacking. */
	id: string;
	/** Already translated. */
	title: string;
	/** Already translated. */
	text: string;
	action?: M3SnackbarAction;
	t: TFunction | ((key: string) => string);
}): SnackbarStackEntryInput => ({
	id,
	announcement: `${title}. ${text}`,
	dismissible: true,
	render: ({ dismiss }) => (
		<M3Snackbar
			placement="inline"
			role="alert"
			tone="error"
			testId={id}
			message={
				<>
					<Box
						component="strong"
						sx={{ display: 'block', fontWeight: 500 }}
					>
						{title}
					</Box>
					<Box component="span" sx={{ display: 'block' }}>
						{text}
					</Box>
				</>
			}
			action={action}
			onClose={dismiss}
			closeLabel={t('app.close')}
			sx={{ maxWidth: 'none' }}
		/>
	)
});
