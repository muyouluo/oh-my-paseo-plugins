# Antigravity

为 Paseo 提供 **Antigravity Light** 和 **Antigravity Dark** 两套配色。浅色版使用白底和深蓝色强调色，深色版使用炭灰底和浅蓝色强调色。插件只注册客户端主题，无需服务端入口，不读取会话或文件。

| Antigravity Light | Antigravity Dark |
| --- | --- |
| ![浅色主题在 Paseo 外观设置中的效果](light.png) | ![深色主题在 Paseo 外观设置中的效果](dark.png) |

## 在原版 Paseo 中使用

在目标主机执行安装命令，也可以在插件设置中手动添加下方的 GitHub 来源。

```sh
paseo plugin add github:muyouluo/oh-my-paseo-plugins:themes/antigravity
```

在客户端核对来源并允许运行。打开「设置 → 外观」，选择 **Antigravity Light** 或 **Antigravity Dark**。已经从这个 GitHub 路径安装的用户可以执行 `paseo plugin update antigravity`。两套主题沿用原有 ID。

## 兼容性

在官方 Paseo 0.22.4 的 Web 界面验证过两套配色。原版的 [主题接口](https://paseo.sh/docs/reference/plugins#contribute-a-theme)允许插件设置颜色，没有绘制输入框霜花和落雪动画的接口。

仍在使用支持这些特效的旧版 Oh My Paseo 时，可取用[含特效参数的历史版本](https://github.com/muyouluo/oh-my-paseo-plugins/tree/b230cb1afd514922f8b2198ccbbbb2ee0bb62c60/themes/antigravity)。在原版 Paseo 上安装该版本也只能显示配色。

Antigravity 为视觉参考，本插件由社区独立制作。
