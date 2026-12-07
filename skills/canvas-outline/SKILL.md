---
name: canvas-outline
description: 将画布资料整理成可编辑的层级大纲和有来源的思维导图。
---
# 大纲与导图

定位并阅读用户指定的资料。读取长文时按续读位置获取下一段，直到覆盖用户要求的范围。根节点使用主题名，一级分支各回答一个不同的问题，细节写成缩进的子节点。保留决定、例外和具体数字。

用 canvas_write 写入 kind 为 map 的文件，传入资料的 source 和 sourceExpect，并用 description 说明大纲覆盖的范围。更新已有导图前读取最新版本。
