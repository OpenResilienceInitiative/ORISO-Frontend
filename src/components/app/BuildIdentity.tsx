import * as React from 'react';
import { createPortal } from 'react-dom';
import {
	getBuildCommit,
	getPlatformVersion
} from '../../resources/scripts/runtimeConfig';
import { Text } from '../text/Text';

// A screen with a dedicated footer can supply a place for the build label.
const BuildIdentityOwnerContext = React.createContext<{
	setStageTarget: React.RefCallback<HTMLDivElement>;
} | null>(null);

export const useBuildIdentityOwner = () =>
	React.useContext(BuildIdentityOwnerContext);

/** Render the build label in the footer supplied by the active screen. */
export const AuthenticatedBuildIdentityBoundary = ({
	children
}: {
	children: React.ReactNode;
}) => {
	const [stageTarget, setStageTarget] = React.useState<HTMLDivElement | null>(
		null
	);
	const owner = React.useMemo(() => ({ setStageTarget }), []);
	return (
		<BuildIdentityOwnerContext.Provider value={owner}>
			{children}
			{stageTarget && createPortal(<BuildIdentity />, stageTarget)}
		</BuildIdentityOwnerContext.Provider>
	);
};

export const BuildIdentity = () => {
	const release = getPlatformVersion();
	const commit = getBuildCommit();
	if (!release && !commit) return null;
	return (
		<Text className="stageLayout__platformVersion" type="infoSmall">
			<span
				data-testid="build-identity"
				data-platform-version={release}
				data-build-commit={commit ?? ''}
			>
				{[release, commit?.slice(0, 7) ?? 'unknown']
					.filter(Boolean)
					.join(' - ')}
			</span>
		</Text>
	);
};
