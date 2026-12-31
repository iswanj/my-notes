import { test as setup, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const authFile = path.join("playwright", ".auth", "user.json");

setup("authenticate for e2e", async ({ request }) => {
  const secret =
    process.env.E2E_AUTH_SECRET ?? "playwright-e2e-auth-secret-local";

  fs.mkdirSync(path.dirname(authFile), { recursive: true });

  const response = await request.post("/api/test/auth", {
    headers: { "x-e2e-auth-secret": secret },
  });
  expect(response.ok()).toBeTruthy();

  await request.storageState({ path: authFile });
});