import { CrossSigningKey } from 'matrix-js-sdk/lib/crypto-api';

/**
 * The short names test doubles use for public cross-signing key ids
 * (`public-master`, …). matrix-js-sdk 45 changed the enum values
 * (`master` -> `master_key`), so doubles map by enum, not by string.
 */
export const CROSS_SIGNING_NAME: Record<CrossSigningKey, string> = {
	[CrossSigningKey.Master]: 'master',
	[CrossSigningKey.SelfSigning]: 'self_signing',
	[CrossSigningKey.UserSigning]: 'user_signing'
};
