import { describe, it, expect, vi } from "vitest";
import { KitePassport } from "../src/kpass.js";

function fakeExec(script: Array<{ stdout: string; code?: number; stderr?: string }>) {
  let i = 0;
  return vi.fn(async () => {
    const step = script[Math.min(i++, script.length - 1)];
    return { code: step.code ?? 0, stdout: step.stdout, stderr: step.stderr ?? "" };
  });
}

describe("KitePassport", () => {
  it("searches the catalog and always appends --output json", async () => {
    const exec = fakeExec([
      { stdout: JSON.stringify({ services: [{ id: "weather", price: "0.01" }] }) },
    ]);
    const kp = new KitePassport({ exec });
    const out = await kp.searchServices("weather");
    expect(out).toHaveLength(1);
    const [bin, args] = (exec.mock.calls[0] as unknown) as [string, string[]];
    expect(bin).toBe("ksearch");
    expect(args).toContain("--output");
    expect(args).toContain("json");
    expect(args).toContain("--query");
  });

  it("refuses a session above the host per-tx cap", async () => {
    const kp = new KitePassport({ exec: fakeExec([]), maxAmountPerTx: 0.5 });
    await expect(
      kp.createSession({ taskSummary: "x", maxAmountPerTx: 1, maxTotalAmount: 2, ttlHours: 1 }),
    ).rejects.toThrow(/per-tx cap/);
  });

  it("refuses a session above the host total cap", async () => {
    const kp = new KitePassport({ exec: fakeExec([]), maxTotalAmount: 2 });
    await expect(
      kp.createSession({ taskSummary: "x", maxAmountPerTx: 0.1, maxTotalAmount: 3, ttlHours: 1 }),
    ).rejects.toThrow(/total cap/);
  });

  it("refuses a TTL above the host cap", async () => {
    const kp = new KitePassport({ exec: fakeExec([]), maxTtlHours: 2 });
    await expect(
      kp.createSession({ taskSummary: "x", maxAmountPerTx: 0.1, maxTotalAmount: 1, ttlHours: 3 }),
    ).rejects.toThrow(/TTL cap/);
  });

  it("creates a session inside the caps and returns the parsed JSON", async () => {
    const exec = fakeExec([
      { stdout: JSON.stringify({ approvalUrl: "https://agentpassport.ai/approve/abc" }) },
    ]);
    const kp = new KitePassport({ exec, maxAmountPerTx: 1, maxTotalAmount: 5, maxTtlHours: 24 });
    const out = (await kp.createSession({
      taskSummary: "weather call",
      maxAmountPerTx: 1,
      maxTotalAmount: 5,
      ttlHours: 24,
    })) as { approvalUrl: string };
    expect(out.approvalUrl).toContain("agentpassport.ai");
  });

  it("rejects non-http URLs before spending anything", async () => {
    const kp = new KitePassport({ exec: fakeExec([]) });
    await expect(kp.sessionExecute("file:///etc/passwd")).rejects.toThrow(/http/);
  });

  it("surfaces a non-zero exit as KpassError with stderr", async () => {
    const kp = new KitePassport({
      exec: fakeExec([{ stdout: "", stderr: "insufficient allowance", code: 3 }]),
    });
    await expect(kp.recentActivity()).rejects.toMatchObject({ code: 3, stderr: "insufficient allowance" });
  });

  it("surfaces non-JSON output as an error instead of guessing", async () => {
    const kp = new KitePassport({ exec: fakeExec([{ stdout: "not json at all" }]) });
    await expect(kp.recentActivity()).rejects.toThrow(/non-JSON/);
  });

  it("clamps search limit to the documented range", async () => {
    const kp = new KitePassport({ exec: fakeExec([]) });
    await expect(kp.searchServices("x", "USDC", 0)).rejects.toThrow(/limit/);
  });
});
