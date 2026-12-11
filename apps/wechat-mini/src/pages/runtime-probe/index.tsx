import { useRef, useState } from "react";
import Taro, { useDidShow } from "@tarojs/taro";
import { Button, Text, View } from "@tarojs/components";
import {
  callConnectivityCheck,
  CLOUD_BASE_ENV_ID,
  getWeChatCloudClient,
} from "../../platform/cloudbase-connectivity.ts";

const RESULT_KEY = "__qd_m1_nav_result_v2";
const TEST_KEY = "__qd_m1_storage_v2";

export default function RuntimeProbe() {
  const [results, setResults] = useState<string[]>([]);
  const expected = useRef<string | null>(null);
  const record = (name: string, passed: boolean) =>
    setResults((previous) => [
      ...previous,
      `${name}: ${passed ? "PASS" : "FAIL"}`,
    ]);

  useDidShow(() => {
    const challenge = expected.current;
    if (!challenge) return;
    expected.current = null;
    void (async () => {
      let ok = false;
      try {
        const found = await Taro.getStorage({ key: RESULT_KEY });
        ok = found.data === challenge;
      } catch {
        ok = false;
      }
      record("navigation return", ok);
      try {
        await Taro.removeStorage({ key: RESULT_KEY });
      } catch {
        record("navigation result cleanup", false);
      }
    })();
  });

  const checkRuntime = () => {
    try {
      const info = Taro.getSystemInfoSync();
      record("runtime API", Boolean(info.platform && info.SDKVersion));
    } catch {
      record("runtime API", false);
    }
  };

  const checkAccountEnvironment = () => {
    try {
      const account = Taro.getAccountInfoSync();
      const appId = account.miniProgram?.appId;
      const envVersion = account.miniProgram?.envVersion;
      record("AppID available", Boolean(appId && appId !== "touristappid"));
      record(
        "WeChat environment reported",
        envVersion === "develop" ||
          envVersion === "trial" ||
          envVersion === "release",
      );
    } catch {
      record("AppID available", false);
      record("WeChat environment reported", false);
    }
  };

  const checkStorage = async () => {
    let wrote = false;
    try {
      await Taro.setStorage({ key: TEST_KEY, data: "probe-v2" });
      wrote = true;
    } catch {
      // Explicit FAIL is recorded below.
    }
    record("storage write", wrote);

    let read = false;
    try {
      read = (await Taro.getStorage({ key: TEST_KEY })).data === "probe-v2";
    } catch {
      // Explicit FAIL is recorded below.
    }
    record("storage read", read);

    let removed = false;
    try {
      await Taro.removeStorage({ key: TEST_KEY });
      removed = true;
    } catch {
      // Explicit FAIL is recorded below.
    }
    record("storage delete", removed);
  };

  const checkNavigation = async () => {
    const challenge = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    expected.current = challenge;
    try {
      await Taro.removeStorage({ key: RESULT_KEY }).catch(() => undefined);
      await Taro.navigateTo({
        url: `/pages/runtime-probe-target/index?challenge=${encodeURIComponent(challenge)}`,
      });
      record("navigateTo accepted", true);
    } catch {
      expected.current = null;
      record("navigateTo accepted", false);
    }
  };

  const checkCloudBase = async () => {
    record("CloudBase call", false);
    const response = await callConnectivityCheck(
      getWeChatCloudClient(),
      CLOUD_BASE_ENV_ID,
    );
    setResults((previous) => [
      ...previous.slice(0, -1),
      `CloudBase call: ${response.status}`,
    ]);
    if (response.status === "CALL_SUCCEEDED") {
      const value = response.result as
        | {
            result?: {
              httpStatus?: number;
              latencyMs?: number;
            };
            requestID?: string;
          }
        | undefined;
      const result = value?.result;
      setResults((previous) => [
        ...previous,
        `Supabase HTTP: ${result?.httpStatus ?? "UNKNOWN"}`,
        `Cloud latency: ${result?.latencyMs ?? "UNKNOWN"}ms`,
        `RequestId: ${value?.requestID ?? "UNKNOWN"}`,
      ]);
    }
  };

  return (
    <View>
      <Text>运行时诊断；仅 CloudBase 按钮会发起受控云调用。</Text>
      <Button onClick={checkRuntime}>检查运行时</Button>
      <Button onClick={checkAccountEnvironment}>检查 AppID 与运行环境</Button>
      <Button onClick={checkStorage}>检查 Storage</Button>
      <Button onClick={checkNavigation}>验证跳转和返回</Button>
      <Button onClick={checkCloudBase}>验证 CloudBase PG 云调用</Button>
      {results.map((result, index) => (
        <View key={index}>
          <Text>{result}</Text>
        </View>
      ))}
      <Text>SESSION_BRIDGE_UNPROVEN · REAL_DEVICE_NOT_VERIFIED</Text>
    </View>
  );
}
