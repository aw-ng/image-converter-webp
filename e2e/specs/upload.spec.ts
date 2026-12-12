import path from 'node:path';

import { FIXTURES, FIXTURES_DIR, expectServedAsWebp, type FixtureKey } from '../utils/icfw';
import { expect, test } from '../utils/test';

/**
 * "Convert Images on Upload" (Main::register_webp_img_creation and
 * Main::register_webp_img_srcset_creation).
 */
test.describe( 'Conversion on upload', () => {
	test.beforeEach( async ( { icfw } ) => {
		await icfw.resetSite();

		// Isolate the upload path: rendering an attachment (e.g. the REST
		// response of the upload itself) would otherwise trigger page-load
		// conversion and hide upload regressions.
		await icfw.setOptions( { upload: 'on', page_load: '' } );
	} );

	for ( const key of [ 'jpg', 'jpeg', 'png' ] as FixtureKey[] ) {
		test( `converts a .${ key } upload and every generated image size to WebP`, async ( { icfw, request } ) => {
			const media = await icfw.upload( key );
			const report = await icfw.attachment( media.id );

			// Full image + the intermediate sizes WordPress generated.
			const sizes = Object.keys( report.sizes );
			expect( sizes ).toEqual( expect.arrayContaining( [ 'full', 'thumbnail', 'medium' ] ) );

			for ( const [ size, entry ] of Object.entries( report.sizes ) ) {
				expect.soft( entry.webp_exists, `${ size } WebP should exist on disk` ).toBe( true );
				expect.soft( entry.webp_mime, `${ size } WebP mime` ).toBe( 'image/webp' );
				await expectServedAsWebp( request, entry.webp_url );
			}

			// The original upload is never touched or replaced.
			expect( media.mime_type ).toBe( FIXTURES[ key ].mime );
			expect( media.source_url ).not.toMatch( /\.webp$/ );
			expect( ( await request.get( media.source_url ) ).status() ).toBe( 200 );

			// Meta data stored by the MetaData service.
			expect( report.icfw_img ).toBe( report.sizes.full.webp_url );
			expect( report.icfw_abs ).toBe( report.sizes.full.webp );
		} );
	}

	test( 'fires the icfw_convert action once per converted file', async ( { icfw } ) => {
		await icfw.clearEvents();

		const media = await icfw.upload( 'jpg' );
		const report = await icfw.attachment( media.id );

		const converted = ( await icfw.events() )
			.filter( ( e ) => e.action === 'icfw_convert' )
			.map( ( e ) => e.args );

		expect( converted ).toHaveLength( Object.keys( report.sizes ).length );
		for ( const [ webp, id ] of converted ) {
			expect( id ).toBe( media.id );
			expect( webp ).toMatch( /\.webp$/ );
		}
	} );

	test( 'creates WebP copies for both the "-scaled" image and the original of a big upload', async ( {
		icfw,
		request,
	} ) => {
		const media = await icfw.upload( 'large' );

		// WordPress scales uploads above 2560px and keeps the original.
		expect( media.source_url ).toMatch( /-scaled\.jpg$/ );
		expect( media.media_details.original_image ).toBeTruthy();

		const report = await icfw.attachment( media.id );

		expect( report.sizes.full.webp_url ).toMatch( /-scaled\.webp$/ );
		await expectServedAsWebp( request, report.sizes.full.webp_url );

		expect( report.sizes.original.webp_exists ).toBe( true );
		await expectServedAsWebp( request, report.sizes.original.webp_url );

		for ( const size of [ 'thumbnail', 'medium', 'large', '1536x1536', '2048x2048' ] ) {
			expect.soft( report.sizes[ size ]?.webp_exists, `${ size } WebP` ).toBe( true );
		}

		expect( report.icfw_img ).toMatch( /\.webp$/ );
	} );

	test( 'does not convert GIF uploads (only JPG, JPEG and PNG are supported)', async ( { icfw } ) => {
		const media = await icfw.upload( 'gif' );
		const report = await icfw.attachment( media.id );

		expect( report.webp_on_disk ).toEqual( [] );
		for ( const entry of Object.values( report.sizes ) ) {
			expect( entry.webp_exists ).toBe( false );
		}
		expect( report.icfw_img ).toBe( '' );
	} );

	test( 'never converts the PDF itself, only the JPEG previews WordPress renders for it', async ( { icfw } ) => {
		const media = await icfw.upload( 'pdf' );
		const report = await icfw.attachment( media.id );

		expect( media.mime_type ).toBe( 'application/pdf' );

		// No `<name>.webp` for the PDF file itself.
		const pdf = report.sizes.attached ?? report.sizes.full;
		expect( pdf.source ).toMatch( /\.pdf$/ );
		expect( pdf.webp_exists ).toBe( false );

		// With Imagick + Ghostscript, WP generates `<name>-pdf.jpg` previews,
		// which are regular JPEGs and therefore get WebP copies.
		const previews = Object.entries( report.sizes ).filter( ( [ , e ] ) => /-pdf(-\d+x\d+)?\.jpg$/.test( e.source ) );
		for ( const [ size, entry ] of previews ) {
			expect.soft( entry.webp_exists, `${ size } preview WebP` ).toBe( true );
		}

		expect( await icfw.logs() ).toEqual( [] );
	} );

	test( 'does nothing when "Convert Images on Upload" is switched off', async ( { icfw, settingsPage } ) => {
		await settingsPage.configure( { upload: false, page_load: false } );

		const media = await icfw.upload( 'jpg' );
		const report = await icfw.attachment( media.id );

		expect( report.webp_on_disk ).toEqual( [] );
		expect( report.icfw_img ).toBe( '' );
	} );

	test( 'keeps converting when the same file name is uploaded twice', async ( { icfw } ) => {
		const first = await icfw.upload( 'jpg', 'duplicate-name' );
		const second = await icfw.upload( 'jpg', 'duplicate-name' );

		// WordPress de-duplicates the second file name (duplicate-name-1.jpg).
		expect( second.source_url ).not.toBe( first.source_url );

		const [ a, b ] = await Promise.all( [ icfw.attachment( first.id ), icfw.attachment( second.id ) ] );
		expect( a.sizes.full.webp_exists ).toBe( true );
		expect( b.sizes.full.webp_exists ).toBe( true );
		expect( a.icfw_img ).not.toBe( b.icfw_img );
	} );

	test( 'converts images uploaded through the Media Library uploader UI', async ( { page, icfw, request } ) => {
		await page.goto( '/wp-admin/media-new.php?browser-uploader' );

		await page.locator( 'input[type="file"][name="async-upload"]' ).setInputFiles(
			path.join( FIXTURES_DIR, FIXTURES.png.file )
		);
		await Promise.all( [
			page.waitForURL( /upload\.php/ ),
			page.locator( '#html-upload' ).click(),
		] );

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
