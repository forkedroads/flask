import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { toOmegaCliModel } from "../../config.mjs";
import { extractJson } from "../../json.mjs";
import { runCommand } from "../../process.mjs";
import { classifyCliError, LLMError } from "../errors.mjs";

export function createOmegaBackend({
  config,
  spawnImpl,
  runCommandImpl = runCommand,
  fsImpl = fs,
  tmpRoot = os.tmpdir(),
} = {}) {
  return {
    name: "omega",
    async complete({ model, system, user }) {
      const slug = toOmegaCliModel(model);
      const prompt = system ? `${system}\n\n${user}` : user;
      const workDir = await fsImpl.promises.mkdtemp(path.join(tmpRoot, "nightshift-omega-"));
      try {
        const env = {
          ...process.env,
          OMEGA_NO_UPDATE_CHECK: "1",
        };
        if (config.secrets?.openrouterApiKey) env.OPENROUTER_API_KEY = config.secrets.openrouterApiKey;
        const result = await runCommandImpl(
          config.llm.omegaBin,
          ["chat", "--backend", "openrouter", "--model", slug, "--json"],
          {
            input: prompt,
            cwd: workDir,
            env,
            timeoutMs: config.llm.requestTimeoutMs,
            spawnImpl,
          },
        );
        if (result.code !== 0) {
          throw classifyCliError(result.stderr || result.stdout, result.code, model);
        }
        let receipt;
        try {
          receipt = extractJson(result.stdout);
        } catch (err) {
          throw new LLMError(`Omega returned non-JSON output: ${err.message}`, { model, cause: err });
        }
        const content =
          typeof receipt === "string"
            ? receipt
            : (receipt.content ?? receipt.result ?? receipt.text ?? receipt.message);
        if (typeof content !== "string" || !content.trim()) {
          throw new LLMError("Omega returned empty content.", { model });
        }
        return content;
      } finally {
        await fsImpl.promises.rm(workDir, { recursive: true, force: true });
      }
    },
  };
}
