import { useEffect, useRef, useState } from "react";
import Taro from "@tarojs/taro";
import { Button, Text, View } from "@tarojs/components";
import {
  createWechatLoginRuntime,
  detectRuntimeEntropy,
} from "../../platform/wechat-login-runtime.ts";
import type { WechatLoginCoordinator } from "../../core/wechat-login-coordinator.ts";

/** M2 device probe: obtains a one-time code only; never shows, stores, or transmits it. */
export default function WechatLoginProbe() {
  const runtime = useRef<WechatLoginCoordinator | null>(null);
  const [status, setStatus] = useState("NOT_STARTED");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      runtime.current?.invalidate();
      runtime.current = null;
    };
  }, []);

  const prepare = async () => {
    if (busy) return;
    runtime.current?.invalidate();
    const entropy = detectRuntimeEntropy({
      get crypto() {
        return globalThis.crypto;
      },
    });
    const next = createWechatLoginRuntime(Taro, entropy);
    runtime.current = next;
    setBusy(true);
    setStatus("CHECKING");
    try {
      const outcome = await next.prepare();
      if (runtime.current !== next) return;
      // Never render outcome.attempt: it contains the one-time wx.login code.
      setStatus(
        outcome.status === "CODE_READY_FOR_TRUSTED_SERVER"
          ? "CODE_READY_ONLY_NO_SESSION"
          : `LOGIN_BLOCKED_${outcome.reason}`,
      );
    } catch {
      if (runtime.current === next) setStatus("LOGIN_BLOCKED_RUNTIME_ERROR");
    } finally {
      if (runtime.current === next) setBusy(false);
    }
  };

  const cancel = () => {
    runtime.current?.invalidate();
    runtime.current = null;
    setBusy(false);
    setStatus("CANCELLED");
  };

  return (
    <View className="poc">
      <View className="card">
        <Text>微信登录运行时探测（M2，非登录）</Text>
        <View>
          仅检查本机安全随机源和 wx.login；不发送 code、不创建 Supabase
          会话、不绑定旧账号。
        </View>
        <Button
          disabled={busy}
          onClick={() => {
            void prepare();
          }}
        >
          检查 wx.login 能力
        </Button>
        <Button onClick={cancel}>取消并清除本次状态</Button>
        <Text>状态：{status}</Text>
        <View>
          即使 CODE_READY_ONLY_NO_SESSION，也不表示真实登录、RLS 或 G2
          验证通过。
        </View>
      </View>
    </View>
  );
}
