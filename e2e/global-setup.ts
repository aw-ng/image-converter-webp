import { request, type FullConfig } from '@playwright/test';
import { RequestUtils } from '@wordpress/e2e-test-utils-playwright';

import { Icfw } from './utils/icfw';

/**
 * Log in once, store the admin session for every spec, and put the site in a
 * known state: plugin active, default plugin options, no media, no logs.
 */
async function globalSetup( config: FullConfig ) {
	const { baseURL, storageState } = config.projects[ 0 ].use;
	const storageStatePath = typeof storageState === 'string' ? storageState : undefined;

	const requestContext = await request.newContext( { baseURL } );
	const requestUtils = new RequestUtils( requestContext, { storageStatePath, baseURL } );

	// Authenticate and save the storage state (cookies + REST nonce).
	await requestUtils.setupRest();

	await requestUtils.activatePlugin( 'image-converter-for-webp' );

	const icfw = new Icfw( requestUtils );
	await icfw.assertHelperInstalled();
	await icfw.resetSite();

	await requestContext.dispose();
}

export default globalSetup;
