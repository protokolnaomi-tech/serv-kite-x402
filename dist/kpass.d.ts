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
export declare class KpassError extends Error {
    readonly stdout: string;
    readonly stderr: string;
    readonly code: number | null;
    constructor(message: string, stdout: string, stderr: string, code: number | null);
}
export declare class KitePassport {
    private opts;
    private exec;
    constructor(opts?: KpassOptions);
    private runJson;
    /** Search the Kite service catalog. */
    searchServices(query: string, asset?: string, limit?: number): Promise<unknown[]>;
    /**
     * Create a spending session. Returns the approval URL — the human must
     * approve it with their passkey before any money moves.
     */
    createSession(args: {
        taskSummary: string;
        maxAmountPerTx: number;
        maxTotalAmount: number;
        ttlHours: number;
        assets?: string;
    }): Promise<{
        approvalUrl: string;
        [k: string]: unknown;
    }>;
    /** Execute one paid call inside an approved session. */
    sessionExecute(url: string, method?: string): Promise<unknown>;
    listActiveSessions(): Promise<unknown>;
    recentActivity(limit?: number): Promise<unknown>;
}
