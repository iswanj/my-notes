import type { FactoryAgentRecord } from "./types";

const AGENT_MARKER = /<!-- factory-agent\n([\s\S]*?)\n-->/;

export function formatAgentComment(record: FactoryAgentRecord) {
  return [
    `Factory agent for #${record.issue} (${record.role}, ${record.state})`,
    "",
    "<!-- factory-agent",
    JSON.stringify(record),
    "-->",
  ].join("\n");
}

export function parseAgentComment(body: string): FactoryAgentRecord | null {
  const match = body.match(AGENT_MARKER);
  if (!match?.[1]) {
    return null;
  }

  try {
    return JSON.parse(match[1]) as FactoryAgentRecord;
  } catch {
    return null;
  }
}

export function latestAgentRecord(
  comments: Array<{ body: string }>,
  kind?: FactoryAgentRecord["kind"],
) {
  for (let index = comments.length - 1; index >= 0; index -= 1) {
    const record = parseAgentComment(comments[index]?.body ?? "");
    if (record && (!kind || record.kind === kind)) {
      return record;
    }
  }
  return null;
}

export function issueMarker(issue: number) {
  return `Factory-Issue: #${issue}`;
}
