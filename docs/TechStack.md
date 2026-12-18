# 打卡系统技术栈与环境

> 本文档记录项目的技术选型与运行环境。产品需求见 [PRD](PRD.md)，用户故事见 [UserStories.md](UserStories.md)。

## 1. 技术栈

| 层次 | 选型 | 说明 |
| --- | --- | --- |
| 前端框架 | Next.js（App Router） | 页面与路由统一由 App Router 组织 |
| 样式 | Tailwind CSS | 原子化样式，不额外引入 UI 组件库 |
| 后端与数据库 | Supabase | 提供账号认证、数据库与数据访问权限控制；使用云端免费版，无需本地安装 |
| 版本控制 | Git | 主分支保护，改动通过分支提交 |
| 发布 | GitHub + Vercel | 代码托管在 GitHub，Vercel 关联仓库自动构建部署 |

## 2. 环境说明

### 2.1 本地开发

- 需要 Node.js 与包管理器，用于安装依赖并启动 Next.js 开发服务。
- Supabase 使用云端免费版项目，通过项目地址与密钥接入，不搭建本地数据库。
- 前后端代码在同一 Next.js 工程内，无独立后端服务。

### 2.2 生产环境

- 代码推送至 GitHub 后由 Vercel 构建部署。
- 环境变量（Supabase 项目地址、密钥等）在 Vercel 项目中配置，不写入代码仓库。
- Vercel 的访问与部署依赖网络环境，仅适用于网络可正常访问的参与者；网络受限时需自行准备替代部署方式。

## 3. 技术约束

- **免费版额度**：Supabase 免费版在存储、带宽、休眠策略上有额度限制，需避免高频轮询与大数据量查询。
- **无需自建服务**：不引入独立服务器、定时任务或消息队列，主动提醒类能力不在当前范围（见 PRD 第 8 节）。
- **数据归属**：权限隔离必须在数据层生效（依赖 Supabase 的数据访问控制能力），不能只依赖前端隐藏。

## 4. 暂不引入

- 移动端 App、桌面端客户端
- 独立后端服务与自建数据库
- Docker 本地环境与自托管部署
- 除 GitHub、Vercel、Supabase 之外的第三方服务

## 5. 邮箱验证码与密码管理

**方案**：使用 Supabase Auth 的邮件 OTP，自己不发信、不建验证码表。验证码的生成、校验、过期与重发限流全部由 Supabase 负责，前端只调用 `signUp` 与 `verifyOtp`。

**发件箱**：Supabase 默认邮件服务只能发给项目团队成员，配额低，因此配置自定义 SMTP，发件人使用个人 QQ 邮箱。

**配置位置（均在外部后台，不进代码仓库）**：

| 项目 | 位置 |
| --- | --- |
| SMTP 主机 / 端口 / 账号 / 授权码 / 发件人 | Supabase 控制台 → Authentication → Emails → SMTP Settings |
| 开启邮箱注册与邮箱确认 | Authentication → Providers → Email |
| 验证码模板（含 6 位验证码） | Authentication → Email Templates → Confirm signup、Reset password |
| 重发间隔与有效期 | Authentication → Rate Limits（60 秒重发冷却）、OTP 过期时间（设为 10 分钟，注册与找回共用同一值） |
| QQ 邮箱 SMTP 开关与授权码 | QQ 邮箱 → 设置 → 账号 |

SMTP 参数：主机 `smtp.qq.com`，端口 `465`（SSL），用户名与发件人均为完整 QQ 邮箱，密码填授权码（非登录密码）。代码仓库只保存 `NEXT_PUBLIC_SUPABASE_URL` 与 publishable key（`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`），授权码只存 Supabase 后台。

**密码相关**：

- 忘记密码：`resetPasswordForEmail` 发恢复邮件（模板含 `{{ .Token }}`）→ `verifyOtp({ type: 'recovery' })` → `updateUser({ password })` → `signOut` 回登录页。
- 修改密码：先用旧密码 `signInWithPassword` 校验，通过后 `updateUser({ password })`，再强制 `signOut`。Supabase 无独立旧密码校验接口，因此用一次静默登录代替。
- 保持 Supabase「Secure password change」关闭，否则每次改密会额外发信。

**分阶段**：

1. **Mock 阶段（已完成）**：注册页与忘记密码页做完整界面与交互，获取验证码按钮只做 60 秒重发冷却，验证码使用固定值 `123456` 通过校验，不真实发信；修改密码校验原密码为固定 Mock 值。
2. **接入阶段（当前）**：已接入 Supabase Auth，注册 / 登录 / 找回密码 / 修改密码分别使用 `signUp`、`verifyOtp`、`signInWithPassword`、`resetPasswordForEmail`、`updateUser`，其余界面不变。后台需保持 OTP 长度为 6 位、有效期 600 秒（10 分钟）、重发间隔 60 秒。

**已知限制**：QQ 个人免费邮箱有每日发信量上限，且发往非 QQ 域容易进垃圾箱；自用与小范围够用，后续可换免费额度更大的 SMTP 服务，前端代码无需改动。用户名在 MVP 阶段存于用户元数据，不做唯一性校验。

## 6. 开发进度

> 每次功能改动后同步更新本节；页面样式沿用 Mock 阶段，进度以"是否已对接 Supabase 并落库"为准。最近更新：2026-12-18。

| 模块 | 范围 | 状态 |
| --- | --- | --- |
| 账号认证 | 注册（邮箱验证码）、登录、找回密码、修改密码、退出登录 | 已完成，已对接 Supabase Auth |
| 标签（查/增） | 登录后读取标签、新增标签（上限 5 个、重名校验） | 已完成，读写 tags 表 |
| 标签（改/删） | 标签改名；删除标签（软删除）并支持仅删标签 / 同时隐藏 / 同时删除三种处理 | 已完成，读写 tags、habits 表 |
| 习惯（增） | 新增习惯（名称、目标次数、标签） | 已完成，写入 habits 表 |
| 习惯（改/隐藏/删） | 编辑习惯、隐藏与恢复、删除习惯、卡片菜单更换标签 | 已完成，读写 habits 表（隐藏与删除均为软删除，上限由触发器兜底） |
| 交互性能 | 习惯与标签的增删改、隐藏/恢复、更换标签、删除标签改为乐观更新：先改界面再落库，失败自动回滚并提示 | 已完成 |
| 打卡 | 打卡、取消当天打卡、补打卡、连续与累计统计 | 已完成，读写 check_ins 表（今天打卡 / 昨天补签 / 仅可取消当天最近一次，规则由数据库触发器与 RLS 兜底） |
| 部署 | GitHub → Vercel 构建发布 | 未开始 |

**下一步建议**：MVP 功能已全部落库，接下来完成 Vercel 部署，并用两个账号交叉验证数据隔离与刷新后的数据一致性。
