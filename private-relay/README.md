# Paseo 私人中继

已有邀请的成员请看[安装与退出](START.md)。管理员在已有的 Paseo v2 中继前部署邀请网关，按主机签发邀请、统计流量、限制带宽和撤销授权。成员的手机仍然只配对自己的主机。

![原版 Paseo 的远程中继设置](plugin/preview.png)

| 路径 | 用途 |
| --- | --- |
| [plugin](plugin) | 官方 Paseo 插件，包含设置界面和主机上的本地桥接服务 |
| [windows](windows) | 官方 Windows 桌面版的本地目录安装器 |
| [gateway](gateway) | Python 网关、成员数据库和本机管理命令 |
| [deploy](deploy) | Ubuntu 安装脚本、Nginx 片段和 systemd 单元 |
| [admin](admin) | 管理员在 Windows 上通过阿里云 CLI 和云助手管理 ECS |
| [tests](tests) | 邀请、撤销、流量、配置恢复和并发写入测试 |

## 部署前提

`deploy/install.sh` 只适用于已有单主机转发规则的 Ubuntu 服务器。它不安装底层中继，不申请证书，也不创建域名。已有网关不应重复执行初装脚本。先在隔离环境核对以下条件。

- 系统有 Bash、Python 3.11 或更高版本、systemd、Nginx、curl、ss 和 runuser。Paseo v2 中继在回环地址 4318 提供服务，`/ready` 正常，回环端口 4319 空闲。
- 域名已解析，TLS 在 Nginx 的 443 端口终止。HTTP 配置已定义 `$connection_upgrade`。站点文件 `/etc/nginx/sites-available/agent-tunnel` 是普通文件，已有单一所有者的 `serverId=srv_…&role` 规则、一个 `location = /ws {` 和一个对应的 `return 403;`。脚本会修改这些位置。其他拓扑需要单独审查站点规则。
- [配置样例](config.example.json)列出环境变量，程序不会读取样例文件。实际变量由运行环境提供。服务器设置 `OMP_RELAY_HOST`（不含端口）和 `OMP_RELAY_SITE_SHA256`（独立审核过的原始站点文件的 SHA-256）。不要直接采信待安装机器上临时计算的摘要。

把 `deploy/`、`gateway/` 和 `tests/` 保持相对位置放在受信任的管理员目录。在维护窗口中，由已设置上述变量的 root 环境从本目录执行 `bash deploy/install.sh`。脚本会执行网关测试、备份站点、注册服务、修改并重载 Nginx，检查所有者路由和未授权请求。记录输出中的备份目录。

回退时恢复备份里的 `agent-tunnel`，通过 `nginx -t` 后重载 Nginx，再停用 `omp-relay.service`。保留 `/var/lib/omp-relay/members.db`，不要覆盖所有者规则或把数据库提交到 Git。

## 管理邀请

管理员电脑设置 `OMP_RELAY_HOST` 和 `OMP_RELAY_REGION`，配置自己的阿里云 CLI。域名必须只解析到一个 IPv4 地址，且与目标地域中唯一一台运行中的 ECS 公网地址匹配。双击 `admin/Admin.cmd`，或在 PowerShell 使用以下命令。可用 `-Aliyun` 指定 CLI 路径。

```powershell
.\admin\manage.ps1 list
.\admin\manage.ps1 issue -Label guest01 -Hours 24 -KiB 1024
.\admin\manage.ps1 limit -Id 3 -KiB 256
.\admin\manage.ps1 revoke -Id 3
```

请按列表实际编号操作。邀请码只显示一次，明文在本地生成，云助手只接收摘要。请私下发送域名、端口和邀请码。失效时间限制首次激活，已绑定表示授权有效，不能据此判断是否在线。限速计算该主机所有连接的双向合计。流量按网关收到的 WebSocket 字节累计，与云平台计费口径不同。网关每秒核对撤销状态并写入流量，异常退出时可能丢失最后一秒的计数。

## 数据与恢复

主机插件只在回环地址监听。它向网关单独提供主机凭据，通过 TLS 转发 Paseo 的加密帧。手机使用公网地址。网关在 4319 校验连接，再转给 4318。数据库保存授权、摘要、主机标识、期限、速率和流量。撤销后删除主机标识和凭据摘要。

插件通过 `PASEO_HOME` 读取主机身份及配置。保存时变更 `config.json` 的 `daemon.relay`，把原设置和主机凭据保存在同目录的 `private-relay.json`。如果启动参数或环境变量覆盖了中继设置，请先排查这些覆盖项。正常退出见[成员指南](START.md)。插件不可用时，先在本机等待任务结束并停机备份，再将 `previous` 恢复到 `daemon.relay`。若原值为空且希望关闭中继，设置为 `{"enabled": false}`。核对连接后再处理凭据和旧授权。

## 本地验证

从本目录运行。Node.js 24 和 npm 11 仅用于开发，安装插件无需安装开发依赖。

```sh
npm ci --ignore-scripts
npm run typecheck
npm run lint
npm test
python -B -m unittest discover -s tests -t . -p test_gateway.py -v
bash -n deploy/install.sh
```

用空白的 Paseo 测试主机检查安装、停用和卸载。在宽屏与窄屏的「设置 → 插件 → 远程中继」中，空地址应提示填写域名和端口，输入 `relay.example.com:443` 和不完整的邀请码应提示检查邀请码。以上操作无需真实邀请。

源码迁自 [Oh My Paseo 的 shared-relay](https://github.com/muyouluo/oh-my-paseo/tree/36d50e420e403ce813fe1aeadf93a1c64eb5540d/oh-my-paseo/shared-relay)。此处已调整目录、脚本、插件卸载处理和测试配置，保留[原许可](LICENSE)。
