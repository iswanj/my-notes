export const FACTORY_QA_PASS = "<!-- factory-qa: pass -->";
export const FACTORY_QA_FAIL = "<!-- factory-qa: fail -->";

export type FactoryQaResult = {
  result: "pass" | "fail";
  createdAt: string | null;
};

export type ImplLoopGate = "open-impl" | "ready-to-deploy" | "qa-failed" | "qa";

export function latestQaResult(
  comments: Array<{ body: string; created_at?: string | null }>,
): FactoryQaResult | null {
  for (let index = comments.length - 1; index >= 0; index -= 1) {
    const comment = comments[index];
    const body = comment?.body ?? "";
    if (body.includes(FACTORY_QA_PASS)) {
      return { result: "pass", createdAt: comment?.created_at ?? null };
    }
    if (body.includes(FACTORY_QA_FAIL)) {
      return { result: "fail", createdAt: comment?.created_at ?? null };
    }
  }
  return null;
}

function qaAppliesToLatestMerge(qa: FactoryQaResult, mergedAt: string) {
  if (!qa.createdAt) {
    return true;
  }
  const qaTime = Date.parse(qa.createdAt);
  const mergeTime = Date.parse(mergedAt);
  if (Number.isNaN(qaTime) || Number.isNaN(mergeTime)) {
    return true;
  }
  return qaTime >= mergeTime;
}

export function implLoopGate(input: {
  hasOpenImpl: boolean;
  latestImplMergedAt: string | null;
  latestQa: FactoryQaResult | null;
}): ImplLoopGate | null {
  if (input.hasOpenImpl) {
    return "open-impl";
  }
  if (!input.latestImplMergedAt) {
    return null;
  }
  if (input.latestQa && qaAppliesToLatestMerge(input.latestQa, input.latestImplMergedAt)) {
    return input.latestQa.result === "pass" ? "ready-to-deploy" : "qa-failed";
  }
  return "qa";
}
