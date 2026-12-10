<?php
/**
 * Functions.
 *
 * This class holds reusable utility functions that can be
 * accessed across the plugin.
 *
 * @package ImageConverterWebP
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Get Plugin Options.
 *
 * As the name implies, this function simply grabs the
 * plugin options.
 *
 * @since 1.1.1
 *
 * @param string $option   Plugin option to be retrieved.
 * @param string $fallback Default return value.
 *
 * @return mixed
 */
function icfw_get_settings( $option, $fallback = '' ) {
	return get_option( 'icfw', [] )[ $option ] ?? $fallback;
}

/**
 * Get WebP absolute image.
 *
 * This function checks to see if a WebP absolute image exists and
 * proceeds to return same.
 *
 * @since 1.2.0
 *
 * @param int $image_id Image ID.
 * @return string
 */
function icfw_get_abs_image( $image_id ): string {
	// Bail out, if it is not an image.
	if ( ! wp_attachment_is_image( (int) $image_id ) ) {
		return '';
	}

	// Get default WP absolute image.
	$wp_abs_image = (string) get_attached_file( $image_id );

	// Get WebP absolute image.
	$webp_abs_image = icfw_get_webp_path( $wp_abs_image );

	// Bail out, if it does not exist.
	if ( ! file_exists( $webp_abs_image ) ) {
		return '';
	}

	return $webp_abs_image;
}

/**
 * Get WebP path.
 *
 * This function correctly replaces the extension of the image
 * to `webp`.
 *
 * @since 1.7.0
 *
 * @param string $path Image path.
 * @return string
 */
function icfw_get_webp_path( $path ): string {
	return (string) preg_replace( '/\.[^.\/]+$/', '.webp', $path );
}

/**
 * Activate Options for first time user.
 *
 * This function correctly sets the `page_load` and `upload` option to `on`
 * when the plugin is installed for the first time.
 *
 * @since 1.7.0
 *
 * @return void
 */
function icfw_activate_options_for_first_time_user() {
	$options = get_option( 'icfw', [] );

	if ( empty( icfw_get_settings( 'upload' ) ) ) {
		$options['upload'] = 'on';
	}

	if ( empty( icfw_get_settings( 'page_load' ) ) ) {
		$options['page_load'] = 'on';
	}

	update_option( 'icfw', $options );
	flush_rewrite_rules();
}


/**
 * Get Image relative path ( https://example.com/wp-content/uploads/2026/12/obo.jpeg)
 * from absolute path (/var/www/public_html/wp-content/uploads/2026/12/obo.jpeg)
 *
 * @since 1.8.0
 *
 * @param string $abs_path
 *
 * @return string
 */
function icfw_get_image_rel_path_from_abs_path( $abs_path ): string {
	$upload_dir = wp_upload_dir();
	
	return str_replace( $upload_dir['basedir'], $upload_dir['baseurl'], $abs_path );
}
