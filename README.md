# LinguaClip 意群语法版

基于 [LinguaClip 原版](https://github.com/Samuelxiaozhuofeng/LinguaClip) 的桌面语言学习版本。用自己想看的视频练听力，把难懂的句子拆成可对照的意群。

[Windows 下载](https://github.com/TrappedLamm/LinguaClip/releases) · [使用指南](docs/syntax-edition-guide.md) · [成品源码](https://github.com/TrappedLamm/LinguaClip/tree/ivory-green-final) · [原版说明](README.upstream.md)

**当前意群语法功能支持德语字幕。** 英语等语种仍可使用原版的导入、听写、查词等学习功能。

## 这个版本有什么

- **双语意群**。德文分块、语法着色、中文意群和整句翻译，可在看剧、读字幕、听写和模糊练习中使用。
- **本地逐词跟随**。播放时当前单词轻闪并标记所在意群，读字幕页同时滚动跟随。优先用本地逐词时间轴，缺失时按字长估算。播放高亮消耗 0 额外 AI Token。
- **可调字幕**。支持画外字幕栏和贴底悬浮，默认 1.10×。可调整位置、大小，支持锁定与重置。
- **米白与森林绿界面**。保留深色主题，以及本地 Whisper 转写、词典、复习、Anki 导出等原有流程。

## 快速开始

1. 打开 [发布页](https://github.com/TrappedLamm/LinguaClip/releases)，下载发布条目附件中的 Windows `.exe`。如果安装包只在构建页提供，到 [Actions](https://github.com/TrappedLamm/LinguaClip/actions) 找 `ivory-green-final` 上成功的 Windows build，从 Artifacts 下载并解压。
2. 在应用里导入视频，可同时选用现成的德语 `.srt`，也可用本地 Whisper 生成字幕。
3. 进入看剧或读字幕，打开意群语法选项。首次分析缺失句子时，确认弹窗会列出句数和预计 Token；实际消耗以分析结果为准。

现有用户安装前可先通过应用的备份功能备份学习数据。定制版沿用原应用标识，关闭官方自更新。

## 仓库导览

| 入口 | 用途 |
| --- | --- |
| `main` | 仓库首页与原版基线 |
| [`ivory-green-final`](https://github.com/TrappedLamm/LinguaClip/tree/ivory-green-final) | 意群语法版成品源码 |
| `german-syntax-windows`、`watch-layout-preview` | 早期开发与界面预览记录 |

上游作者及贡献者见[原项目](https://github.com/Samuelxiaozhuofeng/LinguaClip)。本仓库沿用 [AGPL-3.0](LICENSE)。
