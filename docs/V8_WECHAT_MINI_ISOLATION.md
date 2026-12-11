# V8 微信小程序独立工程边界

记录日期：2026-12-09

## 冻结的 H5 基线

- H5 分支：`feature/v8-confirmed-20261011`
- H5 基线 HEAD：`5056ecd516f4a48133a0b81058da3001d13b2809`
- H5 PR：Draft #26
- H5 Preview：`https://qiudazi-h5-m5wanht1i-graceharuka233-6548.vercel.app`
- H5 Preview Deployment：`dpl_2XVbrymTegWRtirhfDiZD8pqR27M`
- H5 状态：冻结保护；本轮不重新部署、不修改 H5 业务代码。

## 小程序分支

- 分支：`feature/wechat-mini-g2`
- 初始基线：上述 H5 HEAD
- 目录：`apps/wechat-mini/`
- 构建方式：微信开发者工具导入 `apps/wechat-mini/dist/`，或执行 `npm --prefix apps/wechat-mini run build:weapp`。
- 当前认证状态：`SESSION_BRIDGE_UNPROVEN`；G1 离线 PoC 不能证明真实微信登录或可刷新 Supabase Session。

## 允许修改

- `apps/wechat-mini/`
- 小程序专用测试、脚本、锁文件和构建配置。
- `.github/workflows/wechat-mini-g2.yml`
- 本隔离文档及 `V8_WECHAT_MINI_G2_STATE.json`。

## 禁止修改

- H5 `src/`、`api/`、`public/`、`vercel.json` 和根 `package.json`。
- 现有 H5 工作流、地图/场馆逻辑、登录流程、共享运行时和 Edge Functions。
- Supabase Auth、RLS、数据库结构、既有业务数据及生产配置。

CI 同时执行正例和反例路径门禁：小程序目录内变更通过，H5 源码、API、部署配置和 H5 工作流路径被拒绝。该门禁不替代代码审查，也不允许把测试会话当作正式认证。

## 当前 G2 缺口

可以在本分支继续完成：AppID 工程配置、服务端变量契约、code2Session 请求校验/脱敏/重放防护、隔离测试和微信运行时适配。

尚需用户/外部环境操作：微信开发者工具真机登录、微信公众平台合法域名与隐私配置、TEST 环境真实 `code2Session` 交换、Supabase 可刷新 Session Bridge、历史 Profile 绑定/RLS/媒体权限验收。不得在未验证前将 `SESSION_BRIDGE_UNPROVEN` 改为通过。
