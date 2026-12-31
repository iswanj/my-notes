import { mkdirSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

function e2eHooksEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" && Boolean(process.env.E2E_AUTH_SECRET)
  );
}

function flagPath(): string {
  return join(process.cwd(), ".data", "e2e-fail-next-mutation");
}

export function armFailNextMutation(): void {
  if (!e2eHooksEnabled()) {
    return;
  }
  mkdirSync(join(process.cwd(), ".data"), { recursive: true });
  writeFileSync(flagPath(), "1", "utf8");
}

export function consumeFailNextMutation(): boolean {
  if (!e2eHooksEnabled() || !existsSync(flagPath())) {
    return false;
  }
  try {
    unlinkSync(flagPath());
  } catch {
    return false;
  }
  return true;
}

export function forcedMutationFailure(): {
  ok: false;
  code: string;
  message: string;
} {
  return {
    ok: false,
    code: "FORCED_ERROR",
    message: "Could not update the tree.",
  };
}
