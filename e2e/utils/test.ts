import { test as base, expect } from '@wordpress/e2e-test-utils-playwright';

import { Icfw } from './icfw';
import { SettingsPage } from './settings-page';

type Fixtures = {
	settingsPage: SettingsPage;
};

type WorkerFixtures = {
	icfw: Icfw;
};

/**
 * The suite's `test`: WordPress' Playwright fixtures (admin, editor,
 * requestUtils, pageUtils...) plus the plugin-specific `icfw` client and the
 * `settingsPage` page object.
 */
export const test = base.extend< Fixtures, WorkerFixtures >( {
	icfw: [
		async ( { requestUtils }, use ) => {
			await use( new Icfw( requestUtils ) );
		},
		{ scope: 'worker' },
	],
	settingsPage: async ( { page }, use ) => {
		await use( new SettingsPage( page ) );
	},
} );

export { expect };
