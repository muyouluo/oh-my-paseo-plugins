# T3 Code

在原来的 Paseo 会话里找到任务、审阅改动、引用代码。T3 Code 会替换左侧栏里的项目和会话列表，保留原有的输入框、审批、终端、附件和工作区页签。插件界面为中文。

| 深色 | 浅色 |
| --- | --- |
| ![深色下的项目导航、会话和逐轮审阅](dark.png) | ![浅色下的项目导航、会话和逐轮审阅](light.png) |

## 安装和启用

在 Oh My Paseo 的主机设置中打开「插件 → 精选」，选择 T3 Code。也可以在要安装的主机上执行以下命令。

```sh
paseo plugin add github:muyouluo/oh-my-paseo-plugins:themes/t3code
```

核对来源，允许插件在客户端运行。主机和客户端需 Paseo 0.21.1 或更高版本。

1. 打开「设置 → 侧栏」，把视图改为 **T3 Code**。也可以在命令中心搜索「切换 T3 Code 侧栏」。再执行一次会恢复默认侧栏。
2. 在「设置 → 外观」里选择 **T3 Code Dark** 或 **T3 Code Light**。侧栏和配色可以分别选择，每台设备独立设置。

## 从会话到代码

- 搜索主机、项目、分支、工作区或会话。用「运行中」和「待处理」筛选任务。点项目名收起分组，点加号新建工作区。
- 助手完成一轮工具操作后，点对话底部的「审阅」。也可以在当前会话的命令中心搜索「逐轮审阅」。桌面沿用右侧面板，手机在原会话上方展开。切换会话时审阅内容跟随当前会话。
- 点轮次条或左右箭头回看。短线代表读取等操作，中线代表命令，高线代表有内容的编辑，红色表示失败。可以标记已阅，进度只在当前面板的当前会话中保留。
- 点一行代码，路径、可用的行号和代码会插入原会话的输入框。在手机上，面板随即收起。补充意见后自行发送。

<img src="mobile.png" width="310" alt="手机宽度下的逐轮审阅">

## 范围与数据

审阅从当前会话最近 120 条时间线记录中按用户消息分轮。最早一轮可能不完整。面板显示助手工具报告的成功编辑和写入。同一文件可能出现多次，增删数仅统计所列片段。每次编辑最多显示 300 行，每行最多 1000 个字符。工具未提供内容或通过命令行修改文件时，请在 Paseo 的「更改」中查看 Git 差异。

插件仅含客户端代码，通过 Paseo 读取已连接主机上的项目、工作区、会话状态及审阅所需的对话和工具记录。没有独立服务、文件扫描或第三方上传。安装时不自动切换侧栏或外观。

## 设计参考

社区独立制作。参考 T3 Code 的[侧栏分组](https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/Sidebar.tsx)、[时间线导航](https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/chat/TimelineMinimap.tsx)、[按轮次查看差异](https://github.com/pingdotgg/t3code/blob/main/apps/web/src/components/DiffPanel.tsx)和[基础色板](https://github.com/pingdotgg/t3code/blob/main/packages/shared/src/themePalettes.ts)。针对 Paseo 的多主机与工作区结构，把审阅和草稿放在同一段会话内。截图使用隔离的 Paseo 0.22.4 Web 客户端及示例数据。
