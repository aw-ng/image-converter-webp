<?php

namespace ImageConverterWebP\Tests\Admin;

use WP_Mock;
use ImageConverterWebP\Admin\Options;
use Badasswp\WPMockTC\WPMockTestCase;

/**
 * @covers \ImageConverterWebP\Admin\Options::get_form_page
 * @covers \ImageConverterWebP\Admin\Options::get_form_submit
 * @covers \ImageConverterWebP\Admin\Options::get_form_notice
 * @covers \ImageConverterWebP\Admin\Options::get_form_fields
 * @covers \ImageConverterWebP\Core\Converter::get_engines
 */
class OptionsTest extends WPMockTestCase {
	public function setUp(): void {
		parent::setUp();
	}

	public function tearDown(): void {
		parent::tearDown();
	}

	public function test_get_form_page() {
		$form_page = Options::get_form_page();

		$this->assertSame(
			$form_page,
			[
				'title'   => 'Image Converter for WebP',
				'summary' => 'Convert your WordPress JPG/PNG images to WebP formats during runtime.',
				'slug'    => 'image-converter-webp',
				'option'  => 'icfw',
			]
		);
	}

	public function test_get_form_submit() {
		$form_submit = Options::get_form_submit();

		$this->assertSame(
			$form_submit,
			[
				'heading' => 'Actions',
				'button'  => [
					'name'  => 'icfw_save_settings',
					'label' => 'Save Changes',
				],
				'nonce'   => [
					'name'   => 'icfw_settings_nonce',
					'action' => 'icfw_settings_action',
				],
			]
		);
	}

	public function test_get_form_fields() {
		WP_Mock::expectFilter(
			'icfw_converter_engines',
			[
				'gd'      => 'GD',
				'cwebp'   => 'CWebP',
				'ffmpeg'  => 'FFMPeg',
				'imagick' => 'Imagick',
				'gmagick' => 'Gmagick',
			]
		);

		WP_Mock::userFunction( 'sanitize_key' )
			->andReturnUsing( fn( $arg ) => is_string( $arg ) ? $arg : '' );

		$form_fields = Options::get_form_fields();

		$this->assertSame(
			$form_fields,
			[
				'icfw_conv_options' => [
					'heading'  => 'Conversion Options',
					'controls' => [
						'quality'   => [
							'control'     => 'text',
							'placeholder' => '50',
							'label'       => 'Conversion Quality',
							'summary'     => 'e.g. 75',
						],
						'converter' => [
							'control' => 'select',
							'label'   => 'WebP Engine',
							'summary' => 'e.g. Imagick',
							'options' => [
								'gd'      => 'GD',
								'cwebp'   => 'CWebP',
								'ffmpeg'  => 'FFMPeg',
								'imagick' => 'Imagick',
								'gmagick' => 'Gmagick',
							],
						],
					],
				],
				'icfw_img_options'  => [
					'heading'  => 'Image Options',
					'controls' => [
						'upload'    => [
							'control' => 'checkbox',
							'label'   => 'Convert Images on Upload',
							'summary' => 'This is useful for new images.',
						],
						'page_load' => [
							'control' => 'checkbox',
							'label'   => 'Convert Images on Page Load',
							'summary' => 'This is useful for existing images.',
						],
					],
				],
				'icfw_log_options'  => [
					'heading'  => 'Log Options',
					'controls' => [
						'logs' => [
							'control' => 'checkbox',
							'label'   => 'Log errors for Failed Conversions',
							'summary' => 'Enable this option to log errors.',
						],
					],
				],
			]
		);
	}

	public function test_get_form_notice() {
		$form_notice = Options::get_form_notice();

		$this->assertSame(
			$form_notice,
			[
				'label' => 'Settings Saved.',
			]
		);
	}
}
