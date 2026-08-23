# Biome nursery/noMisusedPromises + noFloatingPromises: multi-second slowdown on a tiny file

## Summary

With the `project` linter domain enabled and `nursery/noMisusedPromises` /
`nursery/noFloatingPromises` turned on, `biome lint` takes ~4 seconds on a
single 12-line file that only imports `zod` — no other dependency needed.

Removing either the `Omit<...>` on the argument's type, or the two nursery
rules, drops the run to ~40ms.

## Environment

- Biome: `2.5.10` (native binary, confirmed same result bypassing the JS
  wrapper)
- Node: v24.19.0
- macOS, Apple Silicon (arm64)
- `zod`: `^4.4.3`

## Reproduction steps

```sh
npm install
npx biome lint
```

Expect `Checked 3 files in ~4s` (timing varies by machine, but the file
count does not matter — see below).

## Root cause (as far as we could isolate it)

The trigger is a **call expression where an argument's type is
`Omit<z.infer<typeof someZodObjectSchema>, K>`**. `src/index.ts`:

```ts
import * as z from 'zod/v4'

const Schema = z.object({ id: z.number(), a: z.boolean() })
type Payload = z.infer<typeof Schema>
type SignPayload = Omit<Payload, 'a'>

declare function sign(payload: unknown): string

export function signJWT(payload: SignPayload): string {
  return sign(payload)
}
```

We found this while investigating why `biome lint` took ~5s on an 80-file,
99-file TypeScript project (a Fastify/Prisma API), where every `pnpm lint`
invocation paid this cost. Isolation steps and findings, in order:

1. **Not proportional to file count.** Linting 34 files, 46 files, or 80
   files all took the same ~3.5-4s. Linting any 2 files (even two unrelated,
   otherwise-instant files) also took ~3-4s. Linting **1** file took ~200ms.
   This ruled out per-file cost and pointed at something that only
   activates for multi-file runs (the project-wide scanner/semantic model).
2. **Not GritQL plugins, VCS integration, `noRestrictedDependencies`, or
   the formatter** — toggling each of these independently in
   `biome.jsonc` / via CLI flags made no measurable difference.
3. **`--profile-type-inference`** (undocumented in `--help` for 2.5.10, but
   present) pinpointed it precisely:
   ```
   Requests by consumer (top 5 of 10 groups; 106 source records)
   1. Promise-returning function classification <- nursery/noMisusedPromises
     time: total 2.754s, 39 runs, average 70.627ms, max 2.754s
     hottest origin: src/config.ts:2951..2958   (a getSigner(...)(payload) call)

   Query bodies (top 8 of 10 groups; 196 source records)
   1. Promises / infer_expression_function_returns_promise
     time: total 2.754s, 39 runs, average 70.625ms, max 2.754s
     top consumer: Promise-returning function classification <- nursery/noMisusedPromises
   2. Lookups / infer_local_type
     time: total 141.827ms, 209 runs, average 678.598µs, max 21.511ms
     top consumer: Promise-returning function classification <- nursery/noMisusedPromises
     hottest source: node_modules/.../zod@4.4.3/node_modules/zod/v4/classic/schemas.d.cts
   ```
   A **single** classification run maxed out at 2.754s — essentially the
   entire cost of the whole invocation concentrated in one call-expression
   check, and the hottest underlying source was Zod's own `.d.cts` type
   declarations.
4. **`--skip=nursery/noMisusedPromises` (CLI flag) did not help**, even
   combined with `--skip=nursery/noFloatingPromises`. Only disabling the
   rules in the config file (`"noMisusedPromises": "off"`) actually skipped
   the work — the CLI `--skip` flag appears to filter reported diagnostics
   after analysis runs, not skip the analysis itself. A `// biome-ignore`
   suppression comment on the call site likewise had no effect on timing
   (confirmed via "Suppression comment has no effect" — the line wasn't
   even flagged, yet the cost was still paid).
5. In the real project, the expensive call was `getSigner(...)(payload)`
   where `getSigner` returns a plain `(payload: unknown) => string` type
   alias, and `payload`'s type was `Omit<JwtPayload, 'iat' | 'exp'>` with
   `JwtPayload = z.infer<typeof JwtPayloadSchema>` (an 8-field Zod object
   schema, several fields `.optional()`). We minimized from there:
   - `fast-jwt`'s overloaded `createSigner` (initially suspected) turned
     out to be **irrelevant** — removing it entirely and calling a plain
     `declare function sign(payload: unknown): string` reproduces the same
     slowdown.
   - The `.optional()` fields are **not required** — a schema with two
     plain required fields (`{ id: z.number(), a: z.boolean() }`)
     reproduces it.
   - Only `z.infer<>` **plus** `Omit<...>` **plus** passing the result as
     an argument to a call expression is required. Removing `Omit` (using
     `Payload` directly), or never calling a function with the value
     (e.g. just returning it), both drop the time back to ~40ms.

## What we tried that did NOT fix it

- CLI `--skip=<rule>` (analysis still runs; only affects reporting)
- `// biome-ignore lint/nursery/noMisusedPromises: ...` suppression comment
- `as SignerFn` type assertion on the call's return value
- Explicit generic type argument on the called function
- Disabling GritQL plugins, VCS integration, the formatter, or
  `noRestrictedDependencies`
- Adding/removing a `tsconfig.json`

## What did fix it

- Setting `"noFloatingPromises": "off"` and `"noMisusedPromises": "off"` in
  `biome.jsonc`'s `linter.rules.nursery` (not just CLI `--skip`).
- Removing the `Omit<...>` wrapper from the argument type.

## Files

- `src/index.ts` — the reproduction case (see above)
- `biome.json` — enables `project` domain + the two nursery rules on top
  of the recommended preset
