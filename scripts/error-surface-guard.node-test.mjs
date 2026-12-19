import assert from 'node:assert/strict';
import test from 'node:test';
import {
	RULES,
	newFindings,
	readBaseline,
	scan
} from './error-surface-guard.mjs';

const hits = (rule, source) => source.match(RULES[rule].pattern)?.length ?? 0;

test('the scan recognises each legacy error design', () => {
	assert.equal(
		hits(
			'legacy-error-toast',
			'addNotification({ notificationType: NOTIFICATION_TYPE_ERROR })'
		),
		1
	);
	assert.equal(hits('legacy-error-toast', "notificationType: 'error',"), 1);
	assert.equal(
		hits(
			'filled-error-glyph',
			"import { ReactComponent as ErrorIcon } from '../../resources/img/icons/x.svg';"
		),
		1
	);
	assert.equal(
		hits(
			'filled-error-glyph',
			"import ErrorIcon from '@mui/icons-material/Error';"
		),
		1
	);
	assert.equal(
		hits(
			'filled-error-glyph',
			"import X from '@mui/icons-material/HighlightOff';"
		),
		1
	);
	assert.equal(hits('adhoc-error-box', '<Alert severity="error">'), 1);
	assert.equal(hits('adhoc-error-box', "<Alert severity={'error'}>"), 1);
});

test('the error pop-up and a close icon are not flagged', () => {
	assert.equal(
		hits(
			'filled-error-glyph',
			"import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';"
		),
		0
	);
	assert.equal(
		hits(
			'filled-error-glyph',
			"import { ReactComponent as CloseIcon } from '../../resources/img/icons/x.svg';"
		),
		0
	);
	assert.equal(
		hits(
			'legacy-error-toast',
			'notificationType: NOTIFICATION_TYPE_SUCCESS'
		),
		0
	);
	assert.equal(hits('adhoc-error-box', '<Alert severity="info">'), 0);
});

test('a new use is reported, an existing one is not', () => {
	const baseline = { 'src/a.tsx': { 'legacy-error-toast': 1 } };
	assert.deepEqual(
		newFindings({ 'src/a.tsx': { 'legacy-error-toast': 1 } }, baseline),
		[]
	);
	assert.equal(
		newFindings({ 'src/a.tsx': { 'legacy-error-toast': 2 } }, baseline)
			.length,
		1
	);
	assert.equal(
		newFindings({ 'src/b.tsx': { 'adhoc-error-box': 1 } }, baseline).length,
		1
	);
});

test('no Frontend file adds a legacy or ad-hoc error design', () => {
	assert.deepEqual(newFindings(scan(), readBaseline()), []);
});
