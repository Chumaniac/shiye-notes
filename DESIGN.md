---
name: 拾页 Shiye Notes
colors:
  canvas: "#f7f7f3"
  surface: "#ffffff"
  ink: "#262d2a"
  accent: "#356c55"
spacing:
  control: 8px
  group: 16px
  section: 24px
---

# 拾页 Shiye Notes

阅读、写作和查找用不同区域承载。标题可直接修改，把说明、状态和按钮移出阅读路径。

## 色彩与层次

浅色依次为底色、内容面、正文和主操作。深色对应 `#111512`、`#171c19`、`#e3ebe4`、`#7fc4a3`。原生焦点、错误和警告保留独立语义。

## 布局与组件

- 标题约 26px，正文 17px、接近双倍行高。工具条和提纲使用 13–14px，提纲保留分组文字。
- 专注写作时隐藏列表及提纲，保留保存、下载和退出操作。Ctrl/⌘ + K 恢复搜索，Esc 退出专注，输入法选字期间不拦截。
- 小屏的列表和历史按需展开。恢复备份时，操作入口、取消、冲突和存储限制必须可见。

## 回归检查

使用未保存的草稿切换专注、退出、搜索，核对输入和光标。回归旧记录导入、重复备份、跨窗口修改防护和删除撤销。

## 设计参考

[Stringers · notion](https://github.com/komako-workshop/stringers/tree/main/design-md/notion) · [Stringers · craft](https://github.com/komako-workshop/stringers/tree/main/design-md/craft) · [DESIGN.md](https://github.com/google-labs-code/design.md)
