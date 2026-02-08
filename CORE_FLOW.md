# Trajectory Renderer 核心流程梳理

本文档用于快速理解本项目的“历史轨迹回放”主链路：

- 数据如何进入缓冲区（DataBuffer）
- 两种回放模式如何驱动绘制（points 模式 / ts 模式）
- TrajectoryManager 如何串联控制器、缓冲区、渲染器与 UI
- 统计面板与排查面板的数据从哪里来

## 1. 模块职责边界（按重要程度）

### 1.1 `DataBuffer`
**职责**：管理数据缓冲区，实现“数据拉取/到达”与“绘制消费”解耦。

- **`push(data)`**
  - 将新数据压入缓冲区
  - 维护统计：`totalReceived`

- **`peek()`**
  - 只查看下一个点（不消费）
  - ts 模式用于判断 `next.ts` 是否已经 <= `virtualTs`

- **`consume()`**
  - 从缓冲区消费一个点
  - 维护统计：`totalConsumed`
  - 可能触发低水位拉取：内部调用 `checkWaterMark()`

- **低水位拉取**
  - 剩余比例 `buffer.length / bufferSize < lowWaterMark` 时触发
  - 调用 `onNeedMoreData()` 获取下一页数据

### 1.2 `AnimationController`（points 模式）
**职责**：把真实时间推进成“点索引进度”。

- 输入：真实时间 `dt`（来自 `requestAnimationFrame`）
- 输出：`progress`（可以理解为“应该画到第几个点”）
- 核心配置：`pointsPerSecond`

注意：它本身不消费数据，不关心 `DataBuffer`。

### 1.3 `TsPlaybackController`（ts 模式）
**职责**：把真实时间推进成“虚拟数据时间 `virtualTs`”。

- 输入：真实时间 `dt`（来自 `requestAnimationFrame`）
- 输出：`virtualTs`
- 核心配置：
  - `playbackRate`：倍速（虚拟时钟推进速度）
  - `gapJumpThresholdMs`：断层跳过阈值

#### 虚拟时钟（virtual clock）
每帧推进规则：

- `virtualTs += dt * playbackRate`

#### 断层跳过（gap jump）
当相邻点 `ts` 间隔过大（`nextTs - lastConsumedTs > gapJumpThresholdMs`），并且虚拟时钟还没追上 `nextTs` 时：

- 直接将 `virtualTs = nextTs`

目的：避免历史数据存在大断层时，播放“等很久”。

> 这里依赖一个前提：数据严格按 `ts` 升序。

### 1.4 `TrajectoryManager`
**职责**：项目的中枢。

它做 4 件事：

1. 初始化：坐标边界、点位数据结构
2. 接收控制器回调（points/ts 两种）
3. 消费 `DataBuffer`，把原始点转换成 canvas 坐标点
4. 调用 `CanvasRenderer` 渲染，并通过 `onStatsUpdate` 推给 React UI

### 1.5 `CanvasRenderer`
**职责**：纯绘制。

- 画路径（path）
- 画点（points）
- 画当前位置（current point / drone icon）
- 画 overlay（调试信息）

它不关心数据如何消费，不关心播放模式。

### 1.6 `TrajectoryCanvas`（React 组件）
**职责**：UI + 交互。

- 创建 `TrajectoryManager`
- 提供 `onNeedMoreData`（mock 数据/分页）
- 接收 `onStatsUpdate` 更新右侧面板
- 提供控制按钮（开始/暂停/重置、模式切换、点速/倍速调节、tab 切换）

## 2. 两种回放模式：到底差在哪

### 2.1 points 模式（按点速匀速）
**控制器**：`AnimationController`

#### 数据推进规则
- 控制器每帧算出 `progress`
- manager 将其转成 `targetIndex = floor(progress)`
- 然后在 `onAnimationFrame` 内：
  - `while currentIndex < targetIndex`：`consume()` 一个点并 append

#### 特点
- 不依赖 `ts`
- 永远“看起来匀速”（每秒固定点数）

### 2.2 ts 模式（按时间轴回放）
**控制器**：`TsPlaybackController`

#### 数据推进规则
- 控制器每帧算出 `virtualTs`
- manager 在 `onTsAnimationFrame(virtualTs)` 内：
  - `while peek().ts <= virtualTs`：`consume()` 一个点并 append

#### 每帧消费上限（maxConsumePerFrame）
为防止高倍速（例如 200x）导致单帧 consume 太多点卡顿：

- 每帧最多消费 `maxConsumePerFrame` 个点
- 超过就 break，下一帧继续补

#### 特点
- 会体现真实采样间隔的快慢（1~5s 不等时，点出现节奏会变化）
- 支持倍速（playbackRate）
- 支持断层跳过（gapJumpThresholdMs）

## 3. TrajectoryManager：数据从 buffer 到画布的路径

### 3.1 append 逻辑
每次消费到一个点：

1. 加入 `rawPoints`
2. `converter.toCanvas(lat, lng)` 转换
3. 将 `ts/lat/lng` 挂回到 `canvasPoint` 上（便于排查/拓展）
4. push 到 `canvasPoints`
5. `currentIndex++`

### 3.2 render + stats
无论 points 还是 ts 模式，每帧都会：

- `renderer.render(canvasPoints, currentIndex, debugOverlay)`
- `onStatsUpdate(uiStats)`

其中：

- `uiStats` 给右侧统计面板/排查面板
- `debugOverlay` 给 canvas 左上角 overlay（字段更少，避免太嘈杂）

## 4. UI 面板数据来源

### 4.1 统计面板
`TrajectoryCanvas` 的 `stats` 只来自：

- `TrajectoryManager` 的 `onStatsUpdate(uiStats)`

它不是实时去读 `DataBuffer.getStats()`，而是“manager 推什么，UI 显示什么”。

### 4.2 排查 Tab
排查 Tab 主要读：

- `stats.debug`

包括：

- `playbackMode`：当前真实的播放模式
- `nextTs`：buffer 里下一个点的 ts
- points 模式：`pointsPerSecond/currentProgress`
- ts 模式：`virtualTs/playbackRate/gapJumpThresholdMs/lastConsumedTs`

用途：定位“为什么感觉慢/快/停住”。

## 5. 常见误区与排查建议

### 5.1 “点速 47/s 但很慢”
通常是因为当前在 **ts 模式**：

- 点速 slider 只影响 points 模式
- ts 模式要看 `playbackRate`

直接看排查 Tab 的 `播放模式` / `playbackRate`。

### 5.2 高倍速卡顿
- ts 模式高倍速时，单帧可能需要消费很多点
- 使用 `maxConsumePerFrame` 将工作分摊到多帧

### 5.3 “播放到末尾停在 95%”
这通常跟“初始化预消费点用于 setBounds”有关：

- 初始化阶段会 consume 一批点来计算边界
- 如果你希望进度严格一致，需要把“预消费”也纳入进度计算（当前实现为了保持视觉/交互简单，未强行对齐）

## 6. 文件索引

- `src/components/TrajectoryCanvas.js`
- `src/utils/TrajectoryManager.js`
- `src/utils/DataBuffer.js`
- `src/utils/AnimationController.js`
- `src/utils/TsPlaybackController.js`
- `src/utils/CanvasRenderer.js`
- `src/utils/DataMocker.js`
