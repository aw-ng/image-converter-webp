# End-to-end tests — Image Converter for WebP

Browser and HTTP level tests for the plugin, written with
[Playwright](https://playwright.dev) and
[`@wordpress/e2e-test-utils-playwright`](https://www.npmjs.com/package/@wordpress/e2e-test-utils-playwright),
running against a disposable WordPress started by
[`@wordpress/env`](https://www.npmjs.com/package/@wordpress/env).

Unlike the PHPUnit/WP_Mock unit tests in `/tests`, nothing is mocked here:
real uploads go through WordPress' media pipeline, real WebP files are written
by GD/Imagick, and assertions are made on the files on disk, the HTTP
responses (`image/webp` + RIFF/WEBP signature) and what a visitor's browser
actually decodes.

## Requirements

- Docker
- Node 20+ and Yarn 1
- Composer dependencies installed in the plugin root (`composer install`), the
  plugin will not boot without `vendor/`.

## Running

```bash
# From the plugin root, once:
composer install

# From this folder:
cd e2e
yarn install
npx playwright install chromium
yarn env:start      # WordPress at http://localhost:5460 (admin / password)

yarn test           # headless run
yarn test:headed    # watch it in a browser
yarn test:ui        # Playwright UI mode
yarn report         # open the last HTML report

yarn env:stop       # stop the containers (yarn env:destroy to wipe them)
```

From the plugin root, `yarn e2e:setup` / `yarn e2e:start` / `yarn e2e` /
`yarn e2e:stop` do the same.

To run against another WordPress install, set `WP_BASE_URL`, `WP_USERNAME`
and `WP_PASSWORD`. That site must also load
[`mu-plugins/icfw-e2e-helper.php`](mu-plugins/icfw-e2e-helper.php)
(see below). **Never use a real site**: the suite deletes all media, posts and
non-admin users.

## What is covered

| Spec | Area |
| --- | --- |
| [`upload.spec.ts`](specs/upload.spec.ts) | Conversion on upload: JPG, JPEG and PNG, every generated size, `-scaled` big images and their originals, GIF/PDF handling, duplicate file names, the Media Library uploader UI, the `icfw_convert` action, the "Convert Images on Upload" switch. |
| [`page-load.spec.ts`](specs/page-load.spec.ts) | Conversion on page load: Image block, Gallery block, featured image (`post_thumbnail_html`), `wp_get_attachment_image()` (gallery shortcode), classic content, `src` + `srcset` rewriting, images decoding in the browser, converting only once, native WebP uploads, the "Convert Images on Page Load" switch. |
| [`deletion.spec.ts`](specs/deletion.spec.ts) | WebP clean-up when attachments are deleted (REST and the attachment screen), WebPs made on page load, big images, PDFs, other attachments untouched, `icfw_delete` / `icfw_metadata_delete` actions. |
| [`settings.spec.ts`](specs/settings.spec.ts) | Admin menu and sub-menu, defaults, saving and persisting every setting, sanitising and escaping, nonce and save-button checks, stylesheet loading, the "More Plugins" page. |
| [`conversion-options.spec.ts`](specs/conversion-options.spec.ts) | Conversion quality (effect on file size, defaults, invalid values), GD and Imagick engines, unknown engine fallback. |
| [`logging.spec.ts`](specs/logging.spec.ts) | `icfw_error` logs for failed conversions on upload and page load, logging switched off, no logs for successes or unsupported types. |
| [`media-library.spec.ts`](specs/media-library.spec.ts) | "WebP Image" attachment field (edit screen and media modal), WebP previews in the modal (`wp_prepare_attachment_for_js`), the grid, and a full block-editor flow: upload → publish → the visitor gets WebP. |
| [`activation.spec.ts`](specs/activation.spec.ts) | First activation turns conversion on, settings kept on re-activation, nothing converted while deactivated, existing WebP files kept. |
| [`access-control.spec.ts`](specs/access-control.spec.ts) | Editors, authors and subscribers cannot reach the plugin pages; uploads by non-admins are still converted. |
| [`developer-hooks.spec.ts`](specs/developer-hooks.spec.ts) | `icfw_image_abs_destination`, `icfw_options`, `icfw_converter_engines`, `icfw_form_fields`, `icfw_attachment_html`, `icfw_thumbnail_html`. |

### Known bugs (`test.fail`)

Some tests describe the expected behaviour of a bug that exists today and are
marked with `test.fail( true, '<reason>' )`. Playwright reports them as passing
**as long as they fail**. Once a bug is fixed the test starts passing and
Playwright flags it, so remove the `test.fail` annotation at that point.

| Test | Bug |
| --- | --- |
| deletion › `-scaled` copy and the original of a big image | `icfw_abs` points at the `-scaled` WebP, so the original's WebP is orphaned. |
| deletion › WebP copies of PDF preview images | Deletion bails out for non-image attachments, so PDF preview WebPs are orphaned. |
| page-load › GIF images | Every `<img>` `src` is rewritten to `.webp`, but GIFs are never converted, so the image 404s. |
| page-load › images not in the Media Library | Same, for images outside `wp-content/uploads`. |
| settings › escapes saved values | `Form::get_text_control()` does not `esc_attr()` the saved value. |
| activation › conversion switched off | Re-activation turns "upload" and "page_load" back on. |
| developer hooks › renamed size variations / front-end markup | `icfw_image_abs_destination` is ignored by deletion of sizes and by the `src` rewrite. |

## How it is put together

```
e2e/
├── .wp-env.json             # Isolated WordPress (port 5460), maps the plugin and the helper mu-plugin
├── bin/setup-env.sh         # afterStart: theme, permalinks, blog name
├── bin/generate-fixtures.mjs# Regenerates fixtures/ (the files are committed)
├── fixtures/                # JPG, JPEG, PNG, GIF, WebP, a 2800px JPG and a PDF
├── mu-plugins/
│   └── icfw-e2e-helper.php  # Test-only REST API: options, attachment/disk report, logs, events, hook switches
├── utils/
│   ├── icfw.ts              # `Icfw` client, fixtures, markup helpers, WebP HTTP assertions
│   ├── settings-page.ts     # Page object for the settings screen
│   └── test.ts              # `test` with the `icfw` and `settingsPage` fixtures
├── specs/                   # The tests
├── global-setup.ts          # Logs in once, activates the plugin, resets the site
└── playwright.config.ts
```

**The helper mu-plugin** (`icfw-e2e/v1`, admin only) exists because some
behaviour can't be seen through the UI: which WebP files are on disk, the
`icfw_img`/`icfw_abs` meta data, the `icfw_error` posts (an unregistered post
type), and which plugin actions fired. It also switches on each developer-hook
scenario so the public filters can be tested. It is only mapped into the e2e
environment and is excluded from the plugin build (`.deployignore`).

**State:** every spec resets the site in `beforeEach` (`icfw.resetSite()`):
default options, no media, no posts, no logs, no hooks. Specs share a single
WordPress install, so they run with one worker.

**Isolating upload from page load:** WordPress renders attachment HTML in
several places (including the REST response of an upload), which runs the
page-load filters. Upload specs therefore switch page-load conversion off, so
an upload regression can't be masked by page-load conversion.

The container has GD and Imagick (both with WebP support) but no FFmpeg, so
selecting the **FFMPeg** engine is used to force failed conversions in the
logging specs.
