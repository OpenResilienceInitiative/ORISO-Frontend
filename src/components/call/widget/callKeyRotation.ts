import { apiServerSettings } from '../../../api/apiServerSettings';
import { appConfig } from '../../../utils/appConfig';

/** A slow settings service must not delay the call. */
const SETTINGS_TIMEOUT_MS = 2000;

/**
 * FE#3128: when the call changes its encryption keys. The platform admin's
 * choice applies to every call started after it, so it is read again here and
 * not only when the app loaded. Element Call owns the defaults: whatever is not
 * set is left off its address.
 */
export const callKeyRotationParams = async (): Promise<
	Record<string, string>
> => {
	let rotation: unknown = appConfig?.callKeyRotation;
	let joinLimit: unknown = appConfig?.callKeyRotationJoinLimit;

	if (appConfig?.useApiClusterSettings) {
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			const current: any = await Promise.race([
				apiServerSettings(),
				new Promise((resolve) => {
					timer = setTimeout(resolve, SETTINGS_TIMEOUT_MS);
				})
			]);
			rotation = current?.callKeyRotation?.value ?? rotation;
			joinLimit = current?.callKeyRotationJoinLimit?.value ?? joinLimit;
		} catch {
			// The values from the app's start still apply.
		} finally {
			clearTimeout(timer);
		}
	}

	const params: Record<string, string> = {};
	if (rotation) params.orisoKeyRotation = String(rotation);
	if (Number(joinLimit) > 0) {
		params.orisoKeyRotationJoinLimit = String(joinLimit);
	}
	return params;
};
