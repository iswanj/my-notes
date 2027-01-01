import type { ModelSelection } from "../../src/lib/factory/types";

const API = "https://api.cursor.com/v1";

type CursorAgent = {
  id: string;
  status: "ACTIVE" | "IDLE" | "ARCHIVED";
  url?: string;
  latestRunId?: string;
};

export type CursorRun = {
  id: string;
  agentId: string;
  status: string;
  createdAt?: string;
  updatedAt?: string;
  result?: string;
};

export type CursorArtifact = {
  path: string;
  sizeBytes?: number;
  updatedAt?: string;
};

export function cursorApiKey() {
  const value = process.env.CURSOR_API_KEY?.trim();
  return value ? value : undefined;
}

function apiKey() {
  const value = cursorApiKey();
  if (!value) {
    throw new Error("CURSOR_API_KEY is required");
  }
  return value;
}

async function cursor<T>(path: string, init?: RequestInit): Promise<T> {
  const auth = Buffer.from(`${apiKey()}:`).toString("base64");
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Cursor ${path} failed: ${response.status} ${text}`);
  }

  return (await response.json()) as T;
}

export async function getAgent(agentId: string) {
  return cursor<CursorAgent>(`/agents/${agentId}`);
}

export async function getRun(agentId: string, runId: string) {
  return cursor<CursorRun>(`/agents/${agentId}/runs/${runId}`);
}

export async function listArtifacts(agentId: string) {
  const payload = await cursor<{ items?: CursorArtifact[]; artifacts?: CursorArtifact[] }>(
    `/agents/${agentId}/artifacts`,
  );
  return payload.items ?? payload.artifacts ?? [];
}

export async function downloadArtifact(agentId: string, path: string) {
  const payload = await cursor<{ url?: string; expiresAt?: string }>(
    `/agents/${agentId}/artifacts/download?path=${encodeURIComponent(path)}`,
  );
  if (!payload.url) {
    throw new Error(`Cursor artifact download for ${path} returned no URL`);
  }
  const response = await fetch(payload.url);
  if (!response.ok) {
    throw new Error(`Cursor artifact ${path} download failed: ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function createAgent(input: {
  name: string;
  prompt: string;
  model: ModelSelection;
  repoUrl: string;
  startingRef: string;
  prUrl?: string;
  autoCreatePR: boolean;
  workOnCurrentBranch?: boolean;
}) {
  return cursor<{ agent: CursorAgent; run: { id: string } }>("/agents", {
    method: "POST",
    body: JSON.stringify({
      name: input.name.slice(0, 100),
      prompt: { text: input.prompt },
      model: input.model,
      repos: [
        {
          url: input.repoUrl,
          startingRef: input.startingRef,
          ...(input.prUrl ? { prUrl: input.prUrl } : {}),
        },
      ],
      autoCreatePR: input.autoCreatePR,
      workOnCurrentBranch: input.workOnCurrentBranch ?? Boolean(input.prUrl),
      openAsCursorGithubApp: true,
      skipReviewerRequest: true,
    }),
  });
}

export async function followUp(agentId: string, prompt: string) {
  return cursor(`/agents/${agentId}/runs`, {
    method: "POST",
    body: JSON.stringify({
      prompt: { text: prompt },
    }),
  });
}

export function isDryRun() {
  return process.env.FACTORY_DRY_RUN === "1" || !cursorApiKey();
}
