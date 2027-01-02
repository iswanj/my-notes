import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadFactoryConfig, modelForGate } from "./config";

describe("factory gate models", () => {
  const config = loadFactoryConfig();

  it("launches spec, feature implementation, and review on grok-4.7", () => {
    for (const gate of [
      "spec-writing",
      "spec-review",
      "coding",
      "code-review",
      "addressing-review",
    ] as const) {
      const model = modelForGate(config, gate);
      assert.equal(model.id, "grok-4.7", gate);
      assert.equal(
        model.params?.find((param) => param.id === "fast")?.value,
        "false",
        gate,
      );
      assert.equal(
        model.params?.find((param) => param.id === "reasoning_effort")?.value,
        "high",
        gate,
      );
    }
  });

  it("launches QA, bug-fix coding, and skill-improve on composer-2.5", () => {
    for (const gate of ["qa", "qa-failed", "skill-improve"] as const) {
      assert.equal(modelForGate(config, gate).id, "composer-2.5", gate);
    }
    assert.equal(config.models.default.id, "composer-2.5");
  });
});
