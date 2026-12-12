import path from 'node:path';
import type { Browser, Page } from '@playwright/test';

import { FIXTURES, FIXTURES_DIR, expectServedAsWebp } from '../utils/icfw';
import { MORE_PLUGINS_PATH, SETTINGS_PATH } from '../utils/settings-page';
import { expect, test } from '../utils/test';

const PASSWORD = 'icfw-e2e-password';

/** Log a user into a brand-new browser context (no admin session). */
async function loginAs( browser: Browser, baseURL: string, username: string ): Promise< Page > {
	const context = await browser.newContext( { baseURL, storageState: { cookies: [], origins: [] } } );
	const page = await context.newPage();
	await page.goto( '/wp-login.php' );
	await expect( page.locator( '#loginform' ) ).toBeVisible();
	await page.locator( '#user_login' ).fill( username );
	await page.locator( '#user_pass' ).fill( PASSWORD );
	// The first login after a fresh `wp-env start` can be slow (cold caches).
	await Promise.all( [ page.waitForURL( /\/wp-admin\//, { timeout: 45_000 } ), page.locator( '#wp-submit' ).click() ] );
	return page;
}

/**
 * Capabilities: only administrators (manage_options) can manage the plugin,
 * but conversion itself applies to every user who can upload media.
 */
test.describe( 'Access control', () => {
	const users = [
		{ username: 'icfw_editor', role: 'editor' },
		{ username: 'icfw_author', role: 'author' },
		{ username: 'icfw_subscriber', role: 'subscriber' },
	];

	test.beforeAll( async ( { requestUtils, icfw } ) => {
		await requestUtils.deleteAllUsers();
		for ( const { username, role } of users ) {
			await requestUtils.createUser( {
				username,
				email: `${ username }@example.com`,
				password: PASSWORD,
				roles: [ role ],
			} );
		}
		await icfw.resetSite();
	} );

	test.afterAll( async ( { requestUtils } ) => {
		await requestUtils.deleteAllUsers();
	} );

	for ( const { username, role } of users ) {
		test( `${ role }s cannot see or open the plugin pages`, async ( { browser, baseURL } ) => {
			const page = await loginAs( browser, baseURL!, username );

			await page.goto( '/wp-admin/profile.php' );
			await expect( page.locator( '#toplevel_page_image-converter-webp' ) ).toHaveCount( 0 );

			for ( const url of [ SETTINGS_PATH, MORE_PLUGINS_PATH ] ) {
				const response = await page.goto( url );
				expect( response?.status() ).toBe( 403 );
				await expect( page.getByText( 'Sorry, you are not allowed to access this page.' ) ).toBeVisible();
			}

			await page.context().close();
		} );
	}

	test( 'images uploaded by non-admin users (editor) are converted too', async ( {
		browser,
		baseURL,
		icfw,
		request,
	} ) => {
		await icfw.setOptions( { upload: 'on', page_load: '' } );
		const page = await loginAs( browser, baseURL!, 'icfw_editor' );

		await page.goto( '/wp-admin/media-new.php?browser-uploader' );
		await page.locator( 'input[type="file"][name="async-upload"]' ).setInputFiles( path.join( FIXTURES_DIR, FIXTURES.jpg.file ) );
		await Promise.all( [ page.waitForURL( /upload\.php/ ), page.locator( '#html-upload' ).click() ] );
		await page.context().close();

		const [ media ] = await icfw.requestUtils.rest< { id: number }[] >( {
			path: '/wp/v2/media',
			params: { per_page: 1, orderby: 'id', order: 'desc' },
		} );
		const report = await icfw.attachment( media.id );
		for ( const entry of Object.values( report.sizes ) ) {
			await expectServedAsWebp( request, entry.webp_url );
		}
	} );
} );
