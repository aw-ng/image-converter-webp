import { expect, type APIRequestContext } from '@playwright/test';
import type { RequestUtils } from '@wordpress/e2e-test-utils-playwright';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const FIXTURES_DIR = path.join( __dirname, '..', 'fixtures' );

export const FIXTURES = {
	jpg: { file: 'sample-jpg.jpg', mime: 'image/jpeg' },
	jpeg: { file: 'sample-jpeg.jpeg', mime: 'image/jpeg' },
	png: { file: 'sample-png.png', mime: 'image/png' },
	gif: { file: 'sample-gif.gif', mime: 'image/gif' },
	large: { file: 'sample-large.jpg', mime: 'image/jpeg' },
	webp: { file: 'sample-webp.webp', mime: 'image/webp' },
	pdf: { file: 'sample-document.pdf', mime: 'application/pdf' },
} as const;

export type FixtureKey = keyof typeof FIXTURES;

/** Shape of the plugin's `icfw` option. */
export type IcfwOptions = Partial< {
	quality: string;
	converter: string;
	upload: string;
	page_load: string;
	logs: string;
	[ key: string ]: string;
} >;

/** Options right after a fresh activation (see `icfw_activate_options_for_first_time_user`). */
export const DEFAULT_OPTIONS: IcfwOptions = { upload: 'on', page_load: 'on' };

export type HookScenario =
	| 'abs_destination'
	| 'options_low_quality'
	| 'converter_engines'
	| 'form_fields'
	| 'attachment_html'
	| 'thumbnail_html';

export type SizeReport = {
	source: string;
	source_url: string;
	webp: string;
	webp_url: string;
	webp_exists: boolean;
	webp_size: number;
	webp_mime: string | false;
};

export type AttachmentReport = {
	id: number;
	mime: string;
	attached_file: string;
	url: string;
	icfw_img: string;
	icfw_abs: string;
	icfw_abs_exists: boolean;
	sizes: Record< string, SizeReport >;
	webp_on_disk: string[];
};

export type Media = {
	id: number;
	source_url: string;
	mime_type: string;
	media_details: {
		width?: number;
		height?: number;
		file?: string;
		original_image?: string;
		sizes?: Record< string, { source_url: string; file: string; width: number } >;
	};
};

export type IcfwEvent = { action: string; args: unknown[] };

let uniq = 0;

/**
 * Thin client for the e2e helper mu-plugin (`icfw-e2e/v1`) plus WordPress
 * REST shortcuts used across the suite.
 */
export class Icfw {
	constructor( public readonly requestUtils: RequestUtils ) {}

	private rest< T >( method: 'GET' | 'POST' | 'DELETE', route: string, data?: object ): Promise< T > {
		return this.requestUtils.rest< T >( { method, path: `/icfw-e2e/v1${ route }`, data } );
	}

	async assertHelperInstalled() {
		try {
			await this.rest( 'GET', '/options' );
		} catch ( e ) {
			throw new Error(
				'The ICFW e2e helper mu-plugin is not reachable. Start the environment from the e2e folder ' +
					'(`yarn env:start`) so that `mu-plugins/icfw-e2e-helper.php` is mapped.\n' +
					String( e )
			);
		}
	}

	/* ------------------------------------------------------------------ */
	/* Options                                                             */
	/* ------------------------------------------------------------------ */

	async getOptions() {
		return ( await this.rest< { options: IcfwOptions | null } >( 'GET', '/options' ) ).options;
	}

	/** Replace the whole `icfw` option. Pass `null` to delete it. */
	async setOptions( options: IcfwOptions | null ) {
		return ( await this.rest< { options: IcfwOptions | null } >( 'POST', '/options', { options } ) ).options;
	}

	/** Merge `options` into the current `icfw` option. */
	async updateOptions( options: IcfwOptions ) {
		const current = ( await this.getOptions() ) ?? {};
		return this.setOptions( { ...current, ...options } );
	}

	resetOptions() {
		return this.setOptions( { ...DEFAULT_OPTIONS } );
	}

	/** Run the plugin's real activation callback. */
	async runActivationRoutine() {
		return ( await this.rest< { options: IcfwOptions } >( 'POST', '/activate' ) ).options;
	}

	/* ------------------------------------------------------------------ */
	/* Media                                                               */
	/* ------------------------------------------------------------------ */

	/**
	 * Upload a fixture through the WP REST API (which runs the exact same
	 * `wp_insert_attachment` / `wp_generate_attachment_metadata` pipeline as
	 * the media uploader). A unique file name is used for each upload so specs
	 * never collide on disk.
	 */
	async upload( key: FixtureKey, name?: string ): Promise< Media > {
		const { file, mime } = FIXTURES[ key ];
		const ext = path.extname( file );
		const base = name ?? `${ path.basename( file, ext ) }-${ Date.now().toString( 36 ) }${ ++uniq }`;

		return this.requestUtils.rest< Media >( {
			method: 'POST',
			path: '/wp/v2/media',
			multipart: {
				file: {
					name: `${ base }${ ext }`,
					mimeType: mime,
					buffer: readFileSync( path.join( FIXTURES_DIR, file ) ),
				},
			},
		} );
	}

	attachment( id: number ) {
		return this.rest< AttachmentReport >( 'GET', `/attachment/${ id }` );
	}

	/** Do these absolute paths (inside uploads) exist on disk? */
	filesExist( paths: string[] ) {
		return this.rest< Record< string, boolean > >( 'POST', '/files', { paths } );
	}

	deleteMedia( id: number ) {
		return this.requestUtils.deleteMedia( id );
	}

	/* ------------------------------------------------------------------ */
	/* Logs, events & developer hooks                                      */
	/* ------------------------------------------------------------------ */

	logs() {
		return this.rest< { id: number; title: string; content: string; status: string }[] >( 'GET', '/logs' );
	}

	clearLogs() {
		return this.rest( 'DELETE', '/logs' );
	}

	events() {
		return this.rest< IcfwEvent[] >( 'GET', '/events' );
	}

	clearEvents() {
		return this.rest( 'DELETE', '/events' );
	}

	setHooks( hooks: HookScenario[] ) {
		return this.rest( 'POST', '/hooks', { hooks } );
	}

	/* ------------------------------------------------------------------ */
	/* Content                                                             */
	/* ------------------------------------------------------------------ */

	createPost( data: { title: string; content: string; featured_media?: number } ) {
		return this.requestUtils.rest< { id: number; link: string } >( {
			method: 'POST',
			path: '/wp/v2/posts',
			data: { status: 'publish', ...data },
		} );
	}

	/* ------------------------------------------------------------------ */
	/* Housekeeping                                                        */
	/* ------------------------------------------------------------------ */

	async resetSite() {
		await this.setHooks( [] );
		await this.resetOptions();
		await this.requestUtils.deleteAllMedia();
		await this.requestUtils.deleteAllPosts();
		await this.clearLogs();
		await this.clearEvents();
	}
}

/* ---------------------------------------------------------------------- */
/* Markup helpers                                                          */
/* ---------------------------------------------------------------------- */

/** Core Image block markup for an attachment (as the block editor saves it). */
export function imageBlock( media: Pick< Media, 'id' | 'source_url' >, size = 'large' ) {
	return (
		`<!-- wp:image {"id":${ media.id },"sizeSlug":"${ size }","linkDestination":"none"} -->\n` +
		`<figure class="wp-block-image size-${ size }"><img src="${ media.source_url }" alt="" class="wp-image-${ media.id }"/></figure>\n` +
		`<!-- /wp:image -->`
	);
}

/** Every URL listed in a `srcset` attribute. */
export function srcsetUrls( srcset: string | null ): string[] {
	return ( srcset ?? '' )
		.split( ',' )
		.map( ( candidate ) => candidate.trim().split( /\s+/ )[ 0 ] )
		.filter( Boolean );
}

/* ---------------------------------------------------------------------- */
/* HTTP assertions                                                         */
/* ---------------------------------------------------------------------- */

/**
 * Assert that `url` is served as a real WebP image: HTTP 200, `image/webp`
 * content type and a RIFF/WEBP file signature.
 */
export async function expectServedAsWebp( request: APIRequestContext, url: string ) {
	expect( url, 'URL should point at a .webp file' ).toMatch( /\.webp$/ );

	const response = await request.get( url );
	expect( response.status(), `${ url } should be served` ).toBe( 200 );
	expect( response.headers()[ 'content-type' ] ).toContain( 'image/webp' );

	const body = await response.body();
	expect( body.subarray( 0, 4 ).toString( 'ascii' ), 'RIFF header' ).toBe( 'RIFF' );
	expect( body.subarray( 8, 12 ).toString( 'ascii' ), 'WEBP signature' ).toBe( 'WEBP' );
}

export async function expectNotServed( request: APIRequestContext, url: string ) {
	const response = await request.get( url );
	expect( response.status(), `${ url } should not exist` ).toBe( 404 );
}
