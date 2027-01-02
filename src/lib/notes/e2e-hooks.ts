import { mkdirSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

function e2eHooksEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" && Boolean(process.env.E2E_AUTH_SECRET)
  );
}

function mutationFlagPath(): string {
  return join(process.cwd(), ".data", "e2e-fail-next-mutation");
}

function saveFlagPath(): string {
  return join(process.cwd(), ".data", "e2e-fail-next-save");
}

function armFlag(path: string): void {
  if (!e2eHooksEnabled()) {
    return;
  }
  mkdirSync(join(process.cwd(), ".data"), { recursive: true });
  writeFileSync(path, "1", "utf8");
}

function consumeFlag(path: string): boolean {
  if (!e2eHooksEnabled() || !existsSync(path)) {
    return false;
  }
  try {
    unlinkSync(path);
  } catch {
    return false;
  }
  return true;
}

export function armFailNextMutation(): void {
  armFlag(mutationFlagPath());
}

export function consumeFailNextMutation(): boolean {
  return consumeFlag(mutationFlagPath());
}

export function armFailNextSave(): void {
  armFlag(saveFlagPath());
}

export function consumeFailNextSave(): boolean {
  return consumeFlag(saveFlagPath());
}

export function clearE2eFailFlags(): void {
  for (const path of [mutationFlagPath(), saveFlagPath()]) {
    try {
      unlinkSync(path);
    } catch {
      // Flag may not exist.
    }
  }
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

export function forcedSaveFailure(): {
  ok: false;
  code: string;
  message: string;
} {
  return {
    ok: false,
    code: "FORCED_ERROR",
    message: "Could not save note.",
  };
}
