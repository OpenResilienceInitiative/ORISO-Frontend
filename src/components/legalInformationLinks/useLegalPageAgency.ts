import { useLocation } from 'react-router-dom';
import { useDepartmentLegal } from '../../api/useDepartmentLegal';
import type { LegalLinkKind } from '../legalLinks/useLegalLinkContent';
import type { LegalPageAgencyText } from '../legalPageWrapper/LegalPageWrapper';

const positiveId = (value: string | null): number | null => {
	if (!value || !/^\d+$/.test(value)) {
		return null;
	}
	const id = Number(value);
	return Number.isSafeInteger(id) && id > 0 ? id : null;
};

/**
 * Reads the Beratungsstelle a public legal page was deep-linked to
 * (`/impressum?agencyId=12&topicId=3`, e.g. from a notification mail) and loads
 * its published text. `null` when the link names none — the page then shows
 * the platform text alone.
 */
export const useLegalPageAgency = (
	kind: LegalLinkKind
): LegalPageAgencyText | null => {
	const { search } = useLocation();
	const params = new URLSearchParams(search);
	const agencyId = positiveId(params.get('agencyId'));
	const topicId = positiveId(params.get('topicId'));
	const requested = agencyId != null && topicId != null;

	const { data, loading, error } = useDepartmentLegal(
		requested ? agencyId : null,
		requested ? topicId : null,
		{ enabled: requested }
	);

	if (!requested) {
		return null;
	}
	const text = kind === 'privacy' ? data?.dpp : data?.imprint;
	return {
		content: text?.content ?? null,
		// Passed through as it comes: the cached department-legal lookup
		// resolves to `null` (never throws) for a 404 and for a failed request,
		// so "no data, no error, not loading" means "nothing published".
		loading,
		unavailable: !!error
	};
};
