<?php
/**
 * Plugin Name: ICFW E2E Helper
 * Description: Test-only helpers for the Image Converter for WebP e2e suite. NEVER install on a real site.
 *
 * This file is mapped into the e2e wp-env instance only (see e2e/.wp-env.json).
 * It exposes a small, admin-only REST API under `icfw-e2e/v1` that lets the
 * Playwright suite:
 *
 * - read/write/reset the plugin's `icfw` option,
 * - inspect an attachment's WebP meta data and which WebP files exist on disk,
 * - read/clear the `icfw_error` log posts written by the Logger service,
 * - switch on the plugin's developer hooks (filters/actions) one by one,
 * - re-run the plugin's activation routine.
 *
 * @package ImageConverterWebP
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

const ICFW_E2E_HOOKS_OPTION  = 'icfw_e2e_hooks';
const ICFW_E2E_EVENTS_OPTION = 'icfw_e2e_events';

/**
 * Is a given developer hook scenario switched on?
 *
 * @param string $hook Scenario key.
 * @return bool
 */
function icfw_e2e_hook_enabled( string $hook ): bool {
	return in_array( $hook, (array) get_option( ICFW_E2E_HOOKS_OPTION, [] ), true );
}

/**
 * Record a fired plugin action so the suite can assert on it.
 *
 * @param string  $action Action name.
 * @param mixed[] $args   Action args.
 * @return void
 */
function icfw_e2e_record_event( string $action, array $args ): void {
	$events   = (array) get_option( ICFW_E2E_EVENTS_OPTION, [] );
	$events[] = [
		'action' => $action,
		'args'   => array_map(
			static fn( $arg ) => is_wp_error( $arg ) ? [ 'error' => $arg->get_error_message() ] : $arg,
			$args
		),
	];
	update_option( ICFW_E2E_EVENTS_OPTION, $events, false );
}

/**
 * Developer hook scenarios, toggled by the suite.
 */
add_action(
	'plugins_loaded',
	static function () {
		// Always record the plugin's own actions (cheap, test-only).
		foreach ( [ 'icfw_convert', 'icfw_delete', 'icfw_metadata_delete' ] as $action ) {
			add_action(
				$action,
				static function ( ...$args ) use ( $action ) {
					icfw_e2e_record_event( $action, $args );
				},
				100,
				2
			);
		}

		// `icfw_image_abs_destination`: rename the generated WebP.
		add_filter(
			'icfw_image_abs_destination',
			static function ( $abs_dest ) {
				return icfw_e2e_hook_enabled( 'abs_destination' )
					? str_replace( '.webp', '-icfw-e2e.webp', $abs_dest )
					: $abs_dest;
			},
			10,
			1
		);

		// `icfw_options`: force a very low conversion quality.
		add_filter(
			'icfw_options',
			static function ( $options ) {
				if ( icfw_e2e_hook_enabled( 'options_low_quality' ) ) {
					$options['quality'] = 5;
				}
				return $options;
			}
		);

		// `icfw_converter_engines`: add a custom engine to the settings dropdown.
		add_filter(
			'icfw_converter_engines',
			static function ( $engines ) {
				if ( icfw_e2e_hook_enabled( 'converter_engines' ) ) {
					$engines['vips'] = 'Vips (e2e)';
				}
				return $engines;
			}
		);

		// `icfw_form_fields`: add a custom field group to the settings page.
		add_filter(
			'icfw_form_fields',
			static function ( $fields ) {
				if ( icfw_e2e_hook_enabled( 'form_fields' ) ) {
					$fields['icfw_e2e_options'] = [
						'heading'  => 'E2E Options',
						'controls' => [
							'icfw_e2e_text' => [
								'control'     => 'text',
								'placeholder' => 'E2E placeholder',
								'label'       => 'E2E Custom Field',
								'summary'     => 'Added through icfw_form_fields.',
							],
						],
					];
				}
				return $fields;
			}
		);

		// `icfw_attachment_html` & `icfw_thumbnail_html`: tag the rendered HTML.
		add_filter(
			'icfw_attachment_html',
			static function ( $html, $id ) {
				return icfw_e2e_hook_enabled( 'attachment_html' )
					? str_replace( '<img ', sprintf( '<img data-icfw-e2e-attachment="%d" ', $id ), $html )
					: $html;
			},
			10,
			2
		);
		add_filter(
			'icfw_thumbnail_html',
			static function ( $html, $id ) {
				return icfw_e2e_hook_enabled( 'thumbnail_html' )
					? str_replace( '<img ', sprintf( '<img data-icfw-e2e-thumbnail="%d" ', $id ), $html )
					: $html;
			},
			10,
			2
		);
	},
	20
);

/**
 * List the WebP files the plugin is expected to have produced for an attachment.
 *
 * @param int $id Attachment ID.
 * @return mixed[]
 */
function icfw_e2e_attachment_report( int $id ): array {
	$uploads  = wp_upload_dir();
	$file     = (string) get_attached_file( $id );
	$metadata = wp_get_attachment_metadata( $id );
	$dir      = trailingslashit( dirname( $file ) );
	$to_url   = static fn( $path ) => str_replace( $uploads['basedir'], $uploads['baseurl'], $path );
	$to_webp  = static fn( $path ) => (string) preg_replace( '/\.[^.\/]+$/', '.webp', $path );

	$files = [];

	// All intermediate sizes (for PDFs this includes a `full` preview image).
	foreach ( (array) ( $metadata['sizes'] ?? [] ) as $size => $data ) {
		$files[ $size ] = $dir . $data['file'];
	}

	// The attached file (the "-scaled" copy for big images, or the PDF itself).
	$files[ isset( $files['full'] ) ? 'attached' : 'full' ] = $file;

	// The original upload, when WP has scaled the image down.
	if ( ! empty( $metadata['original_image'] ) ) {
		$files['original'] = $dir . $metadata['original_image'];
	}

	$report = [];
	foreach ( $files as $size => $path ) {
		$webp            = $to_webp( $path );
		$report[ $size ] = [
			'source'      => $path,
			'source_url'  => $to_url( $path ),
			'webp'        => $webp,
			'webp_url'    => $to_url( $webp ),
			'webp_exists' => file_exists( $webp ),
			'webp_size'   => file_exists( $webp ) ? filesize( $webp ) : 0,
			'webp_mime'   => file_exists( $webp ) ? wp_get_image_mime( $webp ) : '',
		];
	}

	// Any other WebP file sitting next to the upload that belongs to it
	// (e.g. ones renamed through `icfw_image_abs_destination`).
	$basename = pathinfo( $file, PATHINFO_FILENAME );
	$basename = preg_replace( '/-scaled$/', '', $basename );
	$related  = array_filter( (array) glob( $dir . $basename . '*.webp' ) );

	$abs = get_post_meta( $id, 'icfw_abs', true );

	return [
		'id'              => $id,
		'mime'            => get_post_mime_type( $id ),
		'attached_file'   => $file,
		'url'             => wp_get_attachment_url( $id ),
		'icfw_img'        => get_post_meta( $id, 'icfw_img', true ),
		'icfw_abs'        => $abs,
		'icfw_abs_exists' => $abs ? file_exists( $abs ) : false,
		'sizes'           => $report,
		'webp_on_disk'    => array_values( array_map( $to_url, $related ) ),
	];
}

add_action(
	'rest_api_init',
	static function () {
		$ns    = 'icfw-e2e/v1';
		$admin = static fn() => current_user_can( 'manage_options' );

		// Plugin options (wrapped, so that a missing option serialises as `null`).
		register_rest_route(
			$ns,
			'/options',
			[
				[
					'methods'             => 'GET',
					'permission_callback' => $admin,
					'callback'            => static fn() => rest_ensure_response( [ 'options' => get_option( 'icfw', null ) ] ),
				],
				[
					'methods'             => 'POST',
					'permission_callback' => $admin,
					'callback'            => static function ( WP_REST_Request $request ) {
						$options = $request->get_param( 'options' );
						if ( null === $options ) {
							delete_option( 'icfw' );
						} else {
							update_option( 'icfw', (array) $options );
						}
						return rest_ensure_response( [ 'options' => get_option( 'icfw', null ) ] );
					},
				],
			]
		);

		// Re-run the plugin activation routine (the real activation hook callback).
		register_rest_route(
			$ns,
			'/activate',
			[
				'methods'             => 'POST',
				'permission_callback' => $admin,
				'callback'            => static function () {
					icfw_activate_options_for_first_time_user();
					return rest_ensure_response( [ 'options' => get_option( 'icfw', null ) ] );
				},
			]
		);

		// Attachment WebP report.
		register_rest_route(
			$ns,
			'/attachment/(?P<id>\d+)',
			[
				'methods'             => 'GET',
				'permission_callback' => $admin,
				'callback'            => static fn( WP_REST_Request $r ) => rest_ensure_response(
					icfw_e2e_attachment_report( (int) $r['id'] )
				),
			]
		);

		// Check arbitrary upload paths (used after an attachment is deleted).
		register_rest_route(
			$ns,
			'/files',
			[
				'methods'             => 'POST',
				'permission_callback' => $admin,
				'callback'            => static function ( WP_REST_Request $request ) {
					$basedir = realpath( wp_upload_dir()['basedir'] );
					$result  = [];
					foreach ( (array) $request->get_param( 'paths' ) as $path ) {
						$real = realpath( dirname( (string) $path ) );
						// Only answer for paths inside the uploads folder.
						$result[ $path ] = $real && 0 === strpos( $real, (string) $basedir ) && file_exists( $path );
					}
					return rest_ensure_response( $result );
				},
			]
		);

		// Error logs written by the Logger service.
		register_rest_route(
			$ns,
			'/logs',
			[
				[
					'methods'             => 'GET',
					'permission_callback' => $admin,
					'callback'            => static function () {
						$posts = get_posts(
							[
								'post_type'      => 'icfw_error',
								'post_status'    => 'any',
								'posts_per_page' => -1,
								'orderby'        => 'ID',
								'order'          => 'ASC',
							]
						);
						return rest_ensure_response(
							array_map(
								static fn( $p ) => [
									'id'      => $p->ID,
									'title'   => $p->post_title,
									'content' => $p->post_content,
									'status'  => $p->post_status,
								],
								$posts
							)
						);
					},
				],
				[
					'methods'             => 'DELETE',
					'permission_callback' => $admin,
					'callback'            => static function () {
						$ids = get_posts(
							[
								'post_type'      => 'icfw_error',
								'post_status'    => 'any',
								'posts_per_page' => -1,
								'fields'         => 'ids',
							]
						);
						foreach ( $ids as $id ) {
							wp_delete_post( $id, true );
						}
						return rest_ensure_response( [ 'deleted' => count( $ids ) ] );
					},
				],
			]
		);

		// Recorded plugin actions (icfw_convert, icfw_delete, icfw_metadata_delete).
		register_rest_route(
			$ns,
			'/events',
			[
				[
					'methods'             => 'GET',
					'permission_callback' => $admin,
					'callback'            => static fn() => rest_ensure_response( (array) get_option( ICFW_E2E_EVENTS_OPTION, [] ) ),
				],
				[
					'methods'             => 'DELETE',
					'permission_callback' => $admin,
					'callback'            => static function () {
						delete_option( ICFW_E2E_EVENTS_OPTION );
						return rest_ensure_response( [] );
					},
				],
			]
		);

		// Developer hook scenarios.
		register_rest_route(
			$ns,
			'/hooks',
			[
				'methods'             => 'POST',
				'permission_callback' => $admin,
				'callback'            => static function ( WP_REST_Request $request ) {
					update_option( ICFW_E2E_HOOKS_OPTION, array_values( (array) $request->get_param( 'hooks' ) ) );
					return rest_ensure_response( get_option( ICFW_E2E_HOOKS_OPTION ) );
				},
			]
		);
	}
);
