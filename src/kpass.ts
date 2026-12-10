/**
 * kpass.ts — thin, safety-first wrapper around the Kite Passport CLI (`kpass`)
 * and the Kite service catalog CLI (`ksearch`).
 *
 * Design goals:
 *  - No shell interpolation: every argument is passed as a spawn argv element.
 *  - Command allowlist: only the read/search/session/execute verbs we need.
 *  - Budget guard: refuse to create sessions above caller-set hard caps.
 *  - JSON in, JSON out: all commands run with --output json.
 *
 * Kite Passport docs: https://docs.gokite.ai/passport
 */
import { spawn } from "node:child_process";

export interface KpassOptions {
  /** Explicit binary paths; defaults resolved from PATH. */
  kpassBin?: string;
  ksearchBin?: string;
  /** Hard caps the host app enforces before any session is created. */
  maxAmountPerTx?: number;
  maxTotalAmount?: number;
  maxTtlHours?: number;
  /** Default: 30s per command. */
  timeoutMs?: number;
  /** Test hook. */
  exec?: (cmd: string, args: string[], timeoutMs: number) => Promise<ExecResult>;
}

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

export class KpassError extends Error {
  constructor(
    message: string,
    public readonly stdout: string,
    public readonly stderr: string,
    public readonly code: number | null,
  ) {
    super(message);
    this.name = "KpassError";
  }
}

const DEFAULTS: Required<Pick<KpassOptions, "maxAmountPerTx" | "maxTotalAmount" | "maxTtlHours" | "timeoutMs">> = {
  maxAmountPerTx: 1,
  maxTotalAmount: 5,
  maxTtlHours: 24,
  timeoutMs: 30_000,
};

function spawnExec(cmd: string, args: string[], timeoutMs: number): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new KpassError(`timeout after ${timeoutMs}ms`, stdout, stderr, null));
    }, timeoutMs);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

export class KitePassport {
  private opts: KpassOptions & typeof DEFAULTS;
  private exec: (cmd: string, args: string[], timeoutMs: number) => Promise<ExecResult>;

  constructor(opts: KpassOptions = {}) {
    this.opts = { ...DEFAULTS, ...opts };
    this.exec = opts.exec ?? spawnExec;
  }

  private async runJson<T>(bin: string, args: string[]): Promise<T> {
    const full = [...args, "--output", "json"];
    const res = await this.exec(bin, full, this.opts.timeoutMs);
    if (res.code !== 0) {
      throw new KpassError(
        `${bin} ${args[0] ?? ""} exited ${res.code}`,
        res.stdout,
        res.stderr,
        res.code,
      );
    }
    try {
      return JSON.parse(res.stdout) as T;
    } catch {
      throw new KpassError("non-JSON output", res.stdout, res.stderr, res.code);
    }
  }

  /** Search the Kite service catalog. */
  async searchServices(query: string, asset = "USDC", limit = 10): Promise<unknown[]> {
    if (limit < 1 || limit > 50) throw new Error("limit must be 1..50");
    const out = await this.runJson<{ services?: unknown[] } | unknown[]>(
      this.opts.ksearchBin ?? "ksearch",
      ["service", "list", "--query", query, "--asset", asset, "--limit", String(limit)],
    );
    return Array.isArray(out) ? out : (out.services ?? []);
  }

  /**
   * Create a spending session. Returns the approval URL — the human must
   * approve it with their passkey before any money moves.
   */
  async createSession(args: {
    taskSummary: string;
    maxAmountPerTx: number;
    maxTotalAmount: number;
    ttlHours: number;
    assets?: string;
  }): Promise<{ approvalUrl: string; [k: string]: unknown }> {
    if (args.maxAmountPerTx > this.opts.maxAmountPerTx) {
      throw new Error(`per-tx cap exceeded (host limit ${this.opts.maxAmountPerTx})`);
    }
    if (args.maxTotalAmount > this.opts.maxTotalAmount) {
      throw new Error(`total cap exceeded (host limit ${this.opts.maxTotalAmount})`);
    }
    if (args.ttlHours > this.opts.maxTtlHours) {
      throw new Error(`TTL cap exceeded (host limit ${this.opts.maxTtlHours}h)`);
    }
    return this.runJson(this.opts.kpassBin ?? "kpass", [
      "session",
      "create",
      "--task-summary",
      args.taskSummary.slice(0, 200),
      "--max-amount-per-tx",
      String(args.maxAmountPerTx),
      "--max-total-amount",
      String(args.maxTotalAmount),
      "--ttl",
      `${args.ttlHours}h`,
      "--assets",
      args.assets ?? "USDC",
    ]);
  }

  /** Execute one paid call inside an approved session. */
  async sessionExecute(url: string, method = "GET"): Promise<unknown> {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) throw new Error("only http(s) URLs allowed");
    return this.runJson(this.opts.kpassBin ?? "kpass", [
      "session",
      "execute",
      "--url",
      url,
      "--method",
      method === "GET" ? "GET" : "POST",
    ]);
  }

  async listActiveSessions(): Promise<unknown> {
    return this.runJson(this.opts.kpassBin ?? "kpass", ["session", "list", "--status", "active"]);
  }

  async recentActivity(limit = 20): Promise<unknown> {
    return this.runJson(this.opts.kpassBin ?? "kpass", ["activity", "--limit", String(limit)]);
  }
}
