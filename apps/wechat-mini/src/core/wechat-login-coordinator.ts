import { WechatLoginAttemptGate } from "./wechat-login-attempt.ts";
import type {
  LoginAttemptOutcome,
  LoginCodePort,
} from "./wechat-login-attempt.ts";
import { hexIdentifier } from "../platform/wechat-login-adapter.ts";

/** Only prepares an ephemeral WeChat code; it does not establish an authenticated session. */
export type SecureRandomPort = Readonly<{
  randomBytes(length: 16): Uint8Array;
}>;
export type LoginPreparation =
  | LoginAttemptOutcome
  | Readonly<{
      status: "LOGIN_BLOCKED";
      reason: "SECURE_RANDOM_UNAVAILABLE" | "STALE_ATTEMPT";
    }>;

export class WechatLoginCoordinator {
  private readonly gate: WechatLoginAttemptGate;
  private readonly random: SecureRandomPort;
  private generation = 0;
  private lastRequestId: string | null = null;
  private lastNonce: string | null = null;
  constructor(login: LoginCodePort, random: SecureRandomPort) {
    this.gate = new WechatLoginAttemptGate(login);
    this.random = random;
  }
  /** Invalidate on logout, actor switch or navigation cancellation. */
  invalidate(): void {
    this.generation += 1;
    this.gate.invalidate();
  }
  async prepare(): Promise<LoginPreparation> {
    const generation = ++this.generation;
    this.gate.invalidate();
    let requestId: string;
    let nonce: string;
    try {
      const first = this.random.randomBytes(16);
      const second = this.random.randomBytes(16);
      if (
        first.every((value) => value === 0) ||
        second.every((value) => value === 0)
      )
        throw new Error("SECURE_RANDOM_UNAVAILABLE");
      requestId = hexIdentifier(first);
      nonce = hexIdentifier(second);
      if (
        requestId === nonce ||
        requestId === this.lastRequestId ||
        nonce === this.lastNonce
      )
        throw new Error("SECURE_RANDOM_UNAVAILABLE");
      this.lastRequestId = requestId;
      this.lastNonce = nonce;
    } catch {
      if (generation !== this.generation)
        return { status: "LOGIN_BLOCKED", reason: "STALE_ATTEMPT" };
      return { status: "LOGIN_BLOCKED", reason: "SECURE_RANDOM_UNAVAILABLE" };
    }
    if (generation !== this.generation)
      return { status: "LOGIN_BLOCKED", reason: "STALE_ATTEMPT" };
    const outcome = await this.gate.acquire(requestId, nonce);
    if (generation !== this.generation)
      return { status: "LOGIN_BLOCKED", reason: "STALE_ATTEMPT" };
    return outcome;
  }
}
