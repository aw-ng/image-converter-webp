#!/usr/bin/env node
/**
 * Generate the image fixtures used by the e2e suite.
 *
 * The generated files are committed to the repo, so you only need to run this
 * if you want to change or regenerate them. PNGs are encoded with Node's zlib
 * (no dependencies); JPG/JPEG/GIF variants are produced with macOS `sips`.
 *
 * Usage: node ./bin/generate-fixtures.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const FIXTURES = join( dirname( fileURLToPath( import.meta.url ) ), '..', 'fixtures' );

// CRC32 (PNG chunk checksums).
const CRC_TABLE = new Uint32Array( 256 ).map( ( _, n ) => {
	let c = n;
	for ( let k = 0; k < 8; k++ ) {
		c = c & 1 ? 0xedb88320 ^ ( c >>> 1 ) : c >>> 1;
	}
	return c >>> 0;
} );

const crc32 = ( buf ) => {
	let c = 0xffffffff;
	for ( const byte of buf ) {
		c = CRC_TABLE[ ( c ^ byte ) & 0xff ] ^ ( c >>> 8 );
	}
	return ( c ^ 0xffffffff ) >>> 0;
};

const chunk = ( type, data ) => {
	const len = Buffer.alloc( 4 );
	len.writeUInt32BE( data.length );
	const body = Buffer.concat( [ Buffer.from( type, 'ascii' ), data ] );
	const crc = Buffer.alloc( 4 );
	crc.writeUInt32BE( crc32( body ) );
	return Buffer.concat( [ len, body, crc ] );
};

/**
 * Build a deterministic RGB PNG: a colour gradient with soft "texture" so
 * that the WebP quality setting has a measurable effect on output size.
 */
const makePng = ( width, height, seed = 1 ) => {
	let state = seed;
	const rand = () => {
		state = ( state * 1664525 + 1013904223 ) >>> 0;
		return state / 0xffffffff;
	};

	const raw = Buffer.alloc( ( width * 3 + 1 ) * height );
	let o = 0;
	for ( let y = 0; y < height; y++ ) {
		raw[ o++ ] = 0; // Filter: none.
		for ( let x = 0; x < width; x++ ) {
			const noise = ( rand() - 0.5 ) * 10;
			const wave = Math.sin( x / 23 ) * Math.cos( y / 17 ) * 30;
			raw[ o++ ] = Math.max( 0, Math.min( 255, ( x / width ) * 255 + noise + wave ) );
			raw[ o++ ] = Math.max( 0, Math.min( 255, ( y / height ) * 255 + noise - wave ) );
			raw[ o++ ] = Math.max( 0, Math.min( 255, 128 + noise + wave ) );
		}
	}

	const ihdr = Buffer.alloc( 13 );
	ihdr.writeUInt32BE( width, 0 );
	ihdr.writeUInt32BE( height, 4 );
	ihdr[ 8 ] = 8; // Bit depth.
	ihdr[ 9 ] = 2; // Colour type: RGB.

	return Buffer.concat( [
		Buffer.from( [ 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a ] ),
		chunk( 'IHDR', ihdr ),
		chunk( 'IDAT', deflateSync( raw, { level: 9 } ) ),
		chunk( 'IEND', Buffer.alloc( 0 ) ),
	] );
};

const sips = ( format, src, dest ) =>
	execFileSync( 'sips', [ '-s', 'format', format, '-s', 'formatOptions', '80', src, '--out', dest ], {
		stdio: 'ignore',
	} );

mkdirSync( FIXTURES, { recursive: true } );
const tmp = join( FIXTURES, '.tmp.png' );

const images = [
	// [ file, width, height, format ]
	[ 'sample-jpg.jpg', 1200, 800, 'jpeg' ],
	[ 'sample-jpeg.jpeg', 900, 600, 'jpeg' ],
	[ 'sample-png.png', 800, 560, 'png' ],
	[ 'sample-gif.gif', 400, 300, 'gif' ],
	// Larger than WP's `big_image_size_threshold` (2560px) => "-scaled" copy.
	[ 'sample-large.jpg', 2800, 1800, 'jpeg' ],
];

images.forEach( ( [ file, width, height, format ], i ) => {
	const png = makePng( width, height, i + 1 );
	if ( 'png' === format ) {
		writeFileSync( join( FIXTURES, file ), png );
		return;
	}
	writeFileSync( tmp, png );
	sips( format, tmp, join( FIXTURES, file ) );
} );
rmSync( tmp, { force: true } );

// A native WebP upload (needs `cwebp`, e.g. `brew install webp`).
execFileSync( 'cwebp', [ '-quiet', '-q', '75', '-resize', '900', '600', join( FIXTURES, 'sample-jpeg.jpeg' ), '-o', join( FIXTURES, 'sample-webp.webp' ) ] );

// A minimal, valid single-page PDF (a non-image attachment).
const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj
trailer << /Root 1 0 R >>
%%EOF
`;
writeFileSync( join( FIXTURES, 'sample-document.pdf' ), pdf );

// eslint-disable-next-line no-console
console.log( `Fixtures written to ${ FIXTURES }` );
