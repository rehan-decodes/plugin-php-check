// Makes e2e/fixtures/broken-plugin.zip, a small invented plugin with known problems.
import { mkdirSync, writeFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const files = {
  'price-labels/price-labels.php': `<?php
/**
 * Plugin Name: Price Labels (test plugin)
 * Version: 1.4.2
 * Requires PHP: 7.4
 */
require __DIR__ . '/includes/labels.php';

function price_labels_amount( $value ) {
	return (integer) $value;
}
`,
  'price-labels/includes/labels.php': `<?php
function price_labels_text( $text ) {
	return utf8_encode( $text );
}

$price_labels_sort = create_function( '$a,$b', 'return $a - $b;' );

function price_labels_old( $text ) {
	return utf8_decode( $text ); // phpcs:ignore
}
`,
  'price-labels/templates/label.php': '<p>A template with no PHP in it.</p>\n',
  'price-labels/includes/unfinished.php': `<?php
function price_labels_cut( $a {
	return utf8_encode( $a
`,
  'price-labels/readme.txt': 'An invented plugin for the tests of Plugin PHP Check.\n',
};
mkdirSync('e2e/fixtures', { recursive: true });
const zip = zipSync(Object.fromEntries(Object.entries(files).map(([n, t]) => [n, [strToU8(t), { mtime: '2026-01-01T00:00:00' }]])));
writeFileSync('e2e/fixtures/broken-plugin.zip', zip);
