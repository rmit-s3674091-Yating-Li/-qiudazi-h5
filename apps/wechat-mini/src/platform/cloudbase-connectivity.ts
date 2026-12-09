export interface CloudBaseClient {
  init(options: { env: string }): void;
  callFunction(options: {
    name: string;
    data: Record<string, never>;
  }): Promise<unknown>;
}

export interface CloudBaseConnectivityResult {
  ok: boolean;
  status: "CALL_SUCCEEDED" | "CLOUDBASE_UNAVAILABLE" | "CALL_FAILED";
  result?: unknown;
  error?: unknown;
}

export async function callConnectivityCheck(
  client: CloudBaseClient | undefined,
  envId: string,
): Promise<CloudBaseConnectivityResult> {
  if (!client || !envId) {
    return { ok: false, status: "CLOUDBASE_UNAVAILABLE" };
  }

  try {
    client.init({ env: envId });
    const result = await client.callFunction({
      name: "qiudazi-mini-connectivity-check",
      data: {},
    });
    return { ok: true, status: "CALL_SUCCEEDED", result };
  } catch (error) {
    return { ok: false, status: "CALL_FAILED", error };
  }
}
