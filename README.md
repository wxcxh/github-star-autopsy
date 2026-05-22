# GitHub Star Autopsy

看懂一个开源项目为什么突然涨星。

GitHub Star Autopsy 是一个轻量的开源增长复盘工具。输入任意公开 GitHub 仓库，它会采样最近的 Stargazers，检测最明显的涨星爆发，并把爆发时间和版本发布、README 变更、Hacker News 提及等公开事件对齐，生成一份可读的复盘报告。

项目定位：

> 反向工程开源项目的爆火路径，帮开发者理解哪些包装、发布和传播动作真的带来了 Stars。

## 功能

- 输入 `owner/repo` 或 GitHub URL 即可分析
- 检测最近采样数据中的 Star 爆发点
- 展示总 Stars、24 小时采样增长、爆发倍数和触发置信度
- 匹配版本发布、README commits、Hacker News 提及
- 生成中文复盘结论和可复用打法
- 同时支持 Web UI、CLI 和 JSON 输出

## 本地运行

```bash
npm run dev
```

打开：

```text
http://localhost:4242
```

如果遇到 GitHub API 限流，建议带 token 启动：

```bash
GITHUB_TOKEN=你的_token npm run dev
```

## CLI

```bash
node ./bin/star-autopsy.js vercel/next.js
node ./bin/star-autopsy.js astral-sh/uv --max-star-pages 20
node ./bin/star-autopsy.js octocat/Hello-World --json
```

参数：

- `--json`：输出结构化 JSON
- `--max-star-pages <n>`：增加 Stargazers 采样页数
- `--no-hn`：跳过 Hacker News 检索

## 数据口径

公开 GitHub Stargazers 支持分页，但大型仓库的完整历史数据量很大。当前版本默认采样最近若干页 Stargazers，因此更适合分析“最近一段时间为什么涨星”，不是完整历史归因。

GitHub Traffic Referrers 只有仓库所有者可见，所以当前版本不会声称知道真实流量来源，只会基于公开事件做推断。

## 适合谁

- 想研究 GitHub Trending 项目为什么火的开发者
- 想优化自己开源项目 README、发布节奏和传播方式的维护者
- 想每天追踪开源增长案例的技术博主、投资人和产品工程师

## Roadmap

- README diff 智能分类
- GitHub Trending 快照采集
- Reddit、Product Hunt、newsletter 线索采集
- HTML 报告导出和分享链接
- 登录后分析自己仓库的 Traffic Referrers

## GitHub 仓库描述

```text
看懂一个 GitHub 开源项目为什么突然涨星：Star 曲线、版本发布、README 变更和社区提及的中文复盘工具。
```
