import type { SecureRandomPort } from "../core/wechat-login-coordinator.ts";

/** Injectable WebCrypto-compatible entropy provider. Never fall back to Math.random. */
export type SecureRandomValuesApi = Readonly<{
  getRandomValues<T extends Uint8Array>(buffer: T): T;
}>;

/** Call only with a verified runtime CSPRNG; absence or malformed output fails closed. */
export function createSecureRandomPort(
  api: SecureRandomValuesApi | null | undefined,
): SecureRandomPort {
  return {
    randomBytes(length: 16): Uint8Array {
      if (length !== 16 || !api || typeof api.getRandomValues !== "function")
        throw new Error("SECURE_RANDOM_UNAVAILABLE");
      const target = new Uint8Array(length);
      const filled = api.getRandomValues(target);
      if (
        !(filled instanceof Uint8Array) ||
        filled !== target ||
        filled.byteLength !== length
      )
        throw new Error("SECURE_RANDOM_UNAVAILABLE");
      return filled;
    },
  };
}
