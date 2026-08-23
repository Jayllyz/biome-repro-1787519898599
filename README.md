# noMisusedPromises/noFloatingPromises: multi-second cost on a tiny file

## Environment

- Biome `2.5.10` (reproduced with the native binary directly, not just the JS wrapper)
- Node v24.19.0, macOS arm64
- `zod` `^4.4.3`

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

`--profile-type-inference` attributes the cost to `nursery/noMisusedPromises`'s "Promise-returning function classification", one run maxing at ~2.75s, with the underlying query (`infer_expression_function_returns_promise`) bottoming out in Zod's own `.d.cts` declarations. `--skip=<rule>` on the CLI and `// biome-ignore` comments do not avoid the cost — only disabling the rules in `biome.json` does.
