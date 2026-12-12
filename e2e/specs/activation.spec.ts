import { imageBlock } from '../utils/icfw';
import { expect, test } from '../utils/test';

const PLUGIN = 'image-converter-for-webp';

/**
 * Plugin activation / deactivation (`icfw_activate_options_for_first_time_user`).
 */
test.describe( 'Activation & deactivation', () => {
	test.beforeEach( async ( { icfw, requestUtils } ) => {
		await requestUtils.activatePlugin( PLUGIN );
		await icfw.resetSite();
	} );

	test.afterAll( async ( { requestUtils, icfw } ) => {
		await requestUtils.activatePlugin( PLUGIN );
		await icfw.resetOptions();
	} );

	test( 'switches on upload and page-load conversion on first activation', async ( {
		page,
		icfw,
		requestUtils,
		settingsPage,
	} ) => {
		await requestUtils.deactivatePlugin( PLUGIN );
		await icfw.setOptions( null ); // Brand new install: no `icfw` option yet.

		await page.goto( '/wp-admin/plugins.php' );
		await page.getByRole( 'link', { name: 'Activate Image Converter for WebP', exact: true } ).click();
		await expect( page.locator( '#message' ) ).toContainText( 'Plugin activated.' );

		expect( await icfw.getOptions() ).toEqual( { upload: 'on', page_load: 'on' } );

		await settingsPage.goto();
		await expect( settingsPage.checkbox( 'upload' ) ).toBeChecked();
		await expect( settingsPage.checkbox( 'page_load' ) ).toBeChecked();
		await expect( settingsPage.checkbox( 'logs' ) ).not.toBeChecked();
	} );

	test( 'keeps the other settings on re-activation', async ( { icfw, requestUtils } ) => {
		await icfw.setOptions( { quality: '65', converter: 'imagick', upload: 'on', page_load: 'on', logs: 'on' } );

		await requestUtils.deactivatePlugin( PLUGIN );
		await requestUtils.activatePlugin( PLUGIN );

		expect( await icfw.getOptions() ).toEqual( {
			quality: '65',
			converter: 'imagick',
			upload: 'on',
			page_load: 'on',
			logs: 'on',
		} );
	} );

	test( 'does not switch conversion back on when an admin turned it off', async ( { icfw, requestUtils } ) => {
		test.fail(
			true,
			'Likely bug: the "first time user" routine uses empty(), so every re-activation turns ' +
				'"upload" and "page_load" back on even if an admin switched them off. Remove once fixed.'
		);

		await icfw.setOptions( { upload: '', page_load: '' } );

		await requestUtils.deactivatePlugin( PLUGIN );
		await requestUtils.activatePlugin( PLUGIN );

		expect( await icfw.getOptions() ).toMatchObject( { upload: '', page_load: '' } );
	} );

	test( 'stops converting while deactivated, without touching existing WebP files', async ( {
		page,
		icfw,
		requestUtils,
	} ) => {
		const converted = await icfw.upload( 'jpg' );
		const existing = Object.values( ( await icfw.attachment( converted.id ) ).sizes ).map( ( s ) => s.webp );

		await requestUtils.deactivatePlugin( PLUGIN );

		// No conversion on upload...
		const media = await icfw.upload( 'jpg' );
		expect( ( await icfw.attachment( media.id ) ).webp_on_disk ).toEqual( [] );

		// ...nor on page load.
		const post = await icfw.createPost( { title: 'Deactivated', content: imageBlock( media ) } );
		await page.goto( post.link );
		await expect( page.locator( `img.wp-image-${ media.id }` ) ).toHaveAttribute( 'src', /\.jpg$/ );

		// Settings page and menu are gone.
		const response = await page.goto( '/wp-admin/admin.php?page=image-converter-webp' );
		expect( response?.ok() ).toBe( false );
		await page.goto( '/wp-admin/' );
		await expect( page.locator( '#toplevel_page_image-converter-webp' ) ).toHaveCount( 0 );

		// Previously generated WebP files are kept.
		expect( Object.values( await icfw.filesExist( existing ) ) ).not.toContain( false );
	} );
} );
