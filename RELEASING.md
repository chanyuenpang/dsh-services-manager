# dsh-services-manager 发布流程

自 0.2.7 起，npm 发布走 GitHub Actions 可信发布（OIDC），不使用 npm token，也不要用本机 `npm publish`。当前状态：**已走通**（0.2.7 于 2026-12-25 发布）。

## 1. 触发方式

`.github/workflows/publish.yml`，在默认分支 `master`：

- 推送 `v<package.json version>` tag：先验证，再正式发布。
- 手动运行（workflow_dispatch）：默认只验证；显式选 `publish=true` 才发布。

发布前 workflow 跑的门禁：tag 与版本号一致 → `npm test` → `npm run verify-cli-package`（离线打包、含空格的全新目录安装、非仓库 cwd 的入口与 .bin、隔离认证 HTTP）→ npm OIDC 预检（交换失败即停）→ `npm publish --provenance`。已在 npm 上的版本不会重发。

真机门禁（沙箱启动、不重启 dsh）仍是本机的事，见 [AGENTS.md](AGENTS.md)；workflow 不替代它。

## 2. 发版步骤

```bash
# 1. 代码已提交在 master，版本号已升
npm test && npm run verify-cli-package
# 2. 只验证一次
gh workflow run publish.yml --repo chanyuenpang/dsh-services-manager --ref master -f publish=false
gh run watch <run-id> --repo chanyuenpang/dsh-services-manager
# 3. 打 tag 正式发布（tag 已存在则不要移动它）
git tag v<版本> && git push origin v<版本>
#    或在 master 上手动运行并选 publish=true：
#    gh workflow run publish.yml --repo chanyuenpang/dsh-services-manager --ref master -f publish=true
# 4. 等运行结束，日志里必须有 "+ dsh-services-manager@<版本>"
# 5. 核对 registry（刚发布后可能要等几分钟）
npm view dsh-services-manager dist-tags.latest dist.integrity
# 6. 从 registry 干净安装一次：新目录里 npm install dsh-services-manager@<版本>，运行 node node_modules/dsh-services-manager/src/cli.mjs --help
# 7. 更新 README 里的固定版本示例与 GitHub Release 说明
```

## 3. npm 可信发布连接的规矩

- 连接：GitHub Actions · `chanyuenpang/dsh-services-manager` · `publish.yml`，允许 `npm publish` 和 `npm stage publish`。
- 新建连接后状态是 **Pending validation**，必须在页面给出的期限内（约两天）通过它成功发一次，否则变成 **Expired**，CI 的 OIDC 交换会被拒（`npm denied OIDC exchange`）。过期后删掉重建、立刻发一次。
- 在 npm 上新建、修改、删除连接，每次都要账号本人过两步验证；**等页面回到包的 Settings 页并看到连接出现在列表里**才算存上。

## 4. 本机 npm token 只是备用

npm 已明示 2027 年 1 月起吊销绕过两步验证的 token。不要依赖本机 token 发版。
