# PeeKO

简体中文 · [繁體中文](README.zh-Hant.md) · [English](README.en.md)

PeeKO 是一款微博影视资源追踪工具，目前提供 macOS 客户端。你可以在一处浏览影视更新、收藏作品并追踪后续更新，以及查看不同来源发布的资源链接。

## 安装

从 [GitHub Releases](https://github.com/charonzen/PeeKO/releases) 下载 Apple Silicon 版 DMG，打开后将 **PeeKO** 拖入 **Applications**。

项目配置的最低系统版本为 macOS 12。当前安装包使用临时签名，尚未通过 Apple 公证。

## 第一次使用

1. 打开 PeeKO，在「发现」页登录微博。返回后，PeeKO 会验证连接。
2. 点击「导入示例订阅」，或添加自己关注的微博账号。导入示例后会自动同步，完成后直接显示海报。
3. 首批内容出来后，可以开启系统通知，也可以暂时跳过。之后可在「设置 → 内容更新」调整通知范围、收录时间范围和自动刷新周期。

## 主要功能

- **发现与收藏**：用海报网格浏览最近更新，按订阅账号或未读状态筛选。收藏作品后，后续收录的更新也会出现在该作品下。
- **作品详情**：同一作品的多条来源可以合并。详情按发帖时间列出来源、集数及资源链接，并提供原微博入口。匹配到的评分、地区、类型和题材也会显示在详情中。
- **订阅管理**：用微博主页链接或 UID 添加账号，也支持导入示例订阅、通过 JSON 文件导入和导出自己的订阅列表。
- **后台更新与提醒**：支持手动和定时刷新。关闭主窗口后，PeeKO 隐藏 Dock 图标并继续检查更新，菜单栏显示未读数量，点击可重新打开窗口。系统通知可选通知所有作品、仅通知收藏或关闭。
- **搜索与 AI**：可以直接搜索片名。绑定 DeepSeek API Key 后，可用「悬疑韩剧」等自然语言搜索已收录的作品，打开详情时也会尝试匹配豆瓣评分并整理简介。详情还支持匹配 IMDb 评分。订阅和普通搜索无需绑定 DeepSeek。
- **显示设置**：支持简体中文、繁體中文、English 和跟随系统语言。主题可选浅色、深色或跟随系统，发现和收藏共用卡片尺寸和标签显示设置。

## 本地开发

项目使用 Tauri 2、Rust 和 Vite。开发需要 Node.js 22 或更新版本、Rust 稳定版和 Xcode Command Line Tools。

```bash
npm ci
npm run desktop:dev
```

| 命令 | 用途 |
| --- | --- |
| `npm test` | 运行前端测试 |
| `cargo test --manifest-path src-tauri/Cargo.toml` | 运行 Rust 测试 |
| `npm run perf` | 运行渲染性能检查 |
| `npm run desktop:build -- --bundles app` | 构建 macOS 应用包 |
| `npm run desktop:build -- --bundles dmg` | 构建拖拽安装 DMG |

构建产物位于 `src-tauri/target/release/bundle/`。更多代码结构说明见 [前端结构文档](docs/frontend-structure.md)。

### 发布应用内更新

使用项目原有的 Tauri 更新签名私钥。私钥应保存在仓库之外，已经安装的客户端使用配置里的公钥验证后续更新。

```bash
TAURI_SIGNING_PRIVATE_KEY="$HOME/.tauri/peeko.key" npm run desktop:release
```

如私钥设置了密码，通过 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 传入。发布时，将 `PeeKO.app.tar.gz`、对应的 `.sig`、生成的 `latest.json` 和 DMG 一并上传到同一版本的 GitHub Release。旧版客户端先通过 DMG 安装一次支持应用内更新的版本。macOS 的应用签名与公证独立于更新包签名。
