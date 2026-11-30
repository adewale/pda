/**
 * The models the configuration names, resolved as the deploy check resolves
 * them (`src/model-catalog.ts`, run by `scripts/check-deployment.ts`).
 */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { demoCatalogModel, modelCatalogProblems } from "../src/model-catalog";

describe("the models a deployment names", () => {
  it("all resolve for the test configuration", () => {
    expect(modelCatalogProblems(env)).toEqual([]);
  });

  it("takes the demo model from pi-ai's own catalog, by pi's name, with the vendor's compat flags", () => {
    const demo = demoCatalogModel(env);
    expect({ provider: demo.provider, id: demo.id, api: demo.api }).toEqual({ provider: "anthropic", id: "claude-sonnet-5-5", api: "anthropic-messages" });
    // The compaction fix (decision 23) comes with pi's entry: nothing of ours carries it.
    expect((demo.compat as { supportsMidConvoEffort?: boolean } | undefined)?.supportsMidConvoEffort).toBe(true);
    expect(demo.cost.input).toBeGreaterThan(0);
  });

  it("refuses AI Gateway's spelling of a demo model, and one pi-ai doesn't list", () => {
    for (const named of ["anthropic/claude-sonnet-5.5", "anthropic/claude-unlisted-9-9", "claude-sonnet-5-5", "mistral/large"]) {
      const [problem, ...rest] = modelCatalogProblems({ ...env, DEMO_MODEL_ID: named });
      expect(rest, named).toEqual([]);
      expect(problem, named).toMatch(/^DEMO_MODEL_ID: expected <provider>\/<model id>, a model in pi-ai's anthropic, openai or google catalog, got /);
      expect(problem, named).toContain(named);
    }
  });

  it("accepts another vendor pi-ai lists, when AI Gateway passes its API through", () => {
    expect(modelCatalogProblems({ ...env, DEMO_MODEL_ID: "openai/gpt-6.1-sol" })).toEqual([]);
  });

  it("refuses Gemini as the demo model: agents' gateway passthrough doesn't know Google's API", () => {
    const [problem, ...rest] = modelCatalogProblems({ ...env, DEMO_MODEL_ID: "google/gemini-4-hydrogen" });
    expect(rest).toEqual([]);
    expect(problem).toMatch(/^DEMO_MODEL_ID: expected a model speaking anthropic-messages, openai-completions or openai-responses, which AI Gateway passes through, got "google-generative-ai"/);
  });
});
