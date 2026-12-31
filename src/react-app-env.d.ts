/// <reference types="node" />
/// <reference types="react" />
/// <reference types="react-dom" />

declare namespace NodeJS {
	interface ProcessEnv {
		readonly REACT_APP_BUILD_COMMIT?: string;
		readonly NODE_ENV: 'development' | 'production' | 'test';
		readonly PUBLIC_URL: string;
		readonly REACT_APP_API_URL?: string;
		readonly VITE_API_URL?: string;
		readonly REACT_APP_USER_SERVICE_ORIGIN?: string;
		readonly REACT_APP_TENANT_SERVICE_ORIGIN?: string;
		readonly REACT_APP_LOCAL_TENANT_ID?: string;
		readonly REACT_APP_AGENCY_SERVICE_ORIGIN?: string;
		readonly REACT_APP_CONSULTING_TYPE_SERVICE_ORIGIN?: string;
		readonly REACT_APP_KEYCLOAK_ORIGIN?: string;
		readonly REACT_APP_PLATFORM_VERSION?: string;
		readonly VITE_PLATFORM_VERSION?: string;
		readonly REACT_APP_DISABLE_LIVE_WEBSOCKET?: string;
	}
}

declare module '*.avif' {
	const src: string;
	export default src;
}

declare module '*.bmp' {
	const src: string;
	export default src;
}

declare module '*.gif' {
	const src: string;
	export default src;
}

declare module '*.jpg' {
	const src: string;
	export default src;
}

declare module '*.jpeg' {
	const src: string;
	export default src;
}

declare module '*.mp3' {
	const src: string;
	export default src;
}

declare module '*.png' {
	const src: string;
	export default src;
}

declare module '*.webp' {
	const src: string;
	export default src;
}

declare module '*.svg' {
	import * as React from 'react';

	export const ReactComponent: React.FunctionComponent<
		React.SVGProps<SVGSVGElement> & { title?: string }
	>;

	const src: string;
	export default src;
}

declare module '*.module.css' {
	const classes: { readonly [key: string]: string };
	export default classes;
}

declare module '*.module.scss' {
	const classes: { readonly [key: string]: string };
	export default classes;
}

declare module '*.module.sass' {
	const classes: { readonly [key: string]: string };
	export default classes;
}

declare module '*.css';
declare module '*.scss';
