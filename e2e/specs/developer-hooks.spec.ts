import { expectNotServed, expectServedAsWebp, imageBlock } from '../utils/icfw';
import { expect, test } from '../utils/test';

/**
 * Public extension points documented in the README. Each scenario is switched
 * on through the e2e helper mu-plugin (see mu-plugins/icfw-e2e-helper.php).
 */
test.describe( 'Developer hooks', () => {
	test.beforeEach( async ( { icfw } ) => {
		await icfw.resetSite();
	} );

	test.afterAll( async ( { icfw } ) => {
		await icfw.setHooks( [] );
	} );

	test.describe( 'icfw_image_abs_destination', () => {
		test( 'renames the generated WebP files', async ( { icfw, request } ) => {
			await icfw.setHooks( [ 'abs_destination' ] );
			await icfw.setOptions( { upload: 'on', page_load: '' } );

			const media = await icfw.upload( 'jpg' );
			const report = await icfw.attachment( media.id );

			// Default names are not used...
			for ( const entry of Object.values( report.sizes ) ) {
				expect.soft( entry.webp_exists ).toBe( false );
			}

			// ...the filtered ones are.
			expect( report.webp_on_disk.length ).toBe( Object.keys( report.sizes ).length );
			for ( const url of report.webp_on_disk ) {
				expect( url ).toMatch( /-icfw-e2e\.webp$/ );
				await expectServedAsWebp( request, url );
			}

			// Meta data records the filtered destination.
			expect( report.icfw_img ).toMatch( /-icfw-e2e\.webp$/ );
			expect( report.icfw_abs ).toMatch( /-icfw-e2e\.webp$/ );
			expect( report.icfw_abs_exists ).toBe( true );
		} );

		test( 'deletes the renamed main WebP image with the attachment', async ( { icfw } ) => {
			await icfw.setHooks( [ 'abs_destination' ] );
			await icfw.setOptions( { upload: 'on', page_load: '' } );

			const media = await icfw.upload( 'jpg' );
			const { icfw_abs } = await icfw.attachment( media.id );

			await icfw.deleteMedia( media.id );

			expect( ( await icfw.filesExist( [ icfw_abs ] ) )[ icfw_abs ] ).toBe( false );
		} );

		test( 'deletes the renamed WebP size variations with the attachment', async ( { icfw, request } ) => {
			test.fail(
				true,
				'Known bug: register_webp_img_deletion() rebuilds size paths with icfw_get_webp_path() ' +
					'instead of applying `icfw_image_abs_destination`, so renamed sizes are orphaned. Remove once fixed.'
			);

			await icfw.setHooks( [ 'abs_destination' ] );
			await icfw.setOptions( { upload: 'on', page_load: '' } );

			const media = await icfw.upload( 'jpg' );
			const { webp_on_disk } = await icfw.attachment( media.id );
			expect( webp_on_disk.length ).toBeGreaterThan( 1 );

			await icfw.deleteMedia( media.id );

			// Every renamed file should be gone.
			for ( const url of webp_on_disk ) {
				await expectNotServed( request, url );
			}
		} );

		test( 'front-end markup points at the renamed WebP files', async ( { page, icfw, request } ) => {
			test.fail(
				true,
				'Known bug: PageLoad rewrites the <img> src with icfw_get_webp_path() and ignores ' +
					'`icfw_image_abs_destination`, so the src 404s when the filter renames files. Remove once fixed.'
			);

			await icfw.setHooks( [ 'abs_destination' ] );
			await icfw.setOptions( { upload: '', page_load: 'on' } );

			const media = await icfw.upload( 'jpg' );
			const post = await icfw.createPost( { title: 'Renamed', content: imageBlock( media ) } );
			await page.goto( post.link );

			const img = page.locator( `img.wp-image-${ media.id }` );
			const src = ( await img.getAttribute( 'src' ) )!;
			expect( src ).toMatch( /-icfw-e2e\.webp$/ );
			await expectServedAsWebp( request, src );
		} );
	} );

	test( 'icfw_options can override the saved conversion options', async ( { icfw } ) => {
		await icfw.setOptions( { upload: 'on', page_load: '', quality: '95' } );
		const saved = ( await icfw.attachment( ( await icfw.upload( 'jpg' ) ).id ) ).sizes.full.webp_size;

		await icfw.setHooks( [ 'options_low_quality' ] );
		const filtered = ( await icfw.attachment( ( await icfw.upload( 'jpg' ) ).id ) ).sizes.full.webp_size;

		expect( filtered ).toBeLessThan( saved );
	} );

	test( 'icfw_converter_engines adds engines to the settings page', async ( { icfw, settingsPage } ) => {
		await icfw.setHooks( [ 'converter_engines' ] );
		await settingsPage.goto();

		await expect( settingsPage.converter.locator( 'option[value="vips"]' ) ).toHaveText( 'Vips (e2e)' );

		await settingsPage.converter.selectOption( 'vips' );
		await settingsPage.save();
		await expect( settingsPage.converter ).toHaveValue( 'vips' );
		expect( ( await icfw.getOptions() )?.converter ).toBe( 'vips' );
	} );

	test( 'icfw_form_fields adds fields to the settings page', async ( { icfw, settingsPage } ) => {
		await icfw.setHooks( [ 'form_fields' ] );
		await settingsPage.goto();

		await expect( settingsPage.form.locator( '.badasswp-form-group-heading', { hasText: 'E2E Options' } ) ).toBeVisible();
		await expect( settingsPage.form.locator( 'label', { hasText: 'E2E Custom Field' } ) ).toBeVisible();
		await expect( settingsPage.form.locator( 'input[name="icfw_e2e_text"]' ) ).toHaveAttribute( 'placeholder', 'E2E placeholder' );

		// The built-in fields are still there.
		await expect( settingsPage.quality ).toBeVisible();
		await expect( settingsPage.checkbox( 'upload' ) ).toBeVisible();
	} );

	test( 'icfw_attachment_html filters images rendered with wp_get_attachment_image()', async ( { page, icfw } ) => {
		await icfw.setHooks( [ 'attachment_html' ] );
		await icfw.setOptions( { upload: 'on', page_load: 'on' } );

		const media = await icfw.upload( 'jpg' );
		const post = await icfw.createPost( {
			title: 'Attachment HTML',
			content: `<!-- wp:shortcode -->[gallery ids="${ media.id }" size="medium" link="none"]<!-- /wp:shortcode -->`,
		} );
		await page.goto( post.link );

		const img = page.locator( `.gallery img[data-icfw-e2e-attachment="${ media.id }"]` );
		await expect( img ).toHaveCount( 1 );
		await expect( img ).toHaveAttribute( 'src', /\.webp$/ );
	} );

	test( 'icfw_thumbnail_html filters featured images', async ( { page, icfw } ) => {
		await icfw.setHooks( [ 'thumbnail_html' ] );
		await icfw.setOptions( { upload: 'on', page_load: 'on' } );

		const media = await icfw.upload( 'jpg' );
		const post = await icfw.createPost( { title: 'Thumbnail HTML', content: '', featured_media: media.id } );
		await page.goto( post.link );

		const img = page.locator( `.wp-block-post-featured-image img[data-icfw-e2e-thumbnail="${ media.id }"]` );
		await expect( img ).toHaveCount( 1 );
		await expect( img ).toHaveAttribute( 'src', /\.webp$/ );
	} );
} );
