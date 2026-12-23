# Oh My Paseo 精选插件

| 插件 | 安装源 |
| --- | --- |
| [Antigravity](themes/antigravity) | `github:muyouluo/oh-my-paseo-plugins:themes/antigravity` |
| [T3 Code](themes/t3code) | `github:muyouluo/oh-my-paseo-plugins:themes/t3code` |
| [LevelTeam 团队经验](tools/levelteam)（需成员工具与邀请） | `github:muyouluo/oh-my-paseo-plugins:tools/levelteam` |
| [远程中继](private-relay)（需网关与邀请） | `github:muyouluo/oh-my-paseo-plugins:private-relay/plugin` |

## 维护

每个插件一个目录，保留稳定的插件 ID、主题 ID 和安装路径。在本地主机从目录安装，检查插件的主要功能、停用、重新加载和卸载。主题插件还需检查主题切换。提交前运行 `node verify.mjs`。验证通过后再将目录、预览图和 `catalog.json` 一起提交到 main 分支。

精选列表读取 main 上的目录。更新现有插件时，保留路径，修改代码和说明。已安装的用户在「已安装」中确认更新。此仓库共用一个 Git 版本，修改其他目录也可能触发更新提示。移出精选列表不会远程卸载已安装的插件。
