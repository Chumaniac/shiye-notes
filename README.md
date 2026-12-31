<img src="src/shiye.svg" width="56" height="56" alt="" />

# 拾页 Shiye Notes

[![Build](https://github.com/Chumaniac/shiye-notes/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/Chumaniac/shiye-notes/actions/workflows/check.yml) [![License](https://img.shields.io/badge/license-MIT-555)](LICENSE)

写读书笔记，按「材料」「观察」「下一步」自动整理提纲。搜索原句，对比旧稿，导出文字或备份全部记录。

**[在线写笔记](https://chumaniac.github.io/shiye-notes/)** · [下载桌面版](#下载) · [换设备前怎么备份](#备份与恢复) · [全部项目](https://chumaniac.github.io/Chumaniac/)

## 试写一篇

把下面三行粘到正文里，看看「笔记提纲」如何按行首标签归类。在「下一步」勾选一项，正文对应的行会加上 `[x]`。点「只看待办」可收起已完成的事项，导出的 Markdown 会保留勾选状态。填好标题，点「保存记录」。

```text
材料：小说第三章，主人公第二次经过车站。
观察：第一次他记得站名，这次只记得雨声。
下一步：回到第一章，对照两次离开的描写。
```

想把任务单发给别人，可以点「仅导出未完成待办」。下载的 `shiye-pending.md` 包含笔记标题和所有页的未完成事项，不带已完成项、材料和观察。要保留完整内容和勾选状态，请用「导出提纲与待办」。

## 下载

[桌面版 2026.12.30.1](https://github.com/Chumaniac/shiye-notes/releases/tag/desktop-2026.12.30.1) · [SHA256SUMS](https://github.com/Chumaniac/shiye-notes/releases/download/desktop-2026.12.30.1/SHA256SUMS)

[Windows x64](https://github.com/Chumaniac/shiye-notes/releases/download/desktop-2026.12.30.1/ShiyeNotes-offline-windows-x64.zip) · [Mac（Apple 芯片）](https://github.com/Chumaniac/shiye-notes/releases/download/desktop-2026.12.30.1/ShiyeNotes-macos-arm64.zip) · [Linux x64](https://github.com/Chumaniac/shiye-notes/releases/download/desktop-2026.12.30.1/ShiyeNotes-offline-linux-x64.tar.gz)

在提纲中勾选已完成的任务，再点「仅导出未完成待办」，即可把所有页里还没完成的任务保存为 `shiye-pending.md`。

解压后，Windows 双击 `ShiyeNotes.exe`，Linux 运行 `./ShiyeNotes`。使用时保留终端窗口，按 Ctrl+C 退出。Mac 版需 macOS 13 或更高版本，应用已在本地签名，未经 Apple 公证。

网页版与桌面版分开保存。换设备或清除浏览器数据前，请先[备份记录和草稿](#备份与恢复)。

[![拾页的记录编辑、记录列表与摘要界面](docs/preview/online.png)](https://chumaniac.github.io/shiye-notes/)

## 可以做什么

- 在网页版点「专注写作」，收起笔记列表和提纲。按 Esc 返回，或按 Ctrl/⌘ + K 搜索笔记。切换视图时会保留当前草稿。
- 新建带标题、栏目和正文的记录，保存后在列表里按标题、栏目或正文查找。按 **Ctrl/⌘ + K** 搜索，回车打开首条，或按 ↓ 进入列表，用 ↑ / ↓ 选择后按回车打开。正文里的匹配文字会自动选中。Esc 返回搜索框，再按一次清空搜索。
- 确认删除后，焦点会移到「撤销删除」。按回车即可恢复，刷新或再次删除前也可以随时点它。会恢复已保存的版本，保留当前新稿。
- 正文里以「材料：」「观察：」「下一步：」开头的内容会自动归入摘要。
- 想保留原稿再试一种写法，点「另存为副本」。当前编辑会存成一条新记录，原记录和它的历史版本保持不变。
- 修改正文后再保存，被替换的正文会保留下来（最近 10 次），可以对比，也可以载入为草稿。

## 备份与恢复

**「备份全部记录」只包含已保存的内容。** 如果还有未保存的修改，下载前会请你确认。选「备份全部记录和当前草稿」会把草稿作为独立副本写进同一个文件，本机已保存的版本不变。

| 你想做什么 | 在原设备上选择 | 得到的文件 |
| --- | --- | --- |
| 继续写一篇草稿 | 下载这篇记录 | `shiye-note.json`，重新打开后可继续编辑 |
| 保留全部记录和未保存的编辑 | 备份全部记录和当前草稿 | `shiye-backup.json`，恢复时草稿单独占一条 |
| 把文字发给别人 | 下载文字版 | `shiye-note.md`，包含标题、栏目和正文 |
| 换设备或换用桌面版 | 备份全部记录 | `shiye-backup.json`，包含已保存记录和历史版本 |

在新设备上点「打开记录文件」，选择 JSON 文件。单篇记录会作为草稿打开。整份备份会先展示待恢复的记录和合并后预计占用的字符数，确认后再写入。相同记录会跳过，内容冲突时两份都保留。

## 数据保存在哪里

记录和外观设置保存在当前浏览器里，不上传。最多保存 50 条记录，合计最多 500 万个字符，单条正文最多 20,000 字。单条导入文件上限为 2 MiB。

如果已存满 50 条，或加上草稿会超出容量，请分别下载已保存的记录与单篇草稿。

在多个窗口编辑时，如果其他窗口已更改记录，当前窗口会阻止覆盖。请先导出草稿，刷新后再核对。

需要排命盘或查看问事记录？请打开独立的 [Ordarc 工作台](https://chumanic.com/)，两处备份不能混用。

## 给开发者

<details>
<summary>本机运行、React 组件与系统要求</summary>

## 在本机运行

需要 Node.js 20.19 至 20.x，或 22.12 及以上。

```sh
git clone https://github.com/Chumaniac/shiye-notes.git
cd shiye-notes
npm ci
npm run dev
```

打开 `http://127.0.0.1:18872`。不需要账号或环境变量。

## 在 React 项目里使用组件

组件包没有发布到 npm，从本仓库打包后安装：

```sh
# 在本仓库目录
npm pack
# 在你的项目目录
npm install /path/to/chumaniac-shiye-notes-0.1.0.tgz
```

```tsx
import { ProductHeader, ProductNavigation } from '@chumaniac/shiye-notes';
import '@chumaniac/shiye-notes/styles.css'; // 可选

<ProductHeader>
  <a href="/">我的产品</a>
  <ProductNavigation navigationLabel="主要导航" toggleLabel="菜单">
    <a href="/services">服务</a>
    <a href="/help">帮助</a>
  </ProductNavigation>
</ProductHeader>
```

组件包提供的是 TSX 源码，你的项目需要 React 18 和能处理 TSX 的打包工具（例如 Vite）。每个组件的参数和键盘行为见[组件说明](docs/components.md)，完整的示例见 [examples/consumer.tsx](examples/consumer.tsx)。

## 系统要求

| 用法 | 要求 |
|---|---|
| 浏览器试用 | 当前版本的 Chrome、Edge、Safari 或 Firefox |
| 本机运行 | Node.js 20.19 至 20.x，或 22.12 及以上，npm |
| 使用组件 | React 18.3，能处理 TSX 的打包工具 |
| Mac 窗口程序（可选） | 从源码构建，见 [desktop/README.md](desktop/README.md) |

</details>

## 文档

- [组件说明](docs/components.md)
- [Mac 窗口程序](desktop/README.md)

## 参与

提交改动前请看[贡献说明](CONTRIBUTING.md)。

代码以 [MIT](LICENSE) 许可发布。MIT 许可只覆盖本仓库的代码，不包括 Ordarc 正式产品、它的计算引擎、上游资料和商标。依赖项各自的许可声明继续有效。
