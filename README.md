# 扫码工坊

纯前端的二维码 / 条码**扫描**器。基于 **ZXing-C++ WebAssembly** 的 reader 子包，
摄像头画面经浏览器本地解码，**不出设备**，也没有任何后端。

生成端在隔壁 `~/qrGenerator`（用的是同一个库的 writer 子包）。

视觉使用 **[Esc UI](https://github.com/Escape2snap/e5c4p3Template)**：整套界面的颜色由单一
`--esc-hue` 驱动（默认 325），浅色 / 深色 / 跟随系统三态，自托管 Roboto + JetBrains Mono。
Esc UI 的构建产物收在 `vendor/esc/`，页面只保留扫码器专属样式。页面尺寸遵循上游
[`docs/sizing.md`](https://github.com/Escape2snap/e5c4p3Template/blob/main/docs/sizing.md)：
参数列 21rem、结果区随视口、状态栏单行、版权 / ICP 放页脚。

## 快速开始

```bash
cd ~/qrScanner
python3 -m http.server 8770
# 打开 http://127.0.0.1:8770/
```

**必须通过 HTTPS 或 localhost 访问。** `getUserMedia` 只在安全上下文里存在 ——
用 `http://` 加域名或 IP 访问时 `navigator.mediaDevices` 直接是 `undefined`，
代码连报错的机会都没有。这是整个项目最硬的约束。

直接双击 `index.html` 也不行：`file://` 下既没有安全上下文，也会被 CORS 挡住 wasm。

## 文件结构

```
qrScanner/
├── index.html
├── assets/
│   ├── favicon.svg                      站点图标（QR 方阵）
│   ├── style.css                        扫码器专属样式（取景器 / 结果区，基于 Esc UI token）
│   ├── app.js                           装配层：取元素、绑事件、驱动扫描循环
│   └── js/
│       ├── formats.js                   码制过滤预设（纯数据）
│       ├── engine.js                    ZXing 读取封装
│       ├── camera.js                    摄像头取流、抓帧、手电筒
│       └── view.js                      界面渲染
├── vendor/
│   ├── esc/                             Esc UI 1.0（CSS / 行为 / 图标 / 字体，MIT）
│   └── zxing-wasm/
│       ├── reader.js        (36 KB)     IIFE 构建，暴露 window.ZXingWASM
│       └── zxing_reader.wasm (944 KB)  ZXing-C++ 编译产物
├── deploy.sh                            打包 + 上传
└── test/camera-test.html                端到端测试（假摄像头喂真二维码）
```

Esc UI 的代码是 MIT，字体 Roboto / JetBrains Mono 为 SIL OFL 1.1；许可文本随
`vendor/esc/LICENSE` 与 `vendor/esc/fonts/` 一起分发。

## 扫描循环是怎么跑的

```
摄像头 ──► <video> ──► canvas 降采样到 640 宽 ──► getImageData
                                                      │
                              节流 150ms + 不重叠 ◄────┘
                                                      │
                                          zxing-wasm readBarcodes
                                                      │
                                        去重 2.5s ──► 结果 / 历史 / 提示音
```

几个刻意的选择：

- **降采样到 640 宽**：解码耗时和像素数基本成正比，把 1920 压到 640 快一个量级，
  而码本身不需要那么高的分辨率
- **传 `ImageData` 而不是 `<video>`**：传视频元素的话 readBarcodes 内部会先截帧
  再转 ImageData，等于白跑一遍
- **节流 150ms 且不重叠**：`requestVideoFrameCallback` 在 60fps 下每秒回调 60 次，
  每次都解码是浪费；同时用一个标志位防止上一帧还没解完就发下一帧
- **去重 2.5s**：同一个码在视野里会连续命中几十帧，不去重会刷屏

## 多码识别

`maxNumberOfSymbols` 控制一帧里最多找几个码 —— 默认值其实是 **255**，
多码是原生支持的，不需要额外开关。

实测（1140×580 的图里放 8 个码：4 个 QR + 4 个 Data Matrix，热身后连测 3 次取最快）：

| maxNumberOfSymbols | 找到 | 最快耗时 |
|---|---|---|
| 0（无限制） | 8 | 39 ms |
| 1 | 1 | 7 ms |
| **8** | **8** | **6 ms** |
| 16 | 8 | 27 ms |

**给准确的数字最快。** `0` 表示不设上限，引擎会一直找下去直到再也找不到，
反而比给个准确值慢约 6 倍 —— 实时扫描里不要用 0。

本项目的设置：单码模式 `1`、多码模式 `8`。单码一帧的处理预算实测约 **5 ms**
（640×480 空帧），相对 150 ms 的节流间隔完全宽裕。

> 注意：第一次调用还包含 wasm 编译成本。测试时如果不热身，量到的会是初始化耗时
> 而不是解码耗时 —— 我第一次就量成了 43 秒，实际解码是毫秒级。

## 功能

- 摄像头启停、设备切换（前置自动镜像）
- 窄屏（64rem 及以下）开始扫描后自动把取景器滚进视野
- 手电筒（仅部分 Android Chrome 有 `torch` 能力，不支持时开关自动禁用）
- 码制过滤：全部 / 仅二维码 / 矩阵码 / 一维码 / 零售 / 工业
- 连续扫描（扫到就停 vs 一直扫）
- 一次识别多个（`maxNumberOfSymbols`）
- 命中提示音（Web Audio 合成，不依赖音频文件）
- **二维码去噪（`tryDenoise`）默认开启** —— 对付颗粒噪声导致的模块残缺
- 结果复制、识别为链接时可一键打开
- 扫描历史（最多 50 条，点击可回看）
- 切到后台自动停流

## 实测踩到的坑

### 1. 无摄像头时给出的提示不能只说"失败"

`getUserMedia` 的失败原因差别很大，提示必须分开：

| 错误名 | 真实原因 | 提示 |
|---|---|---|
| `NotAllowedError` | 用户拒绝授权 | 去地址栏权限设置里允许 |
| `NotFoundError` | 没有摄像头 | 换设备 / 检查是否被占用 |
| 没有 `mediaDevices` | **不是安全上下文** | 必须 HTTPS 或 localhost |

最后一条最容易误判成"浏览器不支持"，其实是页面没上 HTTPS。
所以启动前先单独判一次 `window.isSecureContext`。

### 2. iOS Safari 的额外约束

- 必须在**用户手势**里调用，不能页面加载就自动开
- `<video>` 必须带 `playsinline`，否则会全屏接管
- 切到后台会中断流，回来要重启 —— 所以监听 `visibilitychange` 主动停流

### 3. 手电筒不是通用能力

`track.getCapabilities().torch` 在桌面和 iOS 上基本是 `false`，只有部分 Android
Chrome 有。不支持时必须把开关置灰，否则用户点了没反应会以为是坏的。

### 4. 假摄像头能验证到什么程度

Chrome 的 `--use-file-for-fake-video-capture` 可以喂一段 Y4M 作为摄像头，
配合 `--use-fake-ui-for-media-stream` 自动授权，就能在无头环境里跑完整链路。

两个注意点：

- **不能用 `--virtual-time-budget`**：虚拟时间不会等待真实的媒体 I/O，
  `enumerateDevices()` 会永远挂住，页面停在"启动中"。要用真实时间 + 结果回传。
- **二维码要用整数倍缩放**：1 像素 1 模块地生成，再按 8 倍放大，模块边界才对得齐。
  非整数倍会把模块宽度弄得忽宽忽窄，解码率明显下降。

## 界面与主题

页面骨架按 Esc UI 的工具页约定：**左参数（21rem）/ 右取景 pane / 结果与历史 / 底部单行
状态栏 + 页脚**，窄屏 64rem 断点自动竖排。尺寸不逐页覆盖——`.esc-split` 用默认的
`--esc-controls-w`，取景 pane 用 `.esc-pane--fill` 的 `--esc-workspace-h`；版权、备案和
“无后端”这类说明只出现在 `.esc-footer`，状态栏只放状态事实。

顶栏的调色盘只改一个变量 `--esc-hue`，亮暗三态（浅色 / 深色 / 跟随系统）在同一个弹层里；
偏好写进 `esc:hue` / `esc:theme`，同一 origin 下的其他 Esc UI 工具会共享。第一次加载时会把
旧版的 `qr-theme` 迁移过来。

调试或分享某个配色可以直接带 URL 参数（不会写回本地存储）：

```text
?theme=dark&hue=180&density=compact&motion=none
```

`vendor/esc/` 是上游 `dist/` 的原样拷贝（当前快照 `b022457`，2026-12-06；用 `esc.css`
而不是 `esc.min.css`：后者的压缩器会把 `:where()` 前的后代空格吃掉），没有构建步骤。
升级 Esc UI 时替换这个目录即可，项目自己的样式全部收在 `assets/style.css`，不需要改
`.esc-*` 组件。

## 部署

个人部署参数不放在仓库里，读同目录的 `deploy.conf`。首次使用：

```bash
cp deploy.conf.example deploy.conf   # 然后按需修改
```

```bash
./deploy.sh push     # 打包 + 上传 + 远端授权
./deploy.sh stage    # 只生成本地 .stage/，用于上传前自检
```

### 哪些东西不入库

| 路径 | 为什么 |
|---|---|
| `deploy.conf` | 服务器地址、站点目录、属主 |
| `deploy/footer.html` | ICP 备案号 |
| `.stage/` | 打包暂存目录 |

`index.html` 里只有一个不含备案信息的空锚点 `<!--ICP-->`，
打包时被 `deploy/footer.html` 的内容替换。**克隆下来就能跑，不需要任何私有信息。**

## 已知限制

ZXing 对**破损、污损、金属雕刻（DPM）、曲面、运动模糊**的码识别率有限。

实测（260×260 的 Data Matrix，逐项退化后解码）：

| 样本 | 结果 |
|---|---|
| 干净 | ✅ |
| 高斯模糊 1.6px | ✅ |
| 随机噪声 ±70 ~ ±140 | ✅ |
| **遮住一个角（破坏定位图案）** | **❌** |

**关于 `tryDenoise`（默认开启，注意它是 experimental）：**

早期一次测试里，它把一张加噪的 Data Matrix 从「读不出」救回了「可读」；
但换一条实现路径（浏览器画面 vs 直接喂单图）复现时，这个收益没有再出现。

所以它的定位是：**边界情况下可能有用，不是稳定收益**。本项目开着它是因为
代价只有约 1ms 且没有观察到副作用 —— 但**不要指望它解决严重的图像退化**。

最后一行才是开源方案的真正边界：**定位图案没了，ZXing 救不回来**。
这类场景需要商业 SDK —— barKoder 的 MatrixSight 宣称缺失定位/时序/对齐图案
仍可读，Dynamsoft 有 DPM 多模式。两者都是按设备数计价的商业授权。

本项目的解码层收在 `assets/js/engine.js` 里，接口单一（`decode(imageData, options)`），
以后要换实现只动这一个文件。
