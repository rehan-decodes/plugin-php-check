# Contributing

The most useful report is a wrong result: a finding that isn't a problem, or a problem the scan missed. Open an issue with the few lines of code that show it. Please don't paste code from a paid plugin or data from a client's site.

Many of these belong to [PHPCompatibility](https://github.com/PHPCompatibility/PHPCompatibility), which writes the rules. If the normal `phpcs` command gives the same wrong result, report it there and everyone gets the fix.

To run the tests you need Node 24, PHP 8.3 and Composer:

```bash
npm ci
npm run rules
npm test
npx playwright install chromium
npm run build
npm run test:e2e
```

To add a case:

- **A list that can't be read:** add it to `tests/parse.test.ts`, watch it fail, then change `src/parse.ts`.
- **A wrong place in the order:** add it to `tests/order.test.ts`, then change `src/order.ts`.
- **A scan problem:** run `npm run truth -- 8.5 path/to/plugin.zip`. It scans the same zip in the browser and with `phpcs`, and prints every difference. There should be none.

`npm run artifact` builds a demo with eight invented plugins as one file, `dist-artifact/index.html`, for a Claude artifact. It uses the same order rules as the tool. Its text and plugins are in `artifact/`, and the browser tests run on that file too.
