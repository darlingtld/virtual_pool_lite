# LeaffishPool (Virtual Pool Lite)

原生 macOS (Apple Silicon)、Windows 10/11 (x64) 与浏览器多端 3D 仿真台球游戏。物理内核以 240Hz 6-DOF 刚体与旋转碰撞建模，画面采用 Three.js WebGL2 五大纯程序化 3D 球室与八款工艺球杆渲染，分别通过 Swift 6 `AppKit + WKWebView`（macOS）与 Tauri v2 `Edge WebView2`（Windows）原生壳层捕获原始鼠标增量，提供贴近 Virtual Pool 4 的第一人称推拉出杆与亚毫米级瞄准体验。

## 游戏实机截图

### 开局模式大厅（3 赛制 × 5 球室 × 5 玩法）
![Mode Lobby](docs/screenshots/01-mode-lobby.png)

### 3D 球杆房与球室展柜（360° 赏析与音色试听）
![Cue Rack Showcase](docs/screenshots/02-cue-rack-showcase.png)

### 高空夜景露台 Loft — 中式八球第一人称开球与完整轨迹预测
![Chinese 8-Ball Skyline Penthouse](docs/screenshots/03-chinese8-skyline-aiming.png)

### 克鲁斯堡转播赛场 — 12 尺标准斯诺克与实时犯规预警
![Snooker Crucible Broadcast Arena](docs/screenshots/04-snooker-crucible-arena.png)

### 现代日式原木静室 — 9 关专题训练与 3D 停球走位区
![Modern Timber Studio Positional Drill](docs/screenshots/05-timber-studio-drill.png)

## 下载与安装 (macOS / Windows)

直接前往 [GitHub Releases (`v1.3.0`)](https://github.com/darlingtld/virtual_pool_lite/releases/tag/v1.3.0) 下载安装包：

### macOS (Apple Silicon)
- **DMG 安装镜像（推荐）**：`LeaffishPool-v1.3.0-macos-arm64.dmg`
  双击打开后，将 `LeaffishPool.app` 拖入右侧 `Applications` 文件夹即可。
- **ZIP 便携压缩包**：`LeaffishPool-v1.3.0-macos-arm64.zip`
  解压后即可直接运行 `LeaffishPool.app`。

> **macOS 首次打开提示**：当前安装包采用本地 ad-hoc 签名，未经过 Apple 公证。如 macOS 提示"无法验证开发者"或"已损坏"，在终端运行一次以下命令移除下载隔离属性即可正常启动：
>
> ```bash
> xattr -dr com.apple.quarantine /Applications/LeaffishPool.app
> ```

系统要求：macOS 15+ (arm64 / Apple Silicon)。

### Windows 10 / 11 (x64)
- **NSIS 安装包（推荐）**：`LeaffishPool-v1.3.0-windows-x64-setup.exe`
  自动创建开始菜单与桌面快捷方式，若系统缺少 WebView2 Runtime 会自动引导安装。
- **单文件便携版**：`LeaffishPool-v1.3.0-windows-x64-portable.exe`
  静态链接 MSVC CRT 与 `WebView2LoaderStatic`，免安装、无额外 DLL，双击即玩。

> **Windows 首次打开提示**：CI 构建的可执行文件未附带商业代码签名证书。如 Windows Defender SmartScreen 弹出"Windows 已保护你的电脑"，点击 **更多信息 → 仍要运行** 即可启动；游戏内按 `F11` 或 `Alt+Enter` 切换全屏。

系统要求：Windows 10 (1803+) / Windows 11 (x64)，内置 Microsoft Edge WebView2 Runtime。

## 核心特性

### 1. 240Hz 6-DOF 台球物理引擎与零漂移轨迹预测
- **真实杆球与库边交互**：支持皮头偏心加塞 (`tipX`, `tipY`)、加塞偏移 (squirt)、连续弹性跳球 (`2°..78°`)、高速吃库压鼻变短 (Bank Shortening)、过鼻与大力拉跟微跳、镜像对称多球簇开球求解，以及斯诺克 1.38R L 型库边与顺逆毛横向漂移 (Cloth Nap)；辅助线与 240Hz 实打保持 `0.000 mm` 完全一致。
- **3D 袋口与工况**：完整建模袋口倒角、袋心落球轨迹、袋口挂球 (Lip Hang) 与高速弹袋 (Spit-Out)。支持 **俱乐部慢台 / 赛级标准 / 职业紧袋** 三档工况与台呢快慢/袋口松紧独立微调。
- **球杆避障与近球规则**：球杆自动遵循库边与周边球体的物理高度约束，近球自动预警连击 (Double-Hit) 风险并识别贴球 (Touching Ball)；AI 与人类玩家统一遵循连击判罚开关。

### 2. 三大完整国际赛制
| 模式 | 球台尺寸 | 官方规则覆盖 |
|---|---|---|
| **中式八球 (CBSA)** | 9 尺 (`2.54m × 1.27m`) 圆角窄袋 | 开球线后自由摆球、4 球碰库/进球开球判定、开球犯规线后自由球与线内球限制、开进黑 8 重置、CBSA 开放球局定花色（混进保持开放）、黑 8 强制指袋（点击袋口或 `G`/`Tab` 同步指袋） |
| **美式 9 球 (WPA)** | 9 尺 (`2.54m × 1.27m`) 斜角宽袋 | 1 号置顶 / 9 号居中 / 2 号置尾赛级菱形摆球、开球后 Push Out 推杆抉择（含连击校验）、职业紧袋工况自动启用 WPA 三球过线开球、最小号首碰、合法借下 9 号直胜、连续三次犯规判负与 2 犯警告 |
| **斯诺克 (WPBSA)** | 12 尺 (`3.57m × 1.78m`) 标准赛台 | D 区自由摆球、红彩交替与 `1–6` 键报彩、彩球按规顺位重置、双切线斯诺克与 Free Ball（含无辅助线自动回退与防做斯诺克校验）、**Foul & Miss 复位重打**、贴球打离与推动判罚、仅剩黑球即时终局、平分掷币争黑与超分认输 |

### 3. 五座动态沉浸 3D 球室、空间声景与八款工艺球杆
- **5 座动态 3D 主题球室（局内零扰动热切换）**：**经典胡桃木私人球房**、**高空夜景露台 Loft**、**克鲁斯堡电视转播赛场**（实时同步 3D LED 比分牌与礼仪掌声）、**复古红砖街头球吧** 与 **现代日式原木静室**，具备实景烘焙 PMREM 球面反射、聚光灯体积光束与飘尘、台呢击球擦痕积累 (Cloth Burnish) 及双声道空间环境声景。
- **8 款工艺球杆与 3D 球杆房**：覆盖经典硬枫木、绿松石手工镶嵌、层压低偏职业杆、15K 碳纤维大师杆、两款英式白蜡木斯诺克专杆、酚醛硬头冲球杆与碳纤短跳杆；支持 360° 赏析、皮头/后把特写、物理参数对比、四族真实击球音色试听与装备持久化。

### 4. 亚毫米级瞄准精度、VP4 操控与拟真预设
- **双出杆模式 (`M` 键切换)**：支持 **VP4 鼠标推拉出杆**（速度与拉杆行程实时映射力度）与 **触控板蓄力条模式**；`S` 键与左键在双模式下均统一可用。
- **亚毫米级瞄准曲线**：鼠标 `1–6 px/帧` 微动锁定 `0.000055 rad/px`（`Shift` 进入 `0.12x` 狙击模式，`Alt` 支援 `4.2x` 快速转身）；键盘 `A`/`D` 与方向键采用前 `0.28s` 超微点按 + 长按平滑加速曲线；`,` / `.` 单步超微调在 `G` 看线视角下同样可用。
- **三档拟真度预设**：**俱乐部 / 职业模拟 / VP4 硬核**，可单独微调前推横向出杆直度（附 `1.8s` 直度反馈）、巧粉磨损（低于 45% 时 2D 母球安全虚线圈可见收缩，按 `K` 擦粉）与辅助线上限。
- **看球与慢动作回放**：按 `G` 锁定或长按绕至目标球后看进袋线（`Tab` 切袋口、`N` 切球，瞄准角零漂移）；按 `P` 在独立物理沙盒中以 `0.125×–1×` 慢动作及 **袋口特写 Pocket-Cam** 复盘上一杆。

### 5. 练习沙盒、9 关专题训练与离线生涯巡回赛
- **开局模式大厅与局内切模式**：启动默认进入 3D 球房环绕预览大厅，一屏切换三大赛制与五座球室，直进单人 AI 对战、本地双人同屏、离线生涯巡回赛、自由练习沙盒与 9 关专题训练；局内顶部栏、计分板与赛后结算均支持一键回到大厅。
- **自由练习沙盒**：按 `L` 进入俯视拖拽摆球编辑器（左键拖球、右键移除/还原目标球），按 `U` 支持 **10 步快照撤回重打**，支持 20 槽自定义球型本地保存与紧凑 JSON 导出/导入。
- **9 关专题训练 (Drills)**：覆盖直线定杆、经典切角、12 尺斯诺克长台、高低杆与加塞吃库走位（台呢渲染 3D 翠绿停球圈）、翻袋、跳球越障碍与斯诺克解球，无完整辅助线或在职业/硬核下通关可获 `★★★` 大师星。
- **赛制、具名 AI 与生涯巡回**：支持抢 1/3/5/7/9 局与轮流/胜者开球，内置 4 位具名 AI（新手阿哲、球房老陈、职业林飒、大师顾衡）与快慢思考节奏，包含 4 站自动绑定主题球室的离线生涯巡回赛、45 秒出杆计时器（`I` 键触发每局 1 次 `+30s` 延时）、对局统计总结与 8 项生涯成就。

## 快捷键速查

| 按键 | 功能 |
|---|---|
| `左键 / S` | VP4 推拉出杆 · 蓄力模式下按住蓄力松手出杆 |
| `Space` | 蓄力模式出杆 · 自由球/开球摆球确认 · 回放暂停 |
| `鼠标左右 / A·D / ←·→` | 瞄准方向（`Shift` 超微狙击精调，`Alt` 快速转身） |
| `,` / `.` | 单步超微调瞄准角（`Shift` 更细，在 `G` 看线视角下同样可用） |
| `右键 / V` | 自由环绕观察球台（再按 `V` 或 `C` 回趴低瞄准） |
| `Y / O` / `C` | 俯视整张球台（再按 `Y` 或 `C` 回趴低瞄准）/ 回到趴低瞄准姿态 |
| `滚轮 / Z·X / PgUp·PgDn` | 拉近与拉远视角 |
| `E` + 拖动 | 调整母球击球加塞点（或直接拖动右下角母球盘） |
| `B` + 上下拖动 | 调整球杆抬杆俯角（扎杆/跳球） |
| `R` | 击球点与俯角一键归中 |
| `Q·W` / `[` `]` / `-` `=` | 调节力度上限（回放模式下调节 `0.125×–1×` 速度） |
| `G` / `Tab` / `N` | 目标球看线（短按锁入、长按松手弹回）/ 切袋口（黑 8 同步指袋）/ 切目标球 |
| `P` | 进入或退出上一杆确定性慢动作回放（`1` 击球 / `2` 袋口 / `3` 俯视） |
| `1–6` (斯诺克) | 彩球阶段报彩（黄 2 至黑 7） |
| `F` / `K` | 切换三杆装备 / 擦巧粉恢复 100% |
| `L` / `U` | 练习模式俯视摆球编辑器 / 10 步撤回重打 |
| `T` / `M` / `I` / `H` / `Esc` | 切换辅助线 / 切换出杆方式 / 计时器 `+30s` 延时 / 规则速查 / 菜单或返回大厅 |
| `F11` / `Alt+Enter` | Windows 原生客户端切换全屏（macOS 使用 `Cmd+F`） |

## 本地开发与源码打包

前置依赖：[Bun](https://bun.sh) 1.3+，编译 macOS 原生应用需 Xcode Command Line Tools (Swift 6)。

```bash
# 安装依赖
bun install

# 启动浏览器开发服
bun run dev

# 运行全套单元测试与类型检查
bun run test
bun run typecheck

# 生成跨平台 1024×1024 应用图标 PNG
bun run icon:gen build/icon-1024.png

# 构建并签名原生 macOS App (输出到 build/LeaffishPool.app)
./scripts/build-mac-app.sh 1.3.0

# 打包可分发的 macOS DMG 与 ZIP 安装包 (输出到 build/)
./scripts/package-dmg.sh 1.3.0

# Windows (.exe) 构建由 GitHub Actions (.github/workflows/build-windows.yml) 在 windows-latest 上自动完成：
# 推送 v* 标签自动构建并上传至 GitHub Releases，也可在 Actions 页面手动触发 workflow_dispatch。
```

## 目录结构

```text
src/
  physics/   # 240Hz 6-DOF 物理内核、袋口几何、球台工况、8 款球杆与巧粉模型
  rules/     # 中式八球 (CBSA)、美式 9 球 (WPA)、12 尺斯诺克 (WPBSA) 三大规则引擎
  ai/        # 候选球规划、前瞻模拟与 4 档具名 AI 角色
  practice/  # 自由练习 10 步撤回、20 槽球型 JSON 存档、9 关专题训练
  match/     # 抢局赛制、4 站离线生涯巡回赛、45 秒计时器、统计与成就
  render/    # Three.js 五大 3D 球室、8 款球杆 PBR 渲染、3D 球杆房展柜、镜头与辅助线
  audio/     # Web Audio 四族球杆音色建模、五球室卷积混响底噪、落袋/擦粉/计时音效
  input/     # 原生鼠标增量桥接、VP4 推拉算法、亚毫米瞄准曲线与全键盘映射
  ui/        # 模式大厅、3D 球杆房、HUD、4 标签菜单、球型管理与赛后统计卡片
macos/       # Swift 6 AppKit + WKWebView 原生壳层与指针捕获桥接
src-tauri/   # Tauri v2 Windows WebView2 原生壳层、静态 CRT 配置与 NSIS 打包配置
.github/     # GitHub Actions Windows x64 (.exe) 自动构建与发布工作流
scripts/     # build-mac-app.sh 与 package-dmg.sh 打包脚本
docs/        # 架构研究、路线图文档与游戏实机截图 (docs/screenshots/)
tests/       # Vitest 单元测试套件 (8 个测试文件，80+ 项物理/规则/AI/手感/持久化回归用例)
```

## Buy Me a Coffee

LeaffishPool (Virtual Pool Lite) 完全免费开源，开发和维护消耗了不少 AI Token。如果你喜欢这款台球游戏，欢迎请作者喝杯咖啡，非常感谢！

LeaffishPool (Virtual Pool Lite) is free and open source, and building it burns through a lot of AI tokens. If you enjoy the game and want to buy me a coffee, you can scan either QR code below. Thank you!

| WeChat Pay · 微信支付 | Alipay · 支付宝 |
| :---: | :---: |
| <img src="assets/sponsor/wechat-pay.jpg" alt="WeChat Pay QR Code" height="300"> | <img src="assets/sponsor/alipay.jpg" alt="Alipay QR Code" height="300"> |
