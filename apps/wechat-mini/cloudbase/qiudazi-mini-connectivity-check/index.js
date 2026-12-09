const SUPABASE_URL = "https://rtmjzmgrhifjzxaliltm.supabase.co";

exports.main = async function main() {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });

    return {
      ok: true,
      stage: "supabase-https",
      httpStatus: response.status,
      contentType: response.headers.get("content-type"),
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      ok: false,
      stage: "supabase-https",
      errorClass: error?.name === "AbortError" ? "TIMEOUT" : "NETWORK_ERROR",
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timeout);
  }
};
