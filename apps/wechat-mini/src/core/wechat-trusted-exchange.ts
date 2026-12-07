import type { LoginAttempt } from "./wechat-login-attempt.ts";

/** A one-time code is not a Supabase session. This boundary never accepts tokens as proof. */
export type TrustedExchangePort = Readonly<{
  exchange(
    input: Readonly<{ requestId: string; nonce: string; code: string }>,
  ): Promise<unknown>;
}>;
export type ExchangeOutcome =
  | Readonly<{
      status: "TRUSTED_EXCHANGE_PENDING_VERIFICATION";
      requestId: string;
    }>
  | Readonly<{
      status: "EXCHANGE_BLOCKED";
      reason:
        | "INVALID_ATTEMPT"
        | "UNTRUSTED_RESPONSE"
        | "EXCHANGE_FAILED"
        | "STALE_ATTEMPT";
    }>;

const identifier = /^[a-f0-9]{32}$/;
const codePattern = /^[A-Za-z0-9_-]{4,1024}$/;
const keys = (value: object): PropertyKey[] => Reflect.ownKeys(value);
const exactKeys = (value: object, expected: string[]): boolean => {
  const actual = keys(value);
  return (
    actual.length === expected.length &&
    expected.every((key) => actual.includes(key))
  );
};

/** Reject any response carrying credentials or claiming verified auth. No retries on ambiguous outcomes. */
export class TrustedExchangeGate {
  private generation = 0;
  private used = new Set<string>();
  private readonly port: TrustedExchangePort;
  constructor(port: TrustedExchangePort) {
    this.port = port;
  }
  invalidate(): void {
    this.generation++;
  }
  async exchange(attempt: LoginAttempt): Promise<ExchangeOutcome> {
    const generation = ++this.generation;
    let valid = false;
    let snapshot:
      | { requestId: string; nonce: string; code: string }
      | undefined;
    try {
      const descriptors = Object.getOwnPropertyDescriptors(attempt);
      valid =
        !!attempt &&
        Object.getPrototypeOf(attempt) === Object.prototype &&
        exactKeys(attempt, ["code", "nonce", "requestId"]) &&
        Object.values(descriptors).every(
          (descriptor) => "value" in descriptor,
        ) &&
        typeof descriptors.requestId?.value === "string" &&
        identifier.test(descriptors.requestId.value) &&
        typeof descriptors.nonce?.value === "string" &&
        identifier.test(descriptors.nonce.value) &&
        descriptors.requestId.value !== descriptors.nonce.value &&
        typeof descriptors.code?.value === "string" &&
        codePattern.test(descriptors.code.value) &&
        !this.used.has(descriptors.requestId.value);
      const requestId = descriptors.requestId?.value;
      const nonce = descriptors.nonce?.value;
      const code = descriptors.code?.value;
      if (
        valid &&
        typeof requestId === "string" &&
        typeof nonce === "string" &&
        typeof code === "string"
      )
        snapshot = { requestId, nonce, code };
    } catch {
      valid = false;
    }
    if (!valid || !snapshot)
      return { status: "EXCHANGE_BLOCKED", reason: "INVALID_ATTEMPT" };
    this.used.add(snapshot.requestId);
    let response: unknown;
    try {
      response = await this.port.exchange(snapshot);
    } catch {
      return {
        status: "EXCHANGE_BLOCKED",
        reason:
          generation !== this.generation ? "STALE_ATTEMPT" : "EXCHANGE_FAILED",
      };
    }
    if (generation !== this.generation)
      return { status: "EXCHANGE_BLOCKED", reason: "STALE_ATTEMPT" };
    // Server responses are untrusted, including proxies and accessor properties.
    // Never let response inspection reject the promise or expose credentials.
    let accepted = false;
    try {
      if (
        response &&
        typeof response === "object" &&
        !Array.isArray(response) &&
        Object.getPrototypeOf(response) === Object.prototype
      ) {
        const descriptors = Object.getOwnPropertyDescriptors(response);
        accepted =
          exactKeys(response, ["requestId", "status"]) &&
          Object.values(descriptors).every(
            (descriptor) => "value" in descriptor,
          ) &&
          descriptors.status?.value === "ACCEPTED_FOR_SERVER_VERIFICATION" &&
          descriptors.requestId?.value === snapshot.requestId;
      }
    } catch {
      accepted = false;
    }
    if (!accepted)
      return { status: "EXCHANGE_BLOCKED", reason: "UNTRUSTED_RESPONSE" };
    return {
      status: "TRUSTED_EXCHANGE_PENDING_VERIFICATION",
      requestId: snapshot.requestId,
    };
  }
}
