#!/usr/bin/env bash
#
# Runs after `wp-env start` for the e2e environment.
# Prepares a predictable WordPress install for the e2e suite.
#
set -e

wp() {
	npx wp-env run cli --env-cwd=/var/www/html wp "$@"
}

# Pin a bundled block theme so markup assertions are stable across WP releases.
wp theme activate twentytwentyfive

wp rewrite structure '/%postname%/' --hard
wp option update blogname "ICFW E2E"
wp option update blogdescription "Image Converter for WebP - e2e"

# Uploads go into year/month folders (WordPress default), which the suite expects.
wp option update uploads_use_yearmonth_folders 1

# Report the GD/WebP capability of the container; the suite depends on it.
wp eval 'echo "GD WebP support: " . ( function_exists( "imagewebp" ) ? "yes" : "NO" ) . PHP_EOL;'
