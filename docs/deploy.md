# 知屿行舟 · 上云部署手册

> 前提认知：本应用默认为"本机单人"设计。上云后，你的学习数据与（若配置）模型密钥
> 都存放在云服务器上，由访问口令保护。本地版与云版数据**互不相通**，用「导出备份 /
> 导入备份」在两边搬运。

## 三枚云档案环境变量（不设 = 纯本机模式）

| 变量 | 作用 | 上云必设？ |
|---|---|---|
| `ZHIYU_BIND` | 监听地址，容器内设 `0.0.0.0` | 是（Dockerfile 已内置） |
| `ZHIYU_ACCESS_PASSWORD` | 访问口令（HTTP Basic）。不设 = 谁都能进 | **是，务必长随机** |
| `ZHIYU_ALLOWED_HOST` | 放行的公网域名，逗号分隔 | 是（填平台给的域名） |
| `ZHIYU_MODEL / _API_KEY / _BASE_URL` | BYOK 模型接入 | 可选（注意密钥从此在服务器上） |
| `ZHIYU_DATA_DIR` | 数据目录 | 指到持久卷（Dockerfile 已内置 /data） |

探活：`GET /healthz` 永远免检，只回 `{"ok": true}`。

## 路线 A（推荐）：Railway —— 不用装 Docker，GitHub 仓库直连

1. 用浏览器打开 https://railway.app → **Deploy from GitHub repo** → 登录 GitHub，授权本仓库
   （Voyage-to-the-Isles-of-Knowledge）
2. Railway 自动读取仓库根的 `Dockerfile` 构建（首次约 3–5 分钟）
3. 打开服务 → **Settings → Networking → Generate Domain**，得到 `xxx.up.railway.app`
4. **Variables** 页添加：
   - `ZHIYU_ACCESS_PASSWORD` = 自己现编的长口令（如 20 位随机，记牢——这是唯一的门）
   - `ZHIYU_ALLOWED_HOST` = 第 3 步的域名
   - （可选）`ZHIYU_MODEL` / `ZHIYU_API_KEY` / `ZHIYU_BASE_URL`
5. **Volumes** → New Volume → 挂载路径填 `/data`（学习数据的家，重启不丢）
6. 浏览器打开域名 → 弹登录框 → 用户名随便填、密码填第 4 步口令 → 进入知屿行舟
7. 把本机数据搬上去：本机开 8765 → 设置与备份 → 导出备份 → 云版导入

费用：Railway 有一次性 $5 试用额度，之后约 $5/月起。数据卷按量计费（很便宜）。

## 路线 B：国内/海外 VPS（有 SSH 基础可选）

```
scp -r zhiyu.jar public/ user@服务器:/opt/zhiyu/
cd /opt/zhiyu
ZHIYU_BIND=0.0.0.0 ZHIYU_DATA_DIR=/opt/zhiyu/data \
ZHIYU_ACCESS_PASSWORD='长口令' ZHIYU_ALLOWED_HOST='域名或IP' \
nohup java -jar zhiyu.jar --server.port=8080 >/var/log/zhiyu.log 2>&1 &
```

注意：裸 IP 走 HTTP 时口令是明文传输，**建议配域名 + Caddy 自动 HTTPS**。
国内服务器绑域名需 ICP 备案（数周），怕麻烦选香港/海外节点。

## 路线 C：Fly.io（要本地装 flyctl + Docker，略过细节）

`fly launch` 读 Dockerfile → 卷挂 /data → secrets 存口令 → 域名进 ALLOWED_HOST。

## 注册模式（多用户，账户体系）

默认不设开关时，服务器与本机版行为完全一致：单租户、无登录。设 `ZHIYU_OPEN_REGISTRATION=1`
后启用账户体系，任何人访问都会先看到登录/注册页：

- 每个注册用户一套独立数据（`<data>/users/<uid>/zhiyu.db3`），互相看不到对方的课程、记录与备份。
- 会话 Cookie `zhiyu_session`（HttpOnly + SameSite=Lax，HTTPS 下加 Secure，30 天有效）；
  服务端只存令牌哈希与 PBKDF2 口令哈希，数据库里没有明文口令。
- 注册/登录按来源 IP 限流 10 次/分钟，超限回 429。
- `/healthz` 与静态资源免登录；其余 `/api/*` 一律要求有效会话（401 `login:true` → 前端弹登录页）。

### 开启步骤（已有单租户数据在跑的服务器）

```
# 1. 部署含账户代码的新 jar 与前端文件（见 java/tools/deploy-vps.sh）
# 2. 先停服务再迁移——复制旧库期间不能有进程在写它：
systemctl stop zhiyu
cd /opt/zhiyu
ZHIYU_DATA_DIR=/opt/zhiyu/data java -jar zhiyu.jar --migrate-single-user '<你的用户名>' '<你的口令>'
#    ↑ 建首个账户，并把 data/zhiyu.db3 收编进 users/<uid>/zhiyu.db3（旧库原件保留，等于白得一份原始备份）
#    ⚠ 口令会短暂出现在进程列表与 shell 历史里，执行完记得 history -c
# 3. 开启注册门并启动：
echo 'ZHIYU_OPEN_REGISTRATION=1' >> /etc/zhiyu.env
systemctl start zhiyu
```

之后你自己用首账户登录即可看到原有全部数据；朋友各自注册，互不相通。

### 诚实警告：没有找回渠道

口令只以 PBKDF2 加盐哈希保存，**忘记口令 = 该账户数据无法再访问**（无邮箱验证、无重置链接）。
请用户定期用「设置 → 导出备份」把数据存回自己手里。服务器侧管理员也**无法**替人重设口令，
只能删 `users/<uid>/` 目录与 `accounts.db3` 里对应行（等于销号）。

### 安全注意

- 限流与 `X-Forwarded-Proto` 判定都采信 `X-Forwarded-For` / `X-Forwarded-Proto` 头，
  只在"应用仅经反代（Caddy）访问、`ZHIYU_BIND=127.0.0.1`"的前提下成立。不要让 8080 直接暴露公网。
- 开放注册 = 任何人都能在你的服务器上注册账号占一个数据目录。v1 靠 IP 限流兜底；
  若被灌水，关掉开关（删 `ZHIYU_OPEN_REGISTRATION`）即回到单租户模式，数据不丢。
- 旧版 `ZHIYU_ACCESS_PASSWORD`（HTTP Basic）若仍设置，会叠在登录页之前形成双重门：
  访客要先过浏览器 Basic 弹窗才能看到注册页。注册模式上线后建议不再设置 Basic。

## 自动备份（本服务器已配置）

`/opt/zhiyu/backup.py` + cron 每日 04:30：用 SQLite 在线备份 API（先 WAL checkpoint 再 `backup()`，事务安全）快照 accounts.db3 与每个用户库到 `/opt/zhiyu/backups/`，保留最近 14 份。恢复：停服务 → 把对应 `user-*.db3` 复制回 `users/<uid>/zhiyu.db3` → 起服务。

## 邮件找回（DirectMail，可选）

注册模式下可叠加"忘记密码→邮件重置"。环境变量（缺失=邮件通道自动关闭，备用码不受影响）：

```
ZHIYU_SMTP_HOST=smtpdm.aliyun.com
ZHIYU_SMTP_PORT=465
ZHIYU_SMTP_USER=noreply@你的域名
ZHIYU_SMTP_PASS=SMTP专用密码
ZHIYU_MAIL_FROM=noreply@你的域名
```

前置（阿里云控制台）：开通邮件推送 → 验证发信域名（加 SPF/DKIM TXT 记录）→ 建 SMTP 发信地址。实测 smtpdm.aliyun.com:465 从海外服务器可直连。

## 前后端同版部署（lazy-study-content 起为硬约束）

**SW 缓存滚动纪律（offline-mode 起）**：增删任何前端文件（尤其 route-assets GROUPS 组）必须同步 `public/sw.js` 的 PRECACHE 清单**并把 CACHE 名尾号 +1**——不滚号客户端旧桶永不重取，等于发了个没人看见的版本。**同时把 `public/index.html` 的 `<meta name="zhiyu-build" content="...">` 改成同一 CACHE 名**：预缓存静态资源走 cache-first，旧 SW 靠这个构建号识别「刚发新版」并在当次加载退回网络取新脚本（`tests/boot-perf.test.js` 已锁定两者同名）。

摘要接口不再下发 `questions/flashcards`，题目改由 `GET /api/courses/{id}/points/{pid}/study` 按需回源。**jar 与 public 必须同版一起换、一起回滚**——只换 jar 会让旧前端缺题、只换 public 会让新前端拿旧摘要空转。部署脚本 `Temp\zhiyu_deploy_lazy.py` 已把"上传双件→字节校验→旧件备份（`zhiyu.jar.pre-lazy`/`public.pre-lazy.tgz`）→停服→替换→重启→healthz"焊成一条，回滚就是把备份件反向 mv 回去再 restart。12-26 已同版上线 zhiyuxingzhou.online 并公网回归全绿（摘要 57KB/零题库泄漏/study 200/304/404/ETag 全中）。

## 官网静态托管（12-27 起）

- 布局：`www.zhiyuxingzhou.online` = 官网落地页（Caddy file_server 出 `/opt/zhiyu/site`）；`/en/` = 官网英文版（`site/en/index.html`，与中文页头部语言入口互指）；裸域 = App（反代 8080）；github.io 保留为镜像不再主推
- **改官网必同步两处**：`git push`（Pages 镜像自动重建）+ 把 `site/` 重新打包上传 `/opt/zhiyu/site`（tar → 字节校验 → 解压覆盖，零停机）
- **Caddy 改动纪律**：先 `cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.pre-<本次事由>`，`caddy validate` 通过才 `systemctl reload caddy`，失败立即回拷重载。现存回滚链：`.before-20261226-052132 / .pre-dl / .pre-site / .pre-site2`

## 发布 GitHub Release 的标准流程（v0.9.0/v0.9.1 实操固化）

1. **锚定干净树**：`git worktree add -f ~/zhiyu-rel <已验证提交>`——绝不从有并行会话脏改动的工作区打发布包
2. 构建 jar（`mvn -q -f java/pom.xml package -DskipTests`）→ Python `zipfile` 组装 `zhiyu-vX.Y.Z.zip`（zhiyu.jar + public/ + 两个 .cmd + README，顶层目录名=包名；**勿用 shell tar 打 C:\ 路径**）
3. APK：`~/zhiyu-twa` 里 sed 抬 versionCode/versionName → gradle assembleRelease（JAVA_HOME=C:\jdk-21）→ 产物即签名 release 包。**0.9.2 起为独立内核壳**（MainActivity+系统 WebView，不再依赖 Chrome/TWA；改图标=重跑 `Temp\gen_icons.py` 再打包；测试要点：国产系统冷启不闪退、断网进中文提示页、上传资料能唤起文件选择）
4. 建 Release：`curl` GitHub API，token 用 `printf ... | git credential fill` 现取现用（**绝不 cat/打印**，auto 模式分类器也拦）；`target_commitish` 填 **40 位 SHA** 而非分支名，tag 就锚在测过的提交上
5. 上传资产：uploads.github.com，35MB 包必带 `--retry 3 --retry-all-errors` + 失败循环
6. **下载入口一律走自有域名稳定直链**（12-27 起因 GitHub 对国内移动网按出口 IP 浮动 403，发布物必须自托管）：站点首屏/扫码卡/FAQ、App 内「更多功能」、README 全部指向 `https://zhiyuxingzhou.online/dl/zhiyu-latest.apk` 与 `/dl/zhiyu-latest.zip`——**文件名不含版本号，发版后这些链接与二维码永远不用改**。GitHub Release 降级为海外镜像（页面只留"历史版本/海外镜像"入口）
7. **发布物同步上服务器**（每次发版必做，替代旧的"改直链"仪式）：上传 `zhiyu-latest.apk`+`zhiyu-latest.zip`（新字节的副本）与带版本名副本到 `/opt/zhiyu/dl/`，逐字节校验，再 curl 自家域名回读确认 200+字节一致；`sw.js` 对 `/dl/` 已直通不缓存（大文件不进 SW 桶），改过 workspace.js 等壳文件时记得滚 CACHE 尾号（当前 v5）。二维码只在 URL 变化时重生成：`segno.make(url, error='m').save(path, scale=6, border=2, dark='#0e1c26', light='#f2ede2')`
8. 收尾：`git worktree remove`；API 复查 `releases/tags/vX.Y.Z` 的资产名与字节数

## 凭据卫生

- **凡在聊天里贴过的口令一律视为泄露，立即轮换**。12-26 已轮 VPS root 口令（新值存 `Temp\zhiyu-creds\root-vps-密码.txt`，仅阿里云 VNC 控制台用；SSH 走 `~/.ssh/id_ed25519` 密钥，服务端实测 `passwordauthentication no`）
- 轮换验证三连：改密 → 密钥登录仍 OK → 密码登录被拒（BadAuthenticationType）
- SMTP 口令轮换需去阿里云 DirectMail 控制台重置发信地址密码，再改服务器 env 并重启 zhiyu 服务
- 知屿网站账号（owner）口令若怀疑泄露：登录设置页改密或用备用码重置（recover 备用码通道自带"吊销全部旧会话+换新备用码"，就是最好的改密路径）
- **代理/脚本读凭据的军规（12-27 事故沉淀）**：任何探测、验收、子代理脚本需要凭据时，只允许"进程内读取直接使用"，**绝不允许 cat/grep/打印文件哪怕打码版**——12-27 验收代理自以为脱敏地打印了凭据文件结构（值在标签下一行，掩码没盖住），口令+备用码进会话记录，被迫二次轮换。给子代理的简报要写死这条。

## 日常纪律

- **备份双保险**：服务器每日自动快照（见上）+ 你每周在应用内「导出备份」存回自己电脑一份
- **关站**：删域名解析或删 `ZHIYU_OPEN_REGISTRATION` 即回单租户，数据不丢
- **忘记登录口令**：用注册时保存的备用码找回（设置页可重新生成）；配了 SMTP 也可邮件重置

## 备用码与邮件找回（已上线）

- **备用码**：注册成功即弹 5 枚 `XXXX-XXXX`（只显示一次，可下载 txt）；登录页「忘记密码」→ 用户名+码+新密码当场重设；用一即整套换发。设置页「备用码」可重新生成。
- **邮件重置**：配了 `ZHIYU_SMTP_*` 后点亮。重置链接**只发账户绑定的邮箱**（注册时选填或设置页绑定），申请人当场填别人地址无效——这是防账户劫持的刻意设计。令牌 30 分钟单次。
- **限流**：找回按账户 5 分钟 1 次、按 IP 每小时 5 次；输错也要等，文案已提示用户。
- 生产已验证：注册发码、码重设+旧会话吊销、绑定邮箱、forgot 实发到 QQ 邮箱收信。

## 前端 immutable 构建与发布（v44 起）

- **构建**：仓库根目录执行 `node tools/build.mjs`（或 `npm run build`），输入 `public/`、输出干净的 `dist/`；esbuild 固定 `0.28.2` 压缩全部 CSS/JS，内容与图片资源按内容哈希 8 位命名（`name.<8hex>.ext`）；`index.html`、`sw.js`、`manifest.webmanifest`、`admin.html`、`404.html`、`privacy.html` 保持原名。构建会自动把源 `zhiyu-static-vN` +1 并同步写进 `index.html` 的 `zhiyu-build` 和 `sw.js` 的 `CACHE` 桶。
- **引用重写与门禁**：`dist` 内 HTML/CSS/JS、manifest、`sw.js` PRECACHE 中的引用全部替换为哈希路径（含压缩后无引号 `url(...)` 兜底替换）。构建末尾内置完整性门禁，任一不过非零退出：
  1. 所有静态字面量引用在 `dist` 中存在、无孤儿文件、PRECACHE 每项存在；
  2. 禁止产物中出现被 `${...}` 截断的动态 `assets/` 路径（如 `assets/book${i}.svg`——必须写成完整字面量数组按下标取，封面 `book0–3.svg` 即按此改造）；
  3. `route-assets.js` 的 `GROUPS`/`LANG_GROUPS` 全部按需 CSS/JS 必须已进 SW `PRECACHE`——保证**进应用后切页**由 SW cache-first 瞬时命中、离线也能切，且哈希名与内容一一对应，发版后不会串旧或 404。
- **Caddy 缓存矩阵（`zhiyuxingzhou.online`）**：
  - `@hashed`（`path_regexp \.[0-9a-f]{8}\.(css|js|webp|png|svg|ico|woff2)$`）→ `Cache-Control: public, max-age=31536000, immutable`
  - `@staticapp`（常规静态扩展名 + `not path_regexp` 排除哈希）→ `Cache-Control: public, max-age=3600`（保留给并存旧文件与回滚）——两个匹配器互斥，杜绝 header 排序覆盖
  - `/sw.js`、`/manifest.webmanifest`、`/`、`/index.html`、`/404.html`、`/admin.html`、`/privacy.html` → `Cache-Control: no-cache`
  - `reverse_proxy` 块内保留 `header_down -Cache-Control` 防后端头叠加成双头。
- **并存式部署顺序（不重启 Java、不动 jar）**：
  1. 备份线上 `public` 到 `public.pre-rNN`；
  2. 只把新增哈希文件（临时文件 sha256 校验后 `mv` 原子就位）上传到 `/opt/zhiyu/public`，**旧未哈希文件原样保留**；先直连 `127.0.0.1:8080` 抽样回读确认 Java 对新文件即时可读且字节一致；
  3. Caddy 备份 → `caddy validate` → `systemctl reload caddy`，验证哈希 immutable、旧名 3600、切换文件 no-cache 均为单条头；
  4. 最后原子替换 3 个切换文件 `index.html`、`sw.js`、`manifest.webmanifest`，公网逐字节回读 `/` 与三文件确认切换完成。
- **秒级回滚**：只需把 `public.pre-rNN` 里的上述 **3 个切换文件**拷回 `/opt/zhiyu/public`（临时文件 + `mv`）。旧未哈希 CSS/JS 从未被删除，旧壳立即可用；已在内存中运行旧壳的用户切页也不会 404。演练恢复：把本版 3 个切换文件重新放回即回到新版。
