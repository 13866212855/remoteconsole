# 远程控制台（remotecontrol）

一个面向机房 / 教室场景的**远程设备控制与协助管理后台**。管理员可以在网页端登记设备、发起远程协助会话、下发远程任务并留存审计记录；被控端通过接入码（enrollmentCode）上线、心跳上报并接收任务；访客通过会话码加入协助会话。

## 功能

- **设备台账**：按教室登记设备，记录主机名、IP、MAC、系统、状态与接入码。
- **上线与心跳**：被控 Agent 用接入码调用 `/api/agent/heartbeat` 上报在线状态与版本。
- **远程协助会话**：创建会话、访客加入、同意授权、信令消息交换（WebRTC 信令数据经后端中转）。
- **远程任务**：向设备下发任务（命令、截图等），跟踪排队 / 派发 / 执行 / 完成 / 失败状态。
- **审计日志**：记录建档、会话、任务等关键动作，便于追溯。
- **统一大模型能力**：内置 `src/lib/llm.ts`，提供文本对话、图片生成与智能图片优化（1200px 限制 + WebP 无损压缩）。

## 技术栈

- Next.js 16（App Router）+ React 19 + TypeScript
- Tailwind CSS 4 + lucide-react
- PostgreSQL + Drizzle ORM（`pg` 驱动）
- Docker 多阶段之外的单阶段生产构建

## 目录与端口约定

| 项目 | 值 |
| --- | --- |
| 镜像名 | `remotecontrol` |
| 容器名 | `remotecontrol` |
| 对外端口 | `7909`（HTTPS） |
| 容器内端口 | `443`（nginx）→ `3000`（Next.js） |
| Docker 网络 | `mynet` |
| 数据目录 | `D:\docker\remotecontrol\data`（本地） |
| HTTPS 证书 | 启动时按 `SERVER_HOSTS` 动态生成自签证书（含 SAN） |

## 运行方式

### 1. 本地开发

```bash
npm install
# 复制 .env.example 为 .env.local，配置 DATABASE_URL
cp .env.example .env.local
npm run dev
```

浏览器访问 `http://localhost:3000`。

### 2. 本地 Docker 一键部署（Windows）

双击或命令行运行：

```bat
redeploy.bat
```

脚本会依次：构建镜像 → 准备 mynet 网络与数据目录 → **自动创建并启动 PostgreSQL 容器 `remotecontrol-db`** → 停止删除旧容器 → 清理悬空镜像 → 启动新容器（映射 `7909:443`，nginx 提供 HTTPS）→ 健康检查与首页预热（自动建表并写入种子数据）。访问地址：`https://172.29.184.249:7909`（ZeroTier）、`https://localhost:7909`、`https://192.168.16.3:7909`（局域网）。

> 无需在本机安装 PostgreSQL。数据库容器名为 `remotecontrol-db`，数据持久化在 `D:\docker\remotecontrol\pgdata`；应用通过 `mynet` 网络内部的 `remotecontrol-db:5432` 连接，详见脚本顶部的 `DATABASE_URL`。

> **证书与访问地址**：脚本顶部 `SERVER_HOSTS=172.29.184.249,192.168.16.3,192.168.1.3,localhost` 决定证书 SAN，包含所有可能用来访问的地址。浏览器访问的地址必须出现在 SAN 里，否则会报"证书不受信任"；如需新增地址，改这里后重新运行脚本。首次访问仍会提示自签证书不受信任，点"高级 → 继续访问"即可（否则浏览器不会开放屏幕共享）。
>
> **端口约定**：`7901` 属于另一个应用 `personlearning_caozuoti`（个性化学习平台-操作题），本项目**不使用**该端口；本项目固定用 `7909`，两者互不冲突。

### 3. 远程服务器一键部署（Windows → Linux）

```bat
upload2remote.bat
```

脚本会：本地构建镜像 → 保存为 tar → scp 上传到 `172.29.173.42` → 远程 docker load → 准备目录与网络 → **自动创建并启动远程 PostgreSQL 容器 `remotecontrol-db`**（数据持久化在 `/bak/docker/remotecontrol/pgdata`）→ 停旧容器并启动新容器（`7909:443` HTTPS，接入 `mynet`）。完成后访问 `https://172.29.173.42:7909`。

> 无需在远程服务器预装 PostgreSQL。应用通过 `mynet` 网络内部的 `remotecontrol-db:5432` 连接，首次访问会自动建表与播种。远程脚本顶部 `SERVER_HOSTS=172.29.173.42,localhost` 决定证书 SAN，按实际 IP 修改。

## 环境变量

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL 连接串（必填） | 见各脚本 |
| `SERVER_HOSTS` | HTTPS 证书 SAN（逗号分隔的 IP/域名） | `172.29.184.249,192.168.16.3,192.168.1.3,localhost` |
| `HOST_PORT` | 对外 HTTPS 端口（`redeploy.bat`） | `7909` |
| `LLM_BASE_URL` | 大模型 API 端点 | `https://apihub.agnes-ai.com/v1` |
| `LLM_API_KEY` | 大模型 API 密钥 | 见 `.env.example` |
| `LLM_TEXT_MODEL` | 文本模型 | `Agnes-2.5-flash` |
| `LLM_IMAGE_MODEL` | 图片模型 | `Agnes-Image-2.1-flash` |

## 常用命令

```bash
npm run dev         # 开发
npm run build       # 构建
npm run start       # 生产启动
npm run lint        # 代码检查
npm run typecheck   # 类型检查
```

## 数据库迁移

表结构定义在 `src/db/schema.ts`，使用 Drizzle Kit 管理（配置见 `drizzle.config.json`）。

应用启动时由 `src/lib/seed.ts` 调用 `src/db/migrate.ts` 的 `ensureSchema()` 进行**幂等自动建表**（`CREATE TABLE IF NOT EXISTS`，可重复执行），随后写入演示种子数据。因此全新部署的空数据库也能直接打开首页，无需手工执行迁移。

## 屏幕共享与远程控制

本项目有两套通道，**请区分能力边界**：

| 通道 | 能力 | 前提 |
| --- | --- | --- |
| WebRTC 屏幕共享（访客页 `/join/[code]`） | 管理员**实时观看**客户机屏幕 + 聊天 + 审计（只读） | 客户机用 **HTTPS** 访问，浏览器才开放 `getDisplayMedia` |
| Agent 远程控制（会话页"远程控制"面板） | 鼠标点击、键盘输入、组合热键、截图回传、命令执行 | 客户机部署 `remote-agent.ps1` 并在线 |

### 为什么必须 HTTPS

浏览器的 `getDisplayMedia`（屏幕共享）只在"安全上下文"可用，即 **HTTPS 或 localhost**。`http://192.168.x.x:7909` 属于局域网明文 HTTP，浏览器会禁用该 API，导致"当前浏览器不支持屏幕共享"的提示。本项目已内置 nginx + 自签证书，请用 `https://` 访问（首次点"高级 → 继续访问"信任证书）。

### 关于"屏幕套屏幕"的无限镜像

如果来访者选择共享**整个屏幕**、且来访者页面上又显示着本地实时预览，预览画面会被再次捕获，形成画面套画面的无限镜像，管理员端看到的也是这种递归画面。已做如下优化：

- 来访者端共享后**默认隐藏本地实时预览**（改显示状态卡片），需要时可点"临时查看本地预览"，看完请关闭。
- 共享时向浏览器请求 `selfBrowserSurface: "exclude"`（Chrome/Edge 支持时自动排除当前标签页）。
- 强烈建议来访者共享**指定窗口或浏览器标签页**，而不是包含来访者页面的整个屏幕。
- 管理员端画面提供"全屏"按钮便于查看细节。

### 在客户机部署远程控制 Agent（Windows）

1. 在控制台"设备"页面为客户机建档，记下它的**接入码**（如 `EN-310011`）。
2. 把 `public/agent/remote-agent.ps1` 复制到客户机。
3. 用管理员 PowerShell 运行（把地址与接入码改成实际值）：

```powershell
powershell -ExecutionPolicy Bypass -File .\remote-agent.ps1 `
  -ServerUrl "https://172.29.184.249:7909" -EnrollmentCode "EN-310011" -AllowExec
```

- 不带 `-AllowExec` 则禁用"命令执行"，只允许鼠标/键盘/截图，更安全。
- `-ScreenshotSeconds 3` 控制截图回传频率（默认 3 秒）。
- Agent 会跳过自签证书校验以适配内网环境。

4. 回到控制台会话详情页的"远程控制"面板，即可看到客户机屏幕并操作。

> **合规提醒**：Agent 只能在你本人管理、且使用者**知情同意**的电脑上运行，切勿用于未授权监控。生产环境应增加设备密钥、任务签名、命令白名单与完整审计；命令执行能力请谨慎开启。
