/**
 * Minimal reproduction of a multi-second slowdown in
 * nursery/noMisusedPromises + nursery/noFloatingPromises (with the
 * `project` linter domain enabled).
 *
 * The trigger: a call expression where an argument's type is
 * `Omit<z.infer<typeof someZodObjectSchema>, K>`. Checking whether the
 * call could return a Promise takes ~4s here, on a single tiny file.
 *
 * Remove the `Omit<...>` (use `Payload` directly) or remove the two
 * nursery rules and it drops to instant.
 */
import * as z from "zod/v4";

const Schema = z.object({ id: z.number(), a: z.boolean() });
type Payload = z.infer<typeof Schema>;
type SignPayload = Omit<Payload, "a">;

declare function sign(payload: unknown): string;

export function signJWT(payload: SignPayload): string {
	return sign(payload);
}
