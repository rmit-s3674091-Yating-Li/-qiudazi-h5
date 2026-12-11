import { useState } from "react";
import Taro, { useRouter } from "@tarojs/taro";
import { View, Text, Button, Map } from "@tarojs/components";
import { initialScore } from "../../shared-domain/ScoringEngine.ts";
import type { Rules } from "../../shared-domain/types.ts";
import { isValidQuickGroupConfig } from "../../shared-domain/QuickGroupConfig.ts";
import {
  encodeMiniPath,
  type NavigationIntent,
} from "../../core/navigation.ts";
import { OfflineShareFlow } from "../../core/share-flow-mock.ts";
import { decodeMiniLaunchIntent } from "../../core/launch-intent.ts";

import { advanceMockScore } from "../../core/mock-score.ts";

const mockRules: Rules = {
  best_of: 1,
  scoring_type: "points_11",
  custom_games_target: null,
  tiebreak_trigger: null,
  game_scoring: "advantage",
};

const demoIntents: NavigationIntent[] = [
  { kind: "event_view", eventId: "demo-event" },
  { kind: "private_preview", eventId: "demo-event" },
  { kind: "connection_invite", inviteRef: "demo-connection-123" },
  { kind: "player_claim", inviteRef: "demo-player-123" },
  { kind: "event_invite", inviteKind: "doubles", inviteRef: "demo-invite-123" },
  { kind: "score_match", eventId: "demo-event", matchId: "demo-match" },
];

function DeveloperProbe() {
  const router = useRouter();
  const receivedIntent = decodeMiniLaunchIntent(router.path, router.params);
  const [score, setScore] = useState(initialScore);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [shareFlow] = useState(() => new OfflineShareFlow());
  const [demoIndex, setDemoIndex] = useState(0);
  const [shareStatus, setShareStatus] = useState("NOT_STARTED");
  const [navigationHint, setNavigationHint] = useState<NavigationIntent | null>(
    null,
  );
  const selectedIntent = receivedIntent ?? demoIntents[demoIndex];
  const resumeShare = (confirmed: boolean) => {
    const result = shareFlow.resumeNavigation(confirmed);
    setShareStatus(result.status);
    setNavigationHint(result.status === "NAVIGATE_ONLY" ? result.intent : null);
  };
  const add = (side: "A" | "B") => {
    setScore((previous) => advanceMockScore(mockRules, previous, side));
  };
  return (
    <View className="poc">
      <View className="card">
        <View className="title">球搭子 · 小程序离线 PoC</View>
        <View className="note">
          模拟数据；没有真实微信登录、赛事写入或 Supabase Session。
        </View>
        <Text>
          11 分制记分：{score.points[0]} : {score.points[1]}
        </Text>
        <View>
          <Button onClick={() => add("A")}>A 得分</Button>
          <Button onClick={() => add("B")}>B 得分</Button>
        </View>
        <Text>胜方：{score.winner ?? "未结束"}</Text>
      </View>
      <View className="card">
        <Text>
          Quick 循环+淘汰示例（8 人 / 2 组 / 每组出线 2 人）：
          {isValidQuickGroupConfig(8, 2, 2) ? "有效" : "无效"}
        </Text>
        <View className="note">
          分享路径示例：
          {encodeMiniPath({ kind: "event_view", eventId: "demo-event" })}
        </View>
        <View className="note">
          收到的模拟分享类型：{receivedIntent?.kind ?? "无有效分享参数"}
        </View>
        <View className="note">
          仅解析导航；不会自动登录、报名、接受邀请或认领历史账号。
        </View>
      </View>
      <View className="card">
        <View className="title">分享 → 模拟身份 → 导航提示</View>
        <View className="note">
          {receivedIntent ? "当前分享链接" : "本地六类样例"}：
          {selectedIntent.kind}
          。本演示不调用 wx.login，不产生 Supabase Session，也不执行邀请或记分。
        </View>
        {!receivedIntent && (
          <Button
            onClick={() => {
              shareFlow.reset();
              setNavigationHint(null);
              setShareStatus("NOT_STARTED");
              setDemoIndex((index) => (index + 1) % demoIntents.length);
            }}
          >
            切换下一类分享样例
          </Button>
        )}
        <Button
          onClick={() => {
            setShareStatus(shareFlow.capture(selectedIntent));
            setNavigationHint(null);
          }}
        >
          暂存导航意图（仅内存）
        </Button>
        <Button
          onClick={() => setShareStatus(shareFlow.simulateLocalActor("A"))}
        >
          模拟本地身份 A（非微信登录）
        </Button>
        <Button onClick={() => resumeShare(false)}>尝试恢复导航</Button>
        {shareStatus === "CONFIRM_REQUIRED" && (
          <Button onClick={() => resumeShare(true)}>
            明确确认导航（不会接受邀请）
          </Button>
        )}
        <Button
          onClick={() => {
            setShareStatus(shareFlow.switchLocalActor("B"));
            setNavigationHint(null);
          }}
        >
          模拟切换到身份 B（旧意图失效）
        </Button>
        <Button
          onClick={() => {
            shareFlow.reset();
            setShareStatus("CLEARED");
            setNavigationHint(null);
          }}
        >
          清除本地模拟状态
        </Button>
        <Text>模拟状态：{shareStatus}</Text>
        {navigationHint && (
          <View className="note">
            仅产生导航提示：{navigationHint.kind}
            ；真实服务端权限、有效期及接收人均未验证。
          </View>
        )}
      </View>
      <View className="card">
        <View className="title">M1 微信运行时诊断</View>
        <Text>
          检查运行时、Storage 与页面返回；仅本机执行，不联网、不登录。
        </Text>
        <Button
          onClick={() => {
            void Taro.navigateTo({
              url: "/pages/runtime-probe/index",
            }).catch(() => {
              void Taro.showToast({
                title: "诊断页打开失败",
                icon: "none",
              });
            });
          }}
        >
          打开运行时诊断
        </Button>
      </View>
      <View className="card">
        <View className="title">M2 登录协调器（离线探针）</View>
        <View className="note">
          仅准备一次性 wx.login code；不调用真实 Supabase，不签发或保存会话。
        </View>
        <Button
          onClick={() => {
            void Taro.navigateTo({ url: "/pages/wechat-login-probe/index" });
          }}
        >
          打开 M2 登录探针
        </Button>
      </View>
      <View className="card">
        <Text>地图仅展示固定模拟位置；未启用定位、POI 搜索、网络请求。</Text>
        <Map
          onError={() => setMapUnavailable(true)}
          className="mock-map"
          latitude={39.9}
          longitude={116.4}
          scale={11}
        />
        {mapUnavailable && <Text>模拟地图暂时无法显示。</Text>}
        <Text>真实场馆选择：需另行真机与城市边界验收。</Text>
      </View>
    </View>
  );
}

export default function Index() {
  const router = useRouter();
  const intent = decodeMiniLaunchIntent(router.path, router.params);
  const [developerMode, setDeveloperMode] = useState(false);
  const [section, setSection] = useState<"home" | "lobby" | "detail">("home");
  if (intent || developerMode) {
    return (
      <View>
        {!intent && <Button onClick={() => setDeveloperMode(false)}>返回首页</Button>}
        <DeveloperProbe />
      </View>
    );
  }
  return (
    <View className="poc">
      <View className="card">
        <View className="title">球搭子</View>
        <View className="note">离线体验版 · 以下赛事为模拟数据</View>
        {section !== "home" && (
          <Button onClick={() => setSection(section === "detail" ? "lobby" : "home")}>
            返回
          </Button>
        )}
        {section === "home" && (
          <View>
            <Button onClick={() => setSection("lobby")}>赛事大厅</Button>
            <Button onClick={() => {
              void Taro.navigateTo({ url: "/pages/event-create-poc/index" }).catch(() => {
                void Taro.showToast({ title: "页面打开失败", icon: "none" });
              });
            }}>创建赛事（离线验证）</Button>
          </View>
        )}
        {section === "lobby" && (
          <View>
            <View className="title">赛事大厅</View>
            <View className="card">
              <Text>周末网球友谊赛 · 模拟赛事</Text>
              <View>循环赛 · 8 人</View>
              <Button onClick={() => setSection("detail")}>查看赛事详情</Button>
            </View>
          </View>
        )}
        {section === "detail" && (
          <View>
            <View className="title">周末网球友谊赛</View>
            <View>赛事形式：循环赛</View>
            <View>人数上限：8 人</View>
            <View>场地：待定</View>
            <View className="note">仅展示模拟详情，不执行报名或真实数据写入。</View>
          </View>
        )}
      </View>
      {section === "home" && (
        <Button onClick={() => setDeveloperMode(true)}>开发测试入口</Button>
      )}
    </View>
  );
}
