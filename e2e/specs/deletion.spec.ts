import { expectNotServed, imageBlock, type AttachmentReport } from '../utils/icfw';
import { expect, test } from '../utils/test';

/**
 * WebP clean-up when an attachment is deleted (Main::register_webp_img_deletion).
 */
test.describe( 'Deletion of WebP images', () => {
	test.beforeEach( async ( { icfw } ) => {
		await icfw.resetSite();
	} );

	/** Every WebP file that belonged to the attachment before it was deleted. */
	const webpPaths = ( report: AttachmentReport ) =>
		Object.values( report.sizes )
			.filter( ( s ) => s.webp_exists )
			.map( ( s ) => s.webp );

	const webpUrls = ( report: AttachmentReport ) =>
		Object.values( report.sizes )
			.filter( ( s ) => s.webp_exists )
			.map( ( s ) => s.webp_url );

	test( 'removes the main WebP image and every size variation when an image is deleted', async ( {
		icfw,
		request,
	} ) => {
		await icfw.setOptions( { upload: 'on', page_load: '' } );
		const media = await icfw.upload( 'jpg' );
		const before = await icfw.attachment( media.id );

		const paths = webpPaths( before );
		expect( paths.length ).toBeGreaterThan( 2 );

		await icfw.clearEvents();
		await icfw.deleteMedia( media.id );

		const exists = await icfw.filesExist( paths );
		for ( const p of paths ) {
			expect.soft( exists[ p ], `${ p } should be deleted` ).toBe( false );
		}
		for ( const url of webpUrls( before ) ) {
			await expectNotServed( request, url );
		}

		// Extension points fired for the main image and for each size.
		const events = await icfw.events();
		const deleted = events.filter( ( e ) => e.action === 'icfw_delete' );
		const deletedSizes = events.filter( ( e ) => e.action === 'icfw_metadata_delete' );

		expect( deleted ).toEqual( [ { action: 'icfw_delete', args: [ before.icfw_abs, media.id ] } ] );
		expect( deletedSizes ).toHaveLength( paths.length - 1 );
		for ( const e of deletedSizes ) {
			expect( e.args[ 1 ] ).toBe( media.id );
		}
	} );

	test( 'removes WebP images when deleted from the attachment edit screen', async ( { page, icfw } ) => {
		await icfw.setOptions( { upload: 'on', page_load: '' } );
		const media = await icfw.upload( 'png' );
		const paths = webpPaths( await icfw.attachment( media.id ) );

		await page.goto( `/wp-admin/post.php?post=${ media.id }&action=edit` );

		// "Delete permanently" asks for confirmation through window.confirm().
		page.once( 'dialog', ( dialog ) => dialog.accept() );
		await Promise.all( [
			page.waitForURL( /upload\.php/ ),
			page.getByRole( 'link', { name: 'Delete permanently' } ).click(),
		] );

		const exists = await icfw.filesExist( paths );
		expect( Object.values( exists ) ).not.toContain( true );
	} );

	test( 'removes WebP images that were generated on page load', async ( { page, icfw } ) => {
		// Simulate an image uploaded before the plugin was active.
		await icfw.setOptions( { upload: '', page_load: '' } );
		const media = await icfw.upload( 'jpg' );

		await icfw.setOptions( { upload: '', page_load: 'on' } );
		const post = await icfw.createPost( { title: 'Page load deletion', content: imageBlock( media ) } );
		await page.goto( post.link );
		await expect( page.locator( `img.wp-image-${ media.id }` ) ).toHaveAttribute( 'src', /\.webp$/ );

		const before = await icfw.attachment( media.id );
		const paths = webpPaths( before );
		expect( paths.length ).toBeGreaterThan( 0 );

		await icfw.deleteMedia( media.id );

		const exists = await icfw.filesExist( paths );
		for ( const p of paths ) {
			expect.soft( exists[ p ], `${ p } should be deleted` ).toBe( false );
		}
	} );

	test( 'removes WebP images for the "-scaled" copy and the original of a big image', async ( { icfw } ) => {
		test.fail(
			true,
			'Known bug: `icfw_abs` ends up pointing at the "-scaled" WebP, so the WebP of the original ' +
				'(unscaled) upload is orphaned on deletion. Remove this annotation once fixed.'
		);

		await icfw.setOptions( { upload: 'on', page_load: '' } );
		const media = await icfw.upload( 'large' );
		const before = await icfw.attachment( media.id );

		expect( before.sizes.original.webp_exists ).toBe( true );
		const paths = webpPaths( before );

		await icfw.deleteMedia( media.id );

		const exists = await icfw.filesExist( paths );
		for ( const [ size, entry ] of Object.entries( before.sizes ) ) {
			if ( entry.webp_exists ) {
				expect.soft( exists[ entry.webp ], `${ size } WebP should be deleted` ).toBe( false );
			}
		}
	} );

	test( 'removes the WebP copies of PDF preview images when the PDF is deleted', async ( { icfw } ) => {
		await icfw.setOptions( { upload: 'on', page_load: '' } );
		const pdf = await icfw.upload( 'pdf' );
		const paths = webpPaths( await icfw.attachment( pdf.id ) );

		test.skip( paths.length === 0, 'This environment does not render PDF previews (needs Imagick + Ghostscript).' );
		test.fail(
			true,
			'Known bug: register_webp_img_deletion() bails out for non-image attachments, so the WebP ' +
				'copies of PDF preview images are orphaned. Remove this annotation once fixed.'
		);

		await icfw.deleteMedia( pdf.id );

		const exists = await icfw.filesExist( paths );
		expect( Object.values( exists ) ).not.toContain( true );
	} );

	test( 'leaves other attachments’ WebP images alone', async ( { icfw } ) => {
		await icfw.setOptions( { upload: 'on', page_load: '' } );
		const keep = await icfw.upload( 'jpg' );
		const remove = await icfw.upload( 'jpg' );

		const kept = await icfw.attachment( keep.id );
		await icfw.deleteMedia( remove.id );

		const exists = await icfw.filesExist( webpPaths( kept ) );
		expect( Object.values( exists ) ).not.toContain( false );
	} );

	test( 'deletes GIF and PDF attachments without errors', async ( { icfw } ) => {
		const gif = await icfw.upload( 'gif' );
		const pdf = await icfw.upload( 'pdf' );

		await expect( icfw.deleteMedia( gif.id ) ).resolves.toBeTruthy();
		await expect( icfw.deleteMedia( pdf.id ) ).resolves.toBeTruthy();
	} );

	test( 'deleting a post that uses an image keeps the image’s WebP files', async ( { page, icfw } ) => {
		const media = await icfw.upload( 'jpg' );
		const post = await icfw.createPost( { title: 'Post to delete', content: imageBlock( media ) } );
		await page.goto( post.link );

		const paths = webpPaths( await icfw.attachment( media.id ) );
		await icfw.requestUtils.rest( { method: 'DELETE', path: `/wp/v2/posts/${ post.id }`, params: { force: true } } );

		const exists = await icfw.filesExist( paths );
		expect( Object.values( exists ) ).not.toContain( false );
	} );
} );
