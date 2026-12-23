# Stack rules

## Astro and security

- `security.checkOrigin` is on: scripted POSTs need `-H 'Sec-Fetch-Site: same-origin'` (environment.md). Don't add a
  custom origin check.
- CSP lives in `astro.config.mjs`. Inline-script hashes are computed there (`themeHash`); `insertScriptHash` from a
  layout has no effect. The file is `@ts-check`: type a hash as ``/** @type {`sha256-${string}`} */``.
- Env vars are declared in `env.schema` in `astro.config.mjs`; read them through `astro:env/server`. Script-only vars (`PORT`,
  `HOST`, backup settings) stay out of it. Adding one: see shipping.md, Docs upkeep.

## Portability

- `src/**` must run on Cloudflare Workers later (D1, R2). Biome bans `node:*` imports and `process` there
  (`noNodejsModules`, `noProcessGlobal`); Node-only code goes in `src/lib/server/node/**`. Pass dependencies in
  (`Storage`, `Db`) instead of reaching for Node APIs.
- Platform seam: `context.ts` gets `openDb` / `openStorage` from `#platform` (`package.json` `imports`, Node file by
  default). Platform code lives only in `src/lib/server/node/**` and (from the Cloudflare phase)
  `src/lib/server/cloudflare/**`; nothing else imports them. `Db` in `db/client.ts` is driver-neutral: it names no
  driver module (`test/db/client.test.ts`), and shared code uses no `ResultSet`/`$client`.
- Production data moves by whole copies (`pull-prod.mjs`, `push-to-cf.mjs`), never by synchronization: one side is
  authoritative at a time. Text the public can write must refuse NUL characters (`contact-form.ts`): D1's SQL export
  cannot carry them, so one would break every later pull.

## Database

- Schema: `src/lib/server/db/schema.ts`. Generate with `pnpm db:generate --name <change>`; drizzle writes
  `drizzle/<UTC YYYYMMDDHHmmss>_<change>.sql`. Never hand-edit `drizzle/` or rename its files.
- `pnpm dev` doesn't migrate; `node scripts/migrate.mjs` does (environment.md).
- drizzle's `exists()` doesn't parenthesise a `sql` fragment: write the raw ``sql`exists (select …)` `` instead.
- SQLite `LIKE` folds case for ASCII only, so `É`/`é` and Vietnamese capitals don't match their lowercase. Escape
  user input with `likePattern()` (`src/lib/server/content/public.ts`).
- New table: add it to `test/db/schema.test.ts`.

## i18n and design

- Locales `en`, `fr`, `vi`. Dictionaries: `src/lib/i18n/dictionaries/{en,fr,vi}.ts`; `fr` and `vi` are typed as
  `Dictionary`, so a missing key fails `pnpm typecheck`. Add every new key in all three.
- English is the required source for content; other locales are optional translations.
- Never write an `animation` shorthand without a name (`animation: 2s ease` plus a separate `animation-name`): the
  build's minifier (Lightning CSS) turns it into `animation: none`. Use longhands. `pnpm dev` and unit tests don't
  minify, so prove motion in e2e (`e2e/opening-soon.spec.ts`).
- UI work starts from `PRODUCT.md` and `DESIGN.md`. Colour, font and contrast tokens in `DESIGN.md` and
  `src/styles/global.css` move together (`test/design/*`).
