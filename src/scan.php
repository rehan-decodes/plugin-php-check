<?php
/**
 * Reads the plugin's files with PHP_CodeSniffer and the PHPCompatibility rules, one at a time.
 * It never runs the plugin's code. Expects $target, one of the versions in php-versions.ts.
 */
use PHP_CodeSniffer\Config;
use PHP_CodeSniffer\Files\LocalFile;
use PHP_CodeSniffer\Runner;

ini_set('memory_limit', '1024M');
error_reporting(E_ERROR);
define('STDIN', fopen('php://memory', 'r'));
define('STDOUT', fopen('php://output', 'w'));
define('STDERR', fopen('php://output', 'w'));

require '/rules/phpcs/autoload.php';
require_once '/rules/compat/PHPCSAliases.php';

$runner         = new Runner();
$runner->config = new Config([
    '-q',
    '--ignore-annotations', // Authors tell scanners to skip some lines. The owner of the site should see them.
    '--standard=/rules/compat/PHPCompatibility',
    '--runtime-set', 'testVersion', $target,
    '--runtime-set', 'installed_paths', '/rules/compat,/rules/utils',
    '--report-width=100',
    '--extensions=php',
    '/plugin',
]);
$runner->init();

$paths = [];
$tree  = new RecursiveIteratorIterator(new RecursiveDirectoryIterator('/plugin', FilesystemIterator::SKIP_DOTS));
foreach ($tree as $file) {
    if ($file->isFile()) {
        $paths[] = $file->getPathname();
    }
}
sort($paths);

$total    = count($paths);
$findings = [];
$unread   = [];
$sent     = 0;
foreach ($paths as $i => $path) {
    $name = substr($path, strlen('/plugin/'));
    if (microtime(true) - $sent > 0.1) {
        $sent = microtime(true);
        post_message_to_js(json_encode(['done' => $i, 'total' => $total, 'file' => $name], JSON_INVALID_UTF8_SUBSTITUTE));
    }

    $file = new LocalFile($path, $runner->ruleset, $runner->config);
    try {
        $file->process();
    } catch (Throwable $e) {
        $unread[] = $name;
        $file->cleanUp();
        continue;
    }

    foreach (['error' => $file->getErrors(), 'warning' => $file->getWarnings()] as $type => $lines) {
        foreach ($lines as $line => $columns) {
            foreach ($columns as $column => $messages) {
                foreach ($messages as $m) {
                    if ($m['source'] === 'Internal.NoCodeFound') {
                        continue; // A template with no PHP in it. Not a problem.
                    }
                    if (strpos($m['source'], 'Internal.') === 0) {
                        $unread[] = $name;
                        continue;
                    }
                    $findings[] = ['file' => $name, 'line' => $line, 'column' => $column, 'type' => $type, 'message' => $m['message'], 'rule' => $m['source']];
                }
            }
        }
    }
    $file->cleanUp();
}

post_message_to_js(json_encode([
    'files'    => $total,
    'findings' => $findings,
    'unread'   => array_values(array_unique($unread)),
    'memory'   => memory_get_peak_usage(true),
], JSON_INVALID_UTF8_SUBSTITUTE));
