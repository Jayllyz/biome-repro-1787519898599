# noMisusedPromises/noFloatingPromises: multi-second cost on a tiny file

## Environment

- Biome `2.5.11`
- Node v24.19.0, macOS arm64
- `zod` `^4.5.4`

## Reproduce

```sh
npm install
npx biome lint
```

`Checked 3 files in ~4s`. Removing the `Omit<...>` in `src/index.ts`, or turning off the two nursery rules in `biome.json`, drops it to ~40ms.

## Trigger

A call expression where an argument's type is `Omit<z.infer<typeof someZodObjectSchema>, K>`:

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

No `.optional()` fields needed, no other package needed — just `z.infer` + `Omit` + passing the result to a call.

## Profiler evidence

```
━━━━━━━━━━━━━━━━━━━━Type inference profile (Biome 2.5.11)
Timings are inclusive and non-additive; the highest 10% are highlighted in sections with at least ten groups.
Completed runs: requests 2, tracked queries 1904, whole-module 0.
Showing ranked aggregates; use --verbose for every source record and code reference.
Ranges use zero-based UTF-8 byte offsets; paths may reveal project structure.

Requests by consumer (top 1 of 1 group; 2 source records)
1. Promise-returning function classification <- nursery/noMisusedPromises
  time: total 3.737s, 2 runs, average 1.869s, max 3.737s
  hottest origin: src/index.ts:773..780


Query bodies (top 4 of 4 groups; 38 source records)
1. Promises / infer_expression_function_returns_promise
  time: total 3.737s, 2 runs, average 1.869s, max 3.737s
  top consumer: Promise-returning function classification <- nursery/noMisusedPromises
  hottest source: src/index.ts:773..780
2. Lookups / infer_local_type
  time: total 78.561ms, 160 runs, average 491.003µs, max 30.300ms
  top consumer: Promise-returning function classification <- nursery/noMisusedPromises
  hottest source: node_modules/zod/v4/classic/schemas.d.cts
3. Exports / resolved_export_origin
  time: total 6.101ms, 1731 runs, average 3.524µs, max 18.375µs
  top consumer: Promise-returning function classification <- nursery/noMisusedPromises
  hottest source: node_modules/zod/v4/core/index.d.cts
4. Exports / namespace_export_names
  time: total 129.165µs, 11 runs, average 11.742µs, max 48.750µs
  top consumer: Promise-returning function classification <- nursery/noMisusedPromises
  hottest source: node_modules/zod/v4/core/index.d.cts


Whole-module widening
  No widening to complete module tables was recorded.
  ```
