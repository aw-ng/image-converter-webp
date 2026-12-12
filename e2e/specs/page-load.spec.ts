import type { Locator, Page } from '@playwright/test';

import { expectServedAsWebp, imageBlock, srcsetUrls, type Media } from '../utils/icfw';
import { expect, test } from '../utils/test';

/**
 * "Convert Images on Page Load" (PageLoad service): images that already exist
 * in the Media Library are converted the first time they are rendered, and the
 * front-end markup is rewritten to point at the WebP versions.
 */
test.describe( 'Conversion on page load', () => {
	/** Upload an image the way it would exist before the plugin was active. */
	async function uploadLegacyImage( icfw: import('../utils/icfw').Icfw, key: 'jpg' | 'png' | 'gif' | 'webp' = 'jpg' ) {
		await icfw.setOptions( { upload: '', page_load: '' } );
		const media = await icfw.upload( key );
		if ( key !== 'webp' ) {
			// (Native WebP uploads already have WebP sub-sizes made by WordPress.)
			expect( ( await icfw.attachment( media.id ) ).webp_on_disk ).toEqual( [] );
		}
		return media;
	}

	/** Assert the <img> really rendered (decoded) in the browser. */
	async function expectImageDecoded( img: Locator ) {
		await img.scrollIntoViewIfNeeded();
		await expect
			.poll( () => img.evaluate( ( el: HTMLImageElement ) => el.complete && el.naturalWidth ), {
				message: 'image should load and decode',
			} )
			.toBeGreaterThan( 0 );
	}

	async function visit( page: Page, link: string ) {
		const response = await page.goto( link );
		expect( response?.status() ).toBe( 200 );
	}

	test.beforeEach( async ( { icfw } ) => {
		await icfw.resetSite();
	} );

	test( 'swaps an Image block’s src and srcset for WebP images and generates them', async ( {
		page,
		icfw,
		request,
	} ) => {
		const media = await uploadLegacyImage( icfw );
		await icfw.setOptions( { upload: '', page_load: 'on' } );

		const post = await icfw.createPost( { title: 'Image block', content: imageBlock( media ) } );
		await visit( page, post.link );

		const img = page.locator( `img.wp-image-${ media.id }` );
		await expect( img ).toHaveAttribute( 'src', /\.webp$/ );

		const srcset = srcsetUrls( await img.getAttribute( 'srcset' ) );
		expect( srcset.length ).toBeGreaterThan( 1 );
		for ( const url of srcset ) {
			expect.soft( url ).toMatch( /\.webp$/ );
			await expectServedAsWebp( request, url );
		}
		await expectServedAsWebp( request, ( await img.getAttribute( 'src' ) )! );
		await expectImageDecoded( img );

		// Other attributes are preserved.
		await expect( img ).toHaveAttribute( 'class', new RegExp( `wp-image-${ media.id }` ) );
		await expect( img ).toHaveAttribute( 'alt', '' );
		await expect( img ).toHaveAttribute( 'sizes', /.+/ );

		// And the browser actually picked a WebP candidate.
		expect( await img.evaluate( ( el: HTMLImageElement ) => el.currentSrc ) ).toMatch( /\.webp$/ );

		const report = await icfw.attachment( media.id );
		expect( report.icfw_img ).toBe( report.sizes.full.webp_url );
	} );

	test( 'leaves front-end markup untouched when "Convert Images on Page Load" is off', async ( { page, icfw } ) => {
		const media = await uploadLegacyImage( icfw );

		const post = await icfw.createPost( { title: 'Page load off', content: imageBlock( media ) } );
		await visit( page, post.link );

		const img = page.locator( `img.wp-image-${ media.id }` );
		await expect( img ).toHaveAttribute( 'src', /\.jpg$/ );
		for ( const url of srcsetUrls( await img.getAttribute( 'srcset' ) ) ) {
			expect( url ).toMatch( /\.jpg$/ );
		}
		await expectImageDecoded( img );
		expect( ( await icfw.attachment( media.id ) ).webp_on_disk ).toEqual( [] );
	} );

	test( 'converts a PNG used in an Image block', async ( { page, icfw, request } ) => {
		const media = await uploadLegacyImage( icfw, 'png' );
		await icfw.setOptions( { page_load: 'on' } );

		const post = await icfw.createPost( { title: 'PNG', content: imageBlock( media, 'full' ) } );
		await visit( page, post.link );

		const img = page.locator( `img.wp-image-${ media.id }` );
		await expect( img ).toHaveAttribute( 'src', /\.webp$/ );
		await expectServedAsWebp( request, ( await img.getAttribute( 'src' ) )! );
		await expectImageDecoded( img );
	} );

	test( 'swaps the featured image (post_thumbnail_html) for WebP', async ( { page, icfw, request } ) => {
		const media = await uploadLegacyImage( icfw );
		await icfw.setOptions( { page_load: 'on' } );

		const post = await icfw.createPost( { title: 'Featured image', content: '<!-- wp:paragraph --><p>Hello</p><!-- /wp:paragraph -->', featured_media: media.id } );
		await visit( page, post.link );

		const img = page.locator( '.wp-block-post-featured-image img' ).first();
		await expect( img ).toHaveAttribute( 'src', /\.webp$/ );
		for ( const url of srcsetUrls( await img.getAttribute( 'srcset' ) ) ) {
			await expectServedAsWebp( request, url );
		}
		await expectImageDecoded( img );
	} );

	test( 'swaps images rendered through wp_get_attachment_image() (gallery shortcode)', async ( {
		page,
		icfw,
		request,
	} ) => {
		const media = await uploadLegacyImage( icfw );
		await icfw.setOptions( { page_load: 'on' } );

		const post = await icfw.createPost( {
			title: 'Gallery shortcode',
			content: `<!-- wp:shortcode -->[gallery ids="${ media.id }" size="medium" link="none"]<!-- /wp:shortcode -->`,
		} );
		await visit( page, post.link );

		const img = page.locator( '.gallery img' ).first();
		await expect( img ).toHaveAttribute( 'src', /\.webp$/ );
		await expectServedAsWebp( request, ( await img.getAttribute( 'src' ) )! );
		await expectImageDecoded( img );
	} );

	test( 'swaps images in a Gallery block', async ( { page, icfw, request } ) => {
		const one = await uploadLegacyImage( icfw, 'jpg' );
		const two = await uploadLegacyImage( icfw, 'png' );
		await icfw.setOptions( { page_load: 'on' } );

		const post = await icfw.createPost( {
			title: 'Gallery block',
			content:
				'<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">' +
				imageBlock( one ) +
				imageBlock( two ) +
				'</figure><!-- /wp:gallery -->',
		} );
		await visit( page, post.link );

		for ( const media of [ one, two ] ) {
			const img = page.locator( `img.wp-image-${ media.id }` );
			await expect( img ).toHaveAttribute( 'src', /\.webp$/ );
			await expectServedAsWebp( request, ( await img.getAttribute( 'src' ) )! );
			await expectImageDecoded( img );
		}
	} );

	test( 'only converts once: later page views reuse the existing WebP files', async ( { page, icfw } ) => {
		const media = await uploadLegacyImage( icfw );
		await icfw.setOptions( { page_load: 'on' } );
		const post = await icfw.createPost( { title: 'Idempotent', content: imageBlock( media ) } );

		await visit( page, post.link );
		const first = await icfw.attachment( media.id );

		await icfw.clearEvents();
		await visit( page, post.link );
		await page.reload();

		// `icfw_convert` only fires when a WebP file is actually written.
		expect( ( await icfw.events() ).filter( ( e ) => e.action === 'icfw_convert' ) ).toEqual( [] );

		const second = await icfw.attachment( media.id );
		for ( const [ size, entry ] of Object.entries( first.sizes ) ) {
			expect( second.sizes[ size ].webp_size, `${ size } unchanged` ).toBe( entry.webp_size );
		}
	} );

	test( 'leaves native WebP uploads as they are', async ( { page, icfw } ) => {
		const media = await uploadLegacyImage( icfw, 'webp' );
		await icfw.setOptions( { page_load: 'on' } );

		const post = await icfw.createPost( { title: 'Native WebP', content: imageBlock( media ) } );
		await visit( page, post.link );

		const img = page.locator( `img.wp-image-${ media.id }` );
		await expect( img ).toHaveAttribute( 'src', media.source_url );
		await expectImageDecoded( img );

		// Nothing was (re)converted.
		expect( ( await icfw.events() ).filter( ( e ) => e.action === 'icfw_convert' ) ).toEqual( [] );
	} );

	test( 'does not break GIF images on the front end', async ( { page, icfw } ) => {
		test.fail(
			true,
			'Known bug: PageLoad::get_webp_image_html() rewrites every <img> src to ".webp" without ' +
				'checking that a WebP exists. GIFs are never converted, so the image 404s. Remove once fixed.'
		);

		const media = await uploadLegacyImage( icfw, 'gif' );
		await icfw.setOptions( { page_load: 'on' } );

		const post = await icfw.createPost( { title: 'GIF', content: imageBlock( media, 'full' ) } );
		await visit( page, post.link );

		const img = page.locator( `img.wp-image-${ media.id }` );
		await expect( img ).toHaveAttribute( 'src', /\.gif$/, { timeout: 2_000 } );
		await expectImageDecoded( img );
	} );

	test( 'does not break images that are not in the Media Library', async ( { page, icfw, baseURL } ) => {
		test.fail(
			true,
			'Known bug: the src of images outside wp-content/uploads (themes, wp-includes, other hosts) is ' +
				'rewritten to a ".webp" file that is never created. Remove once fixed.'
		);

		await icfw.setOptions( { page_load: 'on' } );
		const external = `${ baseURL }/wp-admin/images/wordpress-logo.png`;
		const post = await icfw.createPost( {
			title: 'External image',
			content: `<!-- wp:image --><figure class="wp-block-image"><img src="${ external }" alt="external"/></figure><!-- /wp:image -->`,
		} );
		await visit( page, post.link );

		const img = page.getByRole( 'img', { name: 'external' } );
		await expect( img ).toHaveAttribute( 'src', external, { timeout: 2_000 } );
		await expectImageDecoded( img );
	} );

	test( 'converts images inside classic (non-block) content', async ( { page, icfw, request } ) => {
		const media: Media = await uploadLegacyImage( icfw );
		await icfw.setOptions( { page_load: 'on' } );

		const post = await icfw.createPost( {
			title: 'Classic content',
			content: `<p>Classic</p><p><img class="alignnone size-medium wp-image-${ media.id }" src="${ media.media_details.sizes!.medium.source_url }" alt="classic" width="300" height="200" /></p>`,
		} );
		await visit( page, post.link );

		const img = page.getByRole( 'img', { name: 'classic' } );
		await expect( img ).toHaveAttribute( 'src', /\.webp$/ );
		await expectServedAsWebp( request, ( await img.getAttribute( 'src' ) )! );
		await expectImageDecoded( img );
	} );
} );
