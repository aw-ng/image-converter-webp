import { expect, type Locator, type Page } from '@playwright/test';

export const SETTINGS_SLUG = 'image-converter-webp';
export const SETTINGS_PATH = `/wp-admin/admin.php?page=${ SETTINGS_SLUG }`;
export const MORE_PLUGINS_PATH = `/wp-admin/admin.php?page=${ SETTINGS_SLUG }-more-plugins`;

export type CheckboxSetting = 'upload' | 'page_load' | 'logs';

/**
 * Page object for "Image Converter for WebP" settings screen
 * (wp-admin/admin.php?page=image-converter-webp).
 */
export class SettingsPage {
	readonly form: Locator;
	readonly quality: Locator;
	readonly converter: Locator;
	readonly saveButton: Locator;
	readonly notice: Locator;

	constructor( public readonly page: Page ) {
		this.form = page.locator( 'form.badasswp-form' );
		this.quality = this.form.locator( 'input[name="quality"]' );
		this.converter = this.form.locator( 'select[name="converter"]' );
		this.saveButton = this.form.locator( 'button[name="icfw_save_settings"]' );
		this.notice = this.form.locator( '.badasswp-form-notice' );
	}

	checkbox( name: CheckboxSetting ): Locator {
		return this.form.locator( `input[type="checkbox"][name="${ name }"]` );
	}

	async goto() {
		await this.page.goto( SETTINGS_PATH );
		await expect( this.form ).toBeVisible();
	}

	async setCheckbox( name: CheckboxSetting, on: boolean ) {
		await this.checkbox( name ).setChecked( on );
	}

	async save() {
		await Promise.all( [
			this.page.waitForURL( ( url ) => url.searchParams.get( 'page' ) === SETTINGS_SLUG ),
			this.page.waitForResponse( ( r ) => r.request().method() === 'POST' && r.url().includes( SETTINGS_SLUG ) ),
			this.saveButton.click(),
		] );
		await expect( this.notice ).toContainText( 'Settings Saved.' );
	}

	/** Fill the form in one go and save it. */
	async configure( settings: {
		quality?: string;
		converter?: string;
		upload?: boolean;
		page_load?: boolean;
		logs?: boolean;
	} ) {
		await this.goto();
		if ( undefined !== settings.quality ) {
			await this.quality.fill( settings.quality );
		}
		if ( undefined !== settings.converter ) {
			await this.converter.selectOption( settings.converter );
		}
		for ( const name of [ 'upload', 'page_load', 'logs' ] as const ) {
			if ( undefined !== settings[ name ] ) {
				await this.setCheckbox( name, settings[ name ]! );
			}
		}
		await this.save();
	}
}
