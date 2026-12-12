import { expectServedAsWebp, type Icfw, type IcfwOptions } from '../utils/icfw';
import { expect, test } from '../utils/test';

/**
 * "Conversion Options": quality and engine (Converter::get_options).
 */
test.describe( 'Conversion options', () => {
	test.beforeEach( async ( { icfw } ) => {
		await icfw.resetSite();
	} );

	/** Upload the same fixture with the given options; return the full-size WebP file size. */
	async function webpSizeWith( icfw: Icfw, options: IcfwOptions ) {
		await icfw.setOptions( { upload: 'on', page_load: '', ...options } );
		const media = await icfw.upload( 'jpg' );
		const report = await icfw.attachment( media.id );
		expect( report.sizes.full.webp_exists, JSON.stringify( options ) ).toBe( true );
		return report.sizes.full.webp_size;
	}

	test( 'a higher "Conversion Quality" produces a larger WebP file', async ( { icfw, settingsPage } ) => {
		await settingsPage.configure( { quality: '10' } );
		const low = await webpSizeWith( icfw, ( await icfw.getOptions() )! );

		await settingsPage.configure( { quality: '95' } );
		const high = await webpSizeWith( icfw, ( await icfw.getOptions() )! );

		expect( high ).toBeGreaterThan( low );
	} );

	test( 'an empty quality uses the default of 20', async ( { icfw } ) => {
		const explicit = await webpSizeWith( icfw, { quality: '20' } );
		const empty = await webpSizeWith( icfw, { quality: '' } );

		expect( empty ).toBe( explicit );
	} );

	for ( const invalid of [ 'abc', '0', '-30' ] ) {
		test( `an invalid quality ("${ invalid }") falls back to the default`, async ( { icfw } ) => {
			const fallback = await webpSizeWith( icfw, { quality: '20' } );

			expect( await webpSizeWith( icfw, { quality: invalid } ) ).toBe( fallback );
		} );
	}

	for ( const engine of [ 'gd', 'imagick' ] ) {
		test( `converts with the "${ engine }" engine`, async ( { icfw, request } ) => {
			await icfw.setOptions( { upload: 'on', page_load: '', converter: engine, logs: 'on' } );

			const media = await icfw.upload( 'png' );
			const report = await icfw.attachment( media.id );

			for ( const entry of Object.values( report.sizes ) ) {
				await expectServedAsWebp( request, entry.webp_url );
			}
			expect( await icfw.logs() ).toEqual( [] );
		} );
	}

	test( 'GD and Imagick produce different encodings of the same image', async ( { icfw } ) => {
		const gd = await webpSizeWith( icfw, { converter: 'gd', quality: '80' } );
		const imagick = await webpSizeWith( icfw, { converter: 'imagick', quality: '80' } );

		// Proves the selected engine is actually used.
		expect( imagick ).not.toBe( gd );
	} );

	test( 'an unknown engine in the database falls back to GD', async ( { icfw } ) => {
		const gd = await webpSizeWith( icfw, { converter: 'gd', quality: '80' } );
		const unknown = await webpSizeWith( icfw, { converter: 'not-an-engine', quality: '80', logs: 'on' } );

		expect( unknown ).toBe( gd );
		expect( await icfw.logs() ).toEqual( [] );
	} );
} );
