import { useContext, useEffect, useState } from 'react';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import {
	AUTHORITIES,
	hasUserAuthority
} from '../../globalState/helpers/stateHelpers';

const CONSULTANT_ID =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One request per viewer and person until the next page load: a list shows the
// same face many times, and a withdrawn picture disappears on reload (#1049).
const pictures = new Map<string, Promise<string | null>>();

export const resetConsultantPictures = () => pictures.clear();
/** Resolves once every started lookup has its answer. */
export const settledConsultantPictures = () => Promise.all(pictures.values());

/** Object URL of the counsellor's picture, or null to keep the avatar. */
export const useConsultantPicture = (
	consultantId: string | null | undefined
): string | null => {
	const userData = useContext(UserDataContext)?.userData;
	const viewer = userData?.userId;
	const asStaff = userData
		? hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
		: false;
	const key =
		viewer && consultantId && CONSULTANT_ID.test(consultantId)
			? `${viewer}:${consultantId}`
			: null;
	const [picture, setPicture] = useState<{
		key: string;
		url: string | null;
	} | null>(null);

	useEffect(() => {
		if (!key || !consultantId) return undefined;
		let canceled = false;
		let request = pictures.get(key);
		if (!request) {
			// Loaded on demand: the avatar is imported by node-only tests, where
			// the endpoint table (which reads `window`) must not be evaluated.
			request = import('../../api/apiGetConsultantPicture')
				.then((api) =>
					api.apiGetConsultantPicture(consultantId, asStaff)
				)
				.then((blob) => URL.createObjectURL(blob))
				.catch(() => null);
			pictures.set(key, request);
		}
		request.then((url) => {
			if (!canceled) setPicture({ key, url });
		});
		return () => {
			canceled = true;
		};
	}, [asStaff, consultantId, key]);

	// Never show the previous person's picture while the next one loads.
	return picture && picture.key === key ? picture.url : null;
};
