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

## 日常纪律

- **备份**：每周在云版「导出备份」存回本机一份；服务器挂了数据也能在新实例复活
- **换口令**：改 `ZHIYU_ACCESS_PASSWORD` 重新部署即可（Basic 无会话残留，刷新生效）
- **关站**：删域名或把口令改掉，一分钟下线
- 忘记口令：平台 Variables 里可直接看/改，不存在找回问题
