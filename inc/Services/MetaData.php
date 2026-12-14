<?php
/**
 * MetaData Class.
 *
 * This class handles the creation of meta data
 * for WebP converted images.
 *
 * @package ImageConverterWebP
 */

namespace ImageConverterWebP\Services;

use ImageConverterWebP\Abstracts\Service;
use ImageConverterWebP\Interfaces\Kernel;

class MetaData extends Service implements Kernel {
	/**
	 * Bind to WP.
	 *
	 * @since 1.2.0
	 *
	 * @return void
	 */
	public function register(): void {
		add_action( 'icfw_convert', [ $this, 'add_webp_meta_to_attachment' ], 10, 2 );
		add_action( 'icfw_convert', [ $this, 'add_webp_for_scaled_images' ], 10, 2 );
		add_action( 'icfw_delete', [ $this, 'delete_webp_meta_from_attachment' ], 10, 2 );
		add_filter( 'icfw_image_abs_destination', [ $this, 'save_filtered_abs_destination' ], 99, 3 );
	}

	/**
	 * Delete post meta `icfw_img` and `icfw_abs`.
	 *
	 * @since 1.8.0
	 *
	 * @param string|\WP_Error $webp          WebP's absolute path.
	 * @param int              $attachment_id Image ID.
	 *
	 * @return void
	 */
	public function delete_webp_meta_from_attachment( $webp, $attachment_id ): void {
		// Bail out early, if not an attachment post type.
		if ( 'attachment' !== get_post_type( $attachment_id ) ) {
			return;
		}

		delete_post_meta( (int) $attachment_id, 'icfw_img' );
		delete_post_meta( (int) $attachment_id, 'icfw_abs' );
	}

	/**
	 * Save filtered value of the image's absolute destination path.
	 *
	 * This is responsible for saving the absolute path after
	 * `icfw_image_abs_destination` has been applied.
	 *
	 * @since 1.8.0
	 *
	 * @param string $abs_dest    WebP's absolute path.
	 * @param string $abs_src     real image absolute source.
	 * @param string $extension   Image extension.
	 *
	 * @return string
	 */
	public function save_filtered_abs_destination( $abs_dest, $abs_src, $extension ): string {
		$img_url = icfw_get_image_rel_path_from_abs_path( $abs_src );
		update_post_meta( attachment_url_to_postid( $img_url ), 'icfw_abs', $abs_dest );

		return $abs_dest;
	}

	/**
	 * Add WebP meta to Attachment.
	 *
	 * This is responsible for creating meta data or logging errors
	 * depending on the conversion result ($webp).
	 *
	 * @since 1.2.0
	 *
	 * @param string|\WP_Error $webp          WebP's relative path.
	 * @param int              $attachment_id Image ID.
	 *
	 * @return void
	 */
	public function add_webp_meta_to_attachment( $webp, $attachment_id ): void {
		// Bail out early, if \WP_Error.
		if ( is_wp_error( $webp ) ) {
			return;
		}

		// Save only if WebP image is not scaled.
		if ( ! preg_match( '/\-\d{3,4}x\d{3,4}.webp$/', $webp ) ) {
			error_log( $webp );
			update_post_meta( $attachment_id, 'icfw_img', $webp );
		}
	}

	/**
	 * Add WebP meta for WP Scaled Images.
	 *
	 * This is responsible for creating WebP images for WP scaled
	 * images (if any).
	 *
	 * @since 1.3.0
	 *
	 * @param string|\WP_Error $webp          WebP's relative path.
	 * @param int              $attachment_id Image ID.
	 *
	 * @return void
	 */
	public function add_webp_for_scaled_images( $webp, $attachment_id ): void {
		// Bail out early, if \WP_Error.
		if ( is_wp_error( $webp ) ) {
			return;
		}

		$image_url = (string) wp_get_attachment_url( $attachment_id );

		if ( false === strpos( $image_url, '-scaled' ) ) {
			return;
		}

		$this->converter->convert( (int) $attachment_id, $image_url );
	}
}
