import { assert, assertEquals, assertRejects } from "@std/assert";
import { isNotFound, runProcess } from "../src/platform.ts";

Deno.test("runProcess captures stdout, stdin and exit code", async () => {
  const result = await runProcess("sh", {
    args: ["-c", "cat; exit 3"],
    stdin: "hello",
  });
  assertEquals(result.code, 3);
  assertEquals(new TextDecoder().decode(result.stdout), "hello");
});

Deno.test("runProcess kills the child on abort and rejects only after it closed", async () => {
  const started = performance.now();
  const error = await assertRejects(() =>
    runProcess("sleep", { args: ["5"], signal: AbortSignal.timeout(100) })
  );
  assertEquals((error as Error).name, "AbortError");
  assert(performance.now() - started < 2_000, "SIGKILL must stop the child quickly");
});

Deno.test("runProcess reports a missing binary as a not-found error", async () => {
  const error = await assertRejects(() => runProcess("casys-no-such-binary-xyz"));
  assert(isNotFound(error));
});
