# 发布 LinguaClip-Kwon

## 只生成安装包，先自己试用

打开 Actions → Windows build → Run workflow，选择 main。发布版本号留空，保留其他配置。构建成功后，从 Artifacts 下载 LinguaClip-Windows-NSIS 并解压。

版本号留空时不会创建或覆盖 Release。

## 构建一个独立版本

在 Run workflow 的 Release version 中填写新的三段版本号，例如 0.13.3。工作流将该版本写入本次 Tauri 安装包，生成 Artifact 后，尝试建立新的 v0.13.3 Release，标题为 LinguaClip-Kwon 0.13.3。

正式发布步骤若发现标签已有 Release，会停止发布并保留已生成的 Artifact，避免覆盖历史安装包。请选择未使用的版本号。

## 手动发布已验收的构建

若安装包已经构建并试用，可在 Releases → Draft a new release 中选择新的标签，将 Target 指向该安装包对应的源码提交，填写版本说明，上传原始 exe 后发布。发布说明记录构建链接及二进制 SHA-256，便于核对来源。

标签、源码提交和安装包应对应同一次构建。版本命名与安装包内部版本有差异时，应在发布说明里明确记录。0.13.2 沿用此前已经验收的 0.13.0 构建，这是一次历史编号衔接。

## 更新首页

发布后更新 README 的下载链接、版本表及 CHANGELOG。历史 Release 保留，后续构建不再上传到 ci-build。
