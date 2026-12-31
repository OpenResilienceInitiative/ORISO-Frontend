import { apiGetAgenciesByIds } from '../../api/apiGetAgenciesByIds';
import type { TenantDataSettingsInterface } from '../../globalState/interfaces/TenantDataInterface';
import { getMediaScannerAiUrl } from '../../resources/scripts/runtimeConfig';
import { resolveConversationFeatureSettings } from '../../utils/conversationFeatureSettings';
import { hasMediaAiScanFeature } from '../../utils/mediaUploadHelpers';
import type { ForwardTarget } from './forwardRules';

/**
 * #2976: the forward targets where a picture goes to the AI image check, read
 * from each target's own Beratungsstelle — the open chat's settings say
 * nothing about them. A target whose switch cannot be read counts as on.
 */
export const targetsWithAiImageCheck = async (
	targets: ForwardTarget[],
	tenant: Partial<TenantDataSettingsInterface> | undefined
): Promise<ForwardTarget[]> => {
	if (
		!getMediaScannerAiUrl() &&
		!hasMediaAiScanFeature(
			resolveConversationFeatureSettings(tenant),
			'group'
		)
	) {
		return [];
	}
	const agencyIds = [
		...new Set(targets.flatMap(({ agencyId }) => agencyId ?? []))
	];
	const agencies = await apiGetAgenciesByIds(agencyIds).catch(() => []);
	return targets.filter(({ agencyId }) => {
		const settings = agencies.find(({ id }) => id === agencyId)?.settings;
		return (
			!settings ||
			hasMediaAiScanFeature(
				resolveConversationFeatureSettings(tenant, settings),
				'group'
			)
		);
	});
};
