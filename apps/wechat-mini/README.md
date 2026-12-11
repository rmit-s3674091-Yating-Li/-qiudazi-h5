> 代码更新：第18–99批共82份来源 Handoff 已完成语义收敛；M2 登录协调器、可信交换门禁、安全随机源、运行时组合和离线探针也已落仓。当前完整 G1 为 973 项离线测试、边界/类型/格式检查和真实 Taro webpack 构建通过；全部仍为 `OFFLINE_MOCK_ONLY`。正式身份保持 `SESSION_BRIDGE_UNPROVEN`，`wx.chooseLocation` 也未完成真实微信环境验收。[代码台账](../../docs/V8_CODE_BATCH_20261027.json)；[G2准备](../../docs/research/miniprogram/g2-test-integration-readiness.md)。

# 球搭子微信小程序 · 零新增外部付费离线 PoC

**状态（2026-10-27 同步）：第十三至十七批已合并到本次源码：新鲜构建产物、直接依赖锁完整性、共享域同步隔离、连续点击及身份时钟回拨防护。G1 已在完整工作区运行；精确提交与 CI 结果以 Git 和 `WeChat Mini G1` 工作流为准。正式微信登录仍为 `SESSION_BRIDGE_UNPROVEN`，未经发布验收。**

在仓库根目录执行：

```bash
# package-lock.json 已落仓；使用现有锁文件复现，只有有意更改依赖时才审核更新锁文件。
npm --prefix apps/wechat-mini ci
# 不会下载依赖或部署；失败时列出 G1_BLOCKED 原因：
npm --prefix apps/wechat-mini run preflight:g1
# 串行执行 offline tests → boundary → typecheck → Prettier → Taro build，任一步失败即停：
npm --prefix apps/wechat-mini run verify:g1
# 另在仓库根执行既有 H5 test/build 与必要格式/CI 检查；不改地图 P3。
```

H5 根目录的 `package.json`、构建、路由和地图 P3 不变。`scripts/sync-domain.mjs` 从仓库唯一真源 `src/domain/{types,ScoringEngine,QuickGroupConfig,ParticipantPointReceipt,AuthAccountGeneration}.ts` 复制生成文件到被 gitignore 的 `src/shared-domain/`；不在 H5 创建第二套计分规则。离线单测同时运行原 H5 与小程序生成规则，防止复制漂移。

小程序只展示模拟记分、Quick 规则和静态地图；`TaroTransport`/`TaroUpload` 只是平台原语封装，**没有接入真实 Supabase Storage/Auth**，不可用于生产。`MockIdentityServer` 的 `SESSION_BRIDGE_UNPROVEN` 是刻意失败关闭，绝不返回真实 JWT/refresh token。旧账号绑定 mock 仅凭预设的服务端证明；不通过昵称、头像或手机号相似性恢复。Admin 继续以 JWT Auth UUID 独立授权，不能通过 Profile alias 自动继承。

`project.config.json` 已配置用户提供的微信小程序 AppID `wxa9e631b1bcb2f5ed`，仅用于开发者工具识别工程；这不等于真实登录或发布资格已验证。所有分享/邀请 intent 只是路由语法，真实服务端仍必须检查有效期、接收人、角色、隐私及撤销状态。真实小程序合法域名、服务类目、个人主体认证、APP 备案、隐私配置和费用均待微信后台与官方原文核验。

**验收分层：** G1 `offline-test`、`typecheck`、`format`、`build` 的实际日志才能证明编译；G2 必须单独批准 TEST 微信→Supabase 可刷新会话、RLS、G/老郑历史 Profile/照片及 Admin 隔离；G4 还需个人主体类目/备案/合法域名、iOS/Android 中国真机、微信审核。三个 Gate 不得相互替代。

G1 通过仅表示本地源码测试和小程序构建通过；**不**表示微信 AppID、可刷新 Supabase Auth Session、G/老郑身份迁移、国内真机、备案/审核通过。真实登录仍为 `SESSION_BRIDGE_UNPROVEN`。`verify:g1` 不执行 npm install、Supabase 写入、微信 API、部署、push 或付费操作；依赖安装与测试由主 Chat 在批准的本地工作区完成。

## G1 仓库状态证据（第十一批）

`verify:g1` 在执行前后核对 Git HEAD 和小程序目录外已跟踪的 H5 文件变更；如果工作树在测试期间发生越界变更或 HEAD 变化则失败关闭，并记录 `G1_EVIDENCE_HEAD`。这仍不证明微信正式会话或真机审核通过。

第18–28批共11份候选代码尚未应用。本轮只同步研究/治理文档；当前路线及真实身份/媒体/地图/发布门槛见[实施 PRD](../../docs/research/miniprogram/miniprogram-implementation-prd.md)。不能把这些补丁的隔离结果当成本仓库 G1。


## CloudBase 免域名连通性探针（G2 准备）

已加入最小的微信云函数调用适配层：`src/platform/cloudbase-connectivity.ts` 会在微信运行时调用 `wx.cloud.init({ env })` 对应的 CloudBase 客户端，再调用 `qiudazi-mini-connectivity-check`。函数源码位于 `cloudbase/qiudazi-mini-connectivity-check/`，只访问固定 Supabase TEST `auth/v1/settings`，不携带凭据、不读写业务数据、不开放 HTTP 路由。

本地测试验证调用契约；`qiudazi-mini-connectivity-check` 已在体验环境部署并完成管理端实调用，返回 Supabase TEST `auth/v1/settings` 的预期 HTTP 401（未携带 API key），证明云函数到 Supabase 的 HTTPS 链路可达。微信开发者工具/真机仍需点击运行时诊断页中的“验证 CloudBase PG 云调用”完成客户端实测；管理端调用或离线 mock 不等于微信客户端验收，也不等于 Supabase Auth Session 已建立。
