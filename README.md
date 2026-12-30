# Plugin PHP Check

**Find the plugin that breaks before your host changes PHP.**

Your host says the old PHP version is going away. Paste your WordPress plugin list here, choose the new version, and you get an order: what to replace, what to update first, what to update after. Then scan a plugin's code and see the file and line that may cause trouble.

It all happens in the browser. Nothing gets installed on the site you're worried about.

![A plugin list is pasted and the table fills in. One plugin is scanned, then a test plugin with known faults shows an error with its line number](docs/media/demo.gif)

**[Open the tool](https://rehan-decodes.github.io/plugin-php-check/)**. There's no signup.

## Try it in one minute

Press **Use the sample list**, then **Check my plugins**. The sample is a site moving from PHP 8.2 to 8.5:

```text
name,status,update,version
classic-editor,active,none,1.6.7
contact-form-7,active,available,6.1.4
my-custom-plugin,active,none,1.0.0
```

This is what came back on 30 December 2026:

| Plugin | What to do | Why |
|---|---|---|
| Classic Editor | Update before PHP | Version 1.7.0 needs PHP 5.2.4 or newer, so your PHP 8.2 is enough |
| Contact Form 7 | Update after PHP | Version 6.2.7 needs PHP 8.3 or newer, and your site has 8.2 |
| my-custom-plugin | Ask or scan its zip | Not in the WordPress.org directory |

For your own site, run `wp plugin list --format=csv` on the server and paste the answer. The normal table and JSON work too. No command line? Type the names of the plugin folders, one per line.

## How to read a finding

- **Error:** the new PHP no longer has this, or treats it differently. Look at these first.
- **Warning:** it's outdated, or may be a problem. It often still works and fills the error log.
- **No known problems found:** the rules found nothing. That's not a promise that the plugin works.

A finding is a pointer, not proof. Good plugins often check the PHP version before they use an old function, and the scan can't always tell. It also shows lines where the author told scanners to look away, because it's your site.

So use a staging copy. Update there, change PHP there, try the forms and the checkout, and only then touch the live site.

## How it works

```text
your list  ->  WordPress.org plugin data  ->  the order
plugin zip ->  PHP 8.3 in a background worker + the PHPCompatibility rules  ->  file, line, message
```

The scan is the real PHP_CodeSniffer, running on a real PHP that was compiled for the browser. It reads the plugin's code and never runs it.

I checked that against the normal `phpcs` command on the same computer: eleven real plugins, 7,206 PHP files and 63 findings. Every file, line and message was the same on both sides.

## How long it takes

Measured on 30 December 2026 on a laptop with an AMD Ryzen 7 PRO 5850U, in Chromium, while other programs were running. PHP and the rules came from the same laptop, so on a slow connection the first scan takes longer.

| | Time |
|---|---|
| Facts for 10 plugins | 1 to 3 seconds |
| Facts for 60 plugins | 1 to 2 seconds |
| Classic Editor, 1 PHP file, first scan | 4 to 5 seconds |
| Classic Editor, second scan | 2 to 3 seconds |
| Akismet, 29 PHP files | 5 to 8 seconds |
| Contact Form 7, 145 PHP files | 11 to 15 seconds |
| WooCommerce, 3,845 PHP files | about 9 minutes, measured once |

The first scan downloads about 8 MB. Use a computer for big plugins, not a phone. There's a Stop button.

## What it can't do

- It scans the newest version in the directory, not the one on your site. For any other version, drop in its zip.
- The rules are PHPCompatibility 10.0.0-alpha3. That's an alpha. It knows PHP 8.5 and 8.6, which the last stable version from 2019 doesn't.
- "Needs PHP 7.4" is what the author wrote. It's a minimum, and says nothing about newer versions.
- It only reads `.php` files, up to 30 MB per zip. It doesn't do themes.
- It isn't a security check.

If a plugin is too big for the browser, use a scanner that you install, on a staging copy. [Eli's PHP Compatibility Scanner](https://wordpress.org/plugins/eli-php-compatibility-scanner/) and [BrightLeaf Digital's](https://wordpress.org/plugins/brightleaf-digital-php-compatibility-scanner/) are both free.

## Privacy

Plugin names go to WordPress.org to look them up. The PHP dates come from endoflife.date. A zip you drop in stays in your browser, and a test checks that nothing is sent while it's scanned. The page stores nothing and doesn't count what you check.

## Run it yourself

You need Node 24, plus PHP and Composer to pack the rules.

```bash
git clone https://github.com/rehan-decodes/plugin-php-check.git
cd plugin-php-check
npm ci
npm run rules
npm run dev
```

`npm run truth -- 8.5 plugin.zip` scans one zip in the browser and with `phpcs`, and prints every difference.

## Credits

The hard parts are other people's work:

- [PHPCompatibility](https://github.com/PHPCompatibility/PHPCompatibility) and [PHPCSUtils](https://github.com/PHPCSStandards/PHPCSUtils), the rules (LGPL-3.0-or-later)
- [PHP_CodeSniffer](https://github.com/PHPCSStandards/PHP_CodeSniffer), the scanner (BSD-3-Clause)
- [WordPress Playground](https://github.com/WordPress/wordpress-playground), PHP for the browser (GPL-2.0-or-later)

There are other checks you can use without installing anything. [AheadHost's PHP checker](https://www.aheadhostllc.com/tools/php-checker/) reads code you paste in. [WebAloha's readiness checker](https://webaloha.co/tools/wordpress-php-upgrade-readiness-checker/) reads your Site Health report and plugin list.

All licences are in `licences.txt`, which `npm run rules` makes and the site serves.

## License

GPL-3.0-or-later. Made by [Rehan Ur Rashid](https://rehanurrashid.com). There's more on [the project page](https://rehanurrashid.com/open-source/php-compatibility-checker/), and it's the "Prove" step of the [Prove and Undo playbook](https://github.com/rehan-decodes/prove-and-undo).

Not affiliated with WordPress.
