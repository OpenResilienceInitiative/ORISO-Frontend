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

/** "<platform version> - <short commit>", the text every build label shows. */
export const formatBuildIdentity = (
	release: string,
	commit: string | undefined
): string =>
	[release, commit?.slice(0, 7) ?? 'unknown'].filter(Boolean).join(' - ');

/**
 * The build label itself, without a frame. The navigation shows it below
 * "Abmelden" after login, so a screenshot names its build (ORISO-Frontend#3023).
 * The version comes from env.js, written when the container starts; the commit
 * is fixed in the bundle at build time.
 */
export const BuildIdentityLabel = ({
	className,
	testId = 'build-identity'
}: {
	className?: string;
	/** The navigation copy has its own id, so a screen's label stays unique. */
	testId?: string;
}) => {
	const release = getPlatformVersion();
	const commit = getBuildCommit();
	if (!release && !commit) return null;
	return (
		<span
			className={className}
			data-testid={testId}
			data-platform-version={release}
			data-build-commit={commit ?? ''}
		>
			{formatBuildIdentity(release, commit)}
		</span>
	);
};

export const BuildIdentity = () => {
	if (!getPlatformVersion() && !getBuildCommit()) return null;
	return (
		<Text className="stageLayout__platformVersion" type="infoSmall">
			<BuildIdentityLabel />
		</Text>
	);
};
