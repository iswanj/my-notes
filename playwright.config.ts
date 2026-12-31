import { defineConfig, devices } from "@playwright/test";

const e2eAuthSecret =
  process.env.E2E_AUTH_SECRET ?? "playwright-e2e-auth-secret-local";
const authSecret =
  process.env.AUTH_SECRET ?? "playwright-auth-secret-32-chars-min!!";
const notesEncryptionKeyV1 =
  process.env.NOTES_ENCRYPTION_KEY_V1 ??
  Buffer.alloc(32, 42).toString("base64");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
  },
  webServer: {
    command: "mkdir -p .data && pnpm notes:migrate && pnpm dev",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] => entry[1] !== undefined,
        ),
      ),
      AUTH_SECRET: authSecret,
      AUTH_URL: process.env.AUTH_URL ?? "http://127.0.0.1:3000",
      AUTH_GITHUB_ID: process.env.AUTH_GITHUB_ID ?? "e2e-github-client-id",
      AUTH_GITHUB_SECRET: process.env.AUTH_GITHUB_SECRET ?? "e2e-github-client-secret",
      AUTH_ALLOWED_GITHUB_LOGINS:
        process.env.AUTH_ALLOWED_GITHUB_LOGINS ?? "e2e-user",
      E2E_AUTH_SECRET: e2eAuthSecret,
      E2E_TEST_GITHUB_LOGIN: process.env.E2E_TEST_GITHUB_LOGIN ?? "e2e-user",
      TURSO_DATABASE_URL:
        process.env.TURSO_DATABASE_URL ?? "file:./.data/e2e-notes.db",
      TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN ?? "",
      NOTES_ENCRYPTION_ACTIVE_KEY_VERSION:
        process.env.NOTES_ENCRYPTION_ACTIVE_KEY_VERSION ?? "1",
      NOTES_ENCRYPTION_KEY_V1: notesEncryptionKeyV1,
      NOTES_IMAGE_STORAGE: process.env.NOTES_IMAGE_STORAGE ?? "local",
      NOTES_LOCAL_UPLOAD_DIR:
        process.env.NOTES_LOCAL_UPLOAD_DIR ?? ".data/e2e-uploads",
    },
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        storageState: "playwright/.auth/user.json",
      },
      dependencies: ["setup"],
      testIgnore: [/auth\.spec\.ts/],
    },
    {
      name: "auth-guest",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /auth\.spec\.ts/,
    },
  ],
});