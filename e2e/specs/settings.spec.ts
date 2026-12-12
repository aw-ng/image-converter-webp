import { MORE_PLUGINS_PATH, SETTINGS_PATH } from '../utils/settings-page';
import { expect, test } from '../utils/test';

/**
 * Admin settings page (Admin service, Admin\Form & Admin\Options).
 */
test.describe( 'Settings page', () => {
	test.beforeEach( async ( { icfw } ) => {
		await icfw.resetSite();
	} );

	test( 'is reachable from the admin menu, with a "More Plugins" sub-menu', async ( { page } ) => {
		await page.goto( '/wp-admin/' );

		const menu = page.locator( '#adminmenu a.menu-top', { hasText: 'Image Converter for WebP' } );
		await expect( menu ).toBeVisible();
		await expect( menu ).toHaveAttribute( 'href', /page=image-converter-webp$/ );
		// Menu icon (a dashicon, rendered as an inline SVG since WP 7.x).
		await expect( page.locator( '#toplevel_page_image-converter-webp .wp-menu-image' ) ).toBeVisible();

		await menu.click();
		await expect( page ).toHaveURL( new RegExp( SETTINGS_PATH.replace( /[?]/g, '\\?' ) ) );
		await expect( page.getByRole( 'heading', { level: 1, name: 'Image Converter for WebP' } ) ).toBeVisible();

		const submenu = page.locator( '#adminmenu a', { hasText: 'More Plugins' } );
		await expect( submenu ).toHaveAttribute( 'href', /page=image-converter-webp-more-plugins$/ );
	} );

	test( 'renders every setting with the defaults of a fresh install', async ( { settingsPage, page } ) => {
		await settingsPage.goto();

		await expect(
			page.getByText( 'Convert your WordPress JPG/PNG images to WebP formats during runtime.' )
		).toBeVisible();

		for ( const heading of [ 'Conversion Options', 'Image Options', 'Log Options', 'Actions' ] ) {
			await expect( settingsPage.form.locator( '.badasswp-form-group-heading', { hasText: heading } ) ).toBeVisible();
		}
		for ( const label of [
			'Conversion Quality',
			'WebP Engine',
			'Convert Images on Upload',
			'Convert Images on Page Load',
			'Log errors for Failed Conversions',
		] ) {
			await expect( settingsPage.form.locator( 'label', { hasText: label } ) ).toBeVisible();
		}

		await expect( settingsPage.quality ).toHaveValue( '' );
		await expect( settingsPage.quality ).toHaveAttribute( 'placeholder', '50' );

		await expect( settingsPage.converter.locator( 'option' ) ).toHaveText( [ 'GD', 'CWebP', 'FFMPeg', 'Imagick', 'Gmagick' ] );
		await expect( settingsPage.converter ).toHaveValue( 'gd' );

		await expect( settingsPage.checkbox( 'upload' ) ).toBeChecked();
		await expect( settingsPage.checkbox( 'page_load' ) ).toBeChecked();
		await expect( settingsPage.checkbox( 'logs' ) ).not.toBeChecked();

		await expect( settingsPage.saveButton ).toHaveText( 'Save Changes' );
		await expect( settingsPage.notice ).toHaveCount( 0 );
	} );

	test( 'saves every setting and shows a confirmation notice', async ( { settingsPage, icfw, page } ) => {
		await settingsPage.configure( {
			quality: '75',
			converter: 'imagick',
			upload: false,
			page_load: true,
			logs: true,
		} );

		// Stored option.
		expect( await icfw.getOptions() ).toEqual( {
			quality: '75',
			converter: 'imagick',
			upload: '',
			page_load: 'on',
			logs: 'on',
		} );

		// Persisted in the UI after a fresh load, without the notice.
		await page.reload();
		await expect( settingsPage.notice ).toHaveCount( 0 );
		await expect( settingsPage.quality ).toHaveValue( '75' );
		await expect( settingsPage.converter ).toHaveValue( 'imagick' );
		await expect( settingsPage.checkbox( 'upload' ) ).not.toBeChecked();
		await expect( settingsPage.checkbox( 'page_load' ) ).toBeChecked();
		await expect( settingsPage.checkbox( 'logs' ) ).toBeChecked();
	} );

	test( 'can switch every checkbox off and back on', async ( { settingsPage, icfw } ) => {
		await settingsPage.configure( { upload: false, page_load: false, logs: false } );
		expect( await icfw.getOptions() ).toMatchObject( { upload: '', page_load: '', logs: '' } );

		await settingsPage.configure( { upload: true, page_load: true, logs: true } );
		expect( await icfw.getOptions() ).toMatchObject( { upload: 'on', page_load: 'on', logs: 'on' } );
	} );

	test( 'strips HTML from text settings before saving', async ( { settingsPage, icfw } ) => {
		await settingsPage.configure( { quality: '<b>80</b><script>alert(1)</script>' } );

		expect( ( await icfw.getOptions() )?.quality ).toBe( '80' );
		await expect( settingsPage.quality ).toHaveValue( '80' );
	} );

	test( 'escapes saved values when printing the form', async ( { settingsPage, icfw } ) => {
		test.fail(
			true,
			'Known bug: Form::get_text_control() prints the saved value without esc_attr(), so a quote ' +
				'breaks out of the value attribute. Remove once fixed.'
		);

		const payload = '60" data-icfw-injected="1';
		await settingsPage.configure( { quality: payload } );
		expect( ( await icfw.getOptions() )?.quality ).toBe( payload );

		await expect( settingsPage.quality ).not.toHaveAttribute( 'data-icfw-injected', '1', { timeout: 2_000 } );
		await expect( settingsPage.quality ).toHaveValue( payload );
	} );

	test( 'ignores submissions without a valid nonce', async ( { page, icfw } ) => {
		const before = await icfw.getOptions();

		const response = await page.request.post( SETTINGS_PATH, {
			form: {
				quality: '99',
				converter: 'cwebp',
				upload: '',
				page_load: '',
				logs: 'on',
				icfw_save_settings: '',
				icfw_settings_nonce: 'not-a-valid-nonce',
			},
		} );
		expect( response.ok() ).toBe( true );
		expect( await icfw.getOptions() ).toEqual( before );
		expect( await response.text() ).not.toContain( 'Settings Saved.' );
	} );

	test( 'ignores submissions without the save button', async ( { page, settingsPage, icfw } ) => {
		await settingsPage.goto();
		const nonce = await page.locator( 'input[name="icfw_settings_nonce"]' ).inputValue();
		const before = await icfw.getOptions();

		await page.request.post( SETTINGS_PATH, {
			form: { quality: '99', icfw_settings_nonce: nonce },
		} );

		expect( await icfw.getOptions() ).toEqual( before );
	} );

	test( 'loads the plugin stylesheet on its own pages only', async ( { page, settingsPage } ) => {
		await settingsPage.goto();
		await expect( page.locator( 'link#icfw-styles-css' ) ).toHaveAttribute( 'href', /image-converter-webp\/styles\.css\?ver=/ );

		await page.goto( MORE_PLUGINS_PATH );
		await expect( page.locator( 'link#icfw-styles-css' ) ).toHaveCount( 1 );

		for ( const path of [ '/wp-admin/', '/wp-admin/upload.php', '/wp-admin/options-general.php' ] ) {
			await page.goto( path );
			await expect( page.locator( 'link#icfw-styles-css' ), path ).toHaveCount( 0 );
		}
	} );

	test( 'renders the "More Plugins" page', async ( { page } ) => {
		await page.goto( MORE_PLUGINS_PATH );

		await expect( page.getByRole( 'heading', { level: 1, name: 'More Plugins' } ) ).toBeVisible();
		await expect( page.getByText( 'Check out some other amazing plugin of ours...' ) ).toBeVisible();
		expect( await page.locator( 'ul.pluginate li.pluginate-list-item' ).count() ).toBeGreaterThan( 0 );
	} );
} );
