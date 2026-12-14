<?php

namespace ImageConverterWebP\Tests\Services;

use WP_Mock;
use Mockery;
use Badasswp\WPMockTC\WPMockTestCase;
use ImageConverterWebP\Core\Converter;
use ImageConverterWebP\Services\MetaData;

/**
 * @covers \ImageConverterWebP\Services\MetaData::__construct
 * @covers \ImageConverterWebP\Services\MetaData::register
 * @covers \ImageConverterWebP\Services\MetaData::add_webp_meta_to_attachment
 * @covers \ImageConverterWebP\Services\MetaData::add_webp_for_scaled_images
 * @covers \ImageConverterWebP\Services\MetaData::save_filtered_abs_destination
 * @covers \ImageConverterWebP\Services\MetaData::delete_webp_meta_from_attachment
 * @covers icfw_get_settings
 * @covers icfw_get_image_rel_path_from_abs_path
 */
class MetaDataTest extends WPMockTestCase {
	public MetaData $metadata;

	public function setUp(): void {
		parent::setUp();

		$this->metadata = new MetaData();
	}

	public function tearDown(): void {
		parent::tearDown();
	}

	public function test_register() {
		WP_Mock::expectActionAdded(
			'icfw_convert',
			[ $this->metadata, 'add_webp_meta_to_attachment' ],
			10,
			2
		);

		WP_Mock::expectActionAdded(
			'icfw_convert',
			[ $this->metadata, 'add_webp_for_scaled_images' ],
			10,
			2
		);

		WP_Mock::expectActionAdded(
			'icfw_delete',
			[ $this->metadata, 'delete_webp_meta_from_attachment' ],
			10,
			2
		);

		WP_Mock::expectFilterAdded(
			'icfw_image_abs_destination',
			[ $this->metadata, 'save_filtered_abs_destination' ],
			99,
			3
		);

		$this->metadata->register();

		$this->assertConditionsMet();
	}

	public function test_delete_webp_meta_from_attachment_bails_out_if_not_an_attachment_post_type() {
		WP_Mock::userFunction( 'get_post_type' )
			->with( 1 )
			->andReturn( 'post' );

		$this->metadata->delete_webp_meta_from_attachment( 'https://example.com/wp-content/uploads/2026/12/obo.webp', 1 );

		$this->assertConditionsMet();
	}

	public function test_delete_webp_meta_from_attachment_deletes_post_meta() {
		WP_Mock::userFunction( 'get_post_type' )
			->with( 1 )
			->andReturn( 'attachment' );

		WP_Mock::userFunction( 'delete_post_meta' )
			->with( 1, 'icfw_img' )
			->andReturn( true );

		WP_Mock::userFunction( 'delete_post_meta' )
			->with( 1, 'icfw_abs' )
			->andReturn( true );

		$this->metadata->delete_webp_meta_from_attachment( 'https://example.com/wp-content/uploads/2026/12/obo.webp', 1 );

		$this->assertConditionsMet();
	}

	public function test_save_filtered_abs_destination_returns_same_path() {
		$abs_src  = '/var/www/html/wp-content/uploads/2026/12/sample.jpeg';
		$abs_dest = '/var/www/html/wp-content/uploads/2026/12/sample.webp';

		WP_Mock::userFunction( 'wp_upload_dir' )
			->with()
			->andReturn(
				[
					'basedir' => '/var/www/html/',
					'baseurl' => 'https://example.com/',
				]
			);

		WP_Mock::userFunction( 'attachment_url_to_postid' )
			->with( 'https://example.com/wp-content/uploads/2026/12/sample.jpeg' )
			->andReturn( 1 );

		WP_Mock::userFunction( 'update_post_meta' )
			->with( 1, 'icfw_abs', $abs_dest )
			->andReturn( null );

		$this->assertSame(
			$abs_dest,
			$this->metadata->save_filtered_abs_destination( $abs_dest, $abs_src, '.jpeg' )
		);
	}

	public function test_save_filtered_abs_destination_updates_post_meta() {
		$abs_src  = '/var/www/html/wp-content/uploads/2026/12/sample.jpeg';
		$abs_dest = '/var/www/html/wp-content/uploads/2026/12/sample.webp';

		WP_Mock::userFunction( 'wp_upload_dir' )
			->with()
			->andReturn(
				[
					'basedir' => '/var/www/html/',
					'baseurl' => 'https://example.com/',
				]
			);

		WP_Mock::userFunction( 'attachment_url_to_postid' )
			->with( 'https://example.com/wp-content/uploads/2026/12/sample.jpeg' )
			->andReturn( 1 );

		WP_Mock::userFunction( 'update_post_meta' )
			->with( 1, 'icfw_abs', $abs_dest )
			->andReturn( null );

		$this->metadata->save_filtered_abs_destination( $abs_dest, $abs_src, 'jpeg' );

		$this->assertConditionsMet();
	}

	public function test_add_webp_meta_to_attachment_bails_out_if_is_wp_error() {
		$wp_error = Mockery::mock( \WP_Error::class )->makePartial();
		$wp_error->shouldAllowMockingProtectedMethods();

		$options = [
			'logs' => true,
		];

		$this->metadata->add_webp_meta_to_attachment( $wp_error, 1 );

		$this->assertConditionsMet();
	}

	public function test_add_webp_meta_to_attachment_updates_post_meta() {
		$webp = 'https://example.com/wp-content/uploads/2024/01/sample.webp';

		$options = [
			'logs' => true,
		];

		WP_Mock::userFunction( 'update_post_meta' )
			->once()
			->with( 1, 'icfw_img', 'https://example.com/wp-content/uploads/2024/01/sample.webp' )
			->andReturn( null );

		$this->metadata->add_webp_meta_to_attachment( $webp, 1 );

		$this->assertConditionsMet();
	}

	public function test_add_webp_meta_to_attachment_does_not_updates_post_meta_for_scaled_images() {
		$webp = 'https://example.com/wp-content/uploads/2024/01/sample-150x150.webp';

		$this->metadata->add_webp_meta_to_attachment( $webp, 1 );

		$this->assertConditionsMet();
	}

	public function test_add_webp_for_scaled_images_bails_out_if_is_wp_error() {
		$wp_error = Mockery::mock( \WP_Error::class )->makePartial();
		$wp_error->shouldAllowMockingProtectedMethods();

		$this->metadata->add_webp_for_scaled_images( $wp_error, 1 );

		$this->assertConditionsMet();
	}

	public function test_add_webp_for_scaled_images_bails_out_if_image_is_not_scaled() {
		$webp = 'https://example.com/wp-content/uploads/2024/01/sample.webp';

		WP_Mock::userFunction( 'wp_get_attachment_url' )
			->once()
			->with( 1 )
			->andReturn( 'https://example.com/wp-content/uploads/2024/01/sample.jpg' );

		$this->metadata->add_webp_for_scaled_images( $webp, 1 );

		$this->assertConditionsMet();
	}

	public function test_add_webp_for_scaled_images_passes() {
		$webp = 'https://example.com/wp-content/uploads/2024/01/sample.webp';

		WP_Mock::userFunction( 'wp_get_attachment_url' )
			->once()
			->with( 1 )
			->andReturn( 'https://example.com/wp-content/uploads/2024/01/sample-scaled.jpg' );

		$this->metadata->converter = Mockery::mock( Converter::class )->makePartial();
		$this->metadata->converter->shouldAllowMockingProtectedMethods();

		$this->metadata->converter->shouldReceive( 'convert' )
			->once()
			->with( 1, 'https://example.com/wp-content/uploads/2024/01/sample-scaled.jpg' );

		$this->metadata->add_webp_for_scaled_images( $webp, 1 );

		$this->assertConditionsMet();
	}
}
