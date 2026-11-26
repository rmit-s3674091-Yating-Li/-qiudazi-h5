import { WechatLoginCoordinator } from "../core/wechat-login-coordinator.ts";
import {
  createWechatLoginPort,
  type TaroLoginApi,
} from "./wechat-login-adapter.ts";
import {
  createSecureRandomPort,
  type SecureRandomValuesApi,
} from "./wechat-secure-random.ts";

/**
 * Explicit runtime composition boundary. The caller supplies the actual Taro
 * login API and a platform-verified cryptographic entropy source. Neither
 * mock login nor Node crypto is imported into the mini-program bundle.
 * This produces an ephemeral code only, never an authenticated session.
 */
export function createWechatLoginRuntime(
  taro: TaroLoginApi,
  entropy: SecureRandomValuesApi | null | undefined,
): WechatLoginCoordinator {
  return new WechatLoginCoordinator(
    createWechatLoginPort(taro),
    createSecureRandomPort(entropy),
  );
}

/**
 * Discover WebCrypto without assuming the WeChat JS runtime supports it.
 * An absent or incompatible source is passed as null and fails closed.
 * Do not substitute a PRNG or call this evidence of real-device support.
 */
export function detectRuntimeEntropy(
  runtime: unknown,
): SecureRandomValuesApi | null {
  try {
    if (!runtime || typeof runtime !== "object") return null;
    const crypto = Reflect.get(runtime, "crypto") as unknown;
    if (!crypto || typeof crypto !== "object") return null;
    const getRandomValues = Reflect.get(crypto, "getRandomValues") as unknown;
    if (typeof getRandomValues !== "function") return null;
    return {
      getRandomValues<T extends Uint8Array>(buffer: T): T {
        return Reflect.apply(getRandomValues, crypto, [buffer]) as T;
      },
    };
  } catch {
    return null;
  }
}
