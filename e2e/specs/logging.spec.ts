import { imageBlock } from '../utils/icfw';
import { expect, test } from '../utils/test';

/**
 * "Log errors for Failed Conversions" (Logger service).
 *
 * A conversion failure is forced by selecting the FFMPeg engine, which is not
 * installed in the wp-env containers.
 */
test.describe( 'Error logging', () => {
	test.beforeEach( async ( { icfw } ) => {
		await icfw.resetSite();
	} );

	test( 'logs one error per failed conversion when logging is on', async ( { icfw, settingsPage } ) => {
		await settingsPage.configure( { converter: 'ffmpeg', upload: true, page_load: false, logs: true } );

		const media = await icfw.upload( 'jpg' );
		const report = await icfw.attachment( media.id );

		// The upload itself still succeeds, without any WebP files.
		expect( media.id ).toBeGreaterThan( 0 );
		expect( report.webp_on_disk ).toEqual( [] );
		expect( report.icfw_img ).toBe( '' );

		const logs = await icfw.logs();
		expect( logs ).toHaveLength( Object.keys( report.sizes ).length );
		for ( const log of logs ) {
			expect( log.title ).toBe( `WebP error log, ID - ${ media.id }` );
			expect( log.content ).toMatch( /^Fatal Error: / );
			expect( log.status ).toBe( 'publish' );
		}
	} );

	test( 'logs failures that happen on page load', async ( { page, icfw } ) => {
		await icfw.setOptions( { upload: '', page_load: '' } );
		const media = await icfw.upload( 'jpg' );

		await icfw.setOptions( { converter: 'ffmpeg', page_load: 'on', logs: 'on' } );
		const post = await icfw.createPost( { title: 'Failing page load', content: imageBlock( media ) } );
		await page.goto( post.link );

		// srcset falls back to the original JPG images when conversion fails.
		const srcset = await page.locator( `img.wp-image-${ media.id }` ).getAttribute( 'srcset' );
		expect( srcset ).toMatch( /\.jpg \d+w/ );
		expect( srcset ).not.toMatch( /\.webp/ );

		const logs = await icfw.logs();
		expect( logs.length ).toBeGreaterThan( 0 );
		expect( logs[ 0 ].title ).toBe( `WebP error log, ID - ${ media.id }` );
	} );

	test( 'does not log anything when logging is off', async ( { icfw, settingsPage } ) => {
		await settingsPage.configure( { converter: 'ffmpeg', upload: true, page_load: false, logs: false } );

		const media = await icfw.upload( 'jpg' );

		expect( ( await icfw.attachment( media.id ) ).webp_on_disk ).toEqual( [] );
		expect( await icfw.logs() ).toEqual( [] );
	} );

	test( 'does not log successful conversions', async ( { icfw } ) => {
		await icfw.setOptions( { upload: 'on', page_load: '', logs: 'on' } );

		const media = await icfw.upload( 'png' );

		expect( ( await icfw.attachment( media.id ) ).sizes.full.webp_exists ).toBe( true );
		expect( await icfw.logs() ).toEqual( [] );
	} );

	test( 'does not log unsupported file types (GIF)', async ( { icfw } ) => {
		await icfw.setOptions( { upload: 'on', page_load: 'on', logs: 'on' } );

		await icfw.upload( 'gif' );

		expect( await icfw.logs() ).toEqual( [] );
	} );
} );
