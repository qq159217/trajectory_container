# 多设备 + 实时/历史轨迹（可选回放）扩展设计（不改代码版）

目标：把当前“单设备轨迹播放 Demo”抽离成可复用组件，并扩展为：

- **同一个 Canvas** 同时绘制 **多个设备**（deviceId）
- 每个设备都支持：
  - **实时轨迹**（持续追加点）
  - **历史轨迹**（可选开启；支持 points/ts 两种回放模式；支持倍速；可配置断层跳过）

本文档只描述后续扩展思路与需要改动的地方，不涉及本次提交的代码改动。

---

## 1. 当前实现的关键假设（扩展时需要解除）

当前链路隐含的单实例/单轨迹假设：

- `TrajectoryManager` 只维护一份：
  - `rawPoints/canvasPoints/currentIndex`
  - 一个 `DataBuffer`
  - 一个 `AnimationController`（points）和一个 `TsPlaybackController`（ts）
- `CanvasRenderer.render(points, index, debug)` 面向“单条轨迹 + 单个当前位置”
- UI 面板（`TrajectoryCanvas`）默认只控制这一条轨迹

扩展到多设备后，上述状态都需要“按 deviceId 分桶”。

---

## 2. 推荐的总体架构（分层、可渐进迁移）

建议将系统拆为三层：

1. **数据层（Data / Store）**：每个设备一份轨迹状态（实时/历史分别管理）
2. **播放层（Playback Controllers）**：每条“可回放轨迹”一份 controller（points 或 ts）
3. **渲染层（Renderer）**：一个 CanvasRenderer，负责把“多设备、多条轨迹”的绘制指令画出来

这里的“分层”是职责边界，不代表一定要引入复杂的状态管理框架。
在实现上，完全可以用 `Map` 来维护所有设备/轨迹状态：

- `devicesMap: Map<deviceId, DeviceState>`
- 或者更扁平：`tracksMap: Map<trackId, TrackState>`（trackId 例如 `${deviceId}:realtime` / `${deviceId}:history`）

### 2.1 引入两个核心概念：`Track` 与 `Device`

- **Device（设备）**：以 `deviceId` 为 key
- **Track（轨迹）**：设备下的一个轨迹流，可区分 `realtime` 与 `history`

同一设备可能同时显示 2 条轨迹：

- `realtime`：一直追加点（append-only）
- `history`：按回放逻辑推进（可开启/关闭）

---

## 2.2 多设备历史轨迹：分页拉取与并发策略（Promise.all）

历史轨迹通常是按设备分页查询的（每个设备一个接口/一个查询条件）。

推荐的并发方式：

- 第一次进入页面或勾选“显示历史轨迹”时：
  - 针对需要显示历史的 deviceId 列表
  - 并发拉取首屏分页：`await Promise.all([...devices].map(fetchFirstPage))`

后续分页：

- 每个设备的 historyTrack 仍然保持“自己独立的分页 cursor/offset”，不要做成全局共享
- 触发时机：
  - 可以沿用当前 `DataBuffer` 的低水位机制（每条 historyTrack 各自一个 DataBuffer）
  - 或者 UI 显式点击“加载更多历史”（按设备）

两种落地方式（取其一）：

1) **每设备一个 DataBuffer（推荐，最贴近现在的实现）**
   - `devicesMap.get(deviceId).historyTrack.buffer = new DataBuffer({ onNeedMoreData: () => fetchNextPage(deviceId) })`
   - 回放时只消费这个 buffer

2) **先全量拉取到内存，再回放（适合点数不大/更容易对齐进度）**
   - `await Promise.all([...devices].map(fetchAllPages))`
   - 把所有点一次性塞到 `rawPoints/canvasPoints`
   - controller 只负责推进 index/virtualTs

选型建议：

- 轨迹点量大、需要边播边拉：选 1
- 轨迹点量可控、希望逻辑更直观（尤其 ts 回放）：选 2

---

## 3. 数据模型建议（后续需要新增/改造的结构）

### 3.1 Point 数据结构（建议统一）

```ts
type TrackPoint = {
	lat: number;
	lng: number;
	ts: number; // unix ms，严格递增（历史回放依赖）
	deviceId: string;
};
```

> 实时点如果没有严格 ts，也建议在进入回放层前归一为 unix ms。

### 3.2 TrackState（每条轨迹一份状态）

```ts
type TrackState = {
	id: string; // 例如 `${deviceId}:realtime` 或 `${deviceId}:history`
	mode: 'realtime' | 'history';
	visible: boolean;

	// 数据
	rawPoints: TrackPoint[];
	canvasPoints: {x:number;y:number;ts:number;lat:number;lng:number}[];
	currentIndex: number; // 仅 history 回放使用；realtime 可以等价为最后一个点

	// buffer（可选）
	buffer?: DataBuffer; // history 拉取分页数据时使用；realtime 常常不需要 buffer

	// playback（仅 history 使用）
	playback?: {
		playbackMode: 'points' | 'ts';
		pointsController?: AnimationController;
		tsController?: TsPlaybackController;
		playbackRate?: number;
		maxConsumePerFrame?: number;
		gapJumpThresholdMs?: number;
	};

	// debug
	debug?: any;
};
```

### 3.3 DeviceState（每个设备）

```ts
type DeviceState = {
	deviceId: string;
	realtimeTrack: TrackState;
	historyTrack?: TrackState;
	style?: {
		color?: string;
		currentIcon?: string;
	};
};
```

---

## 4. CoordinateConverter 的边界：全局统一 vs 每设备独立

多设备同画布通常需要 **同一个坐标系**，否则每个设备各画各的会“对不上”。

建议：

- **全局一个 `CoordinateConverter`**，边界来自：
  - 所有设备当前可见轨迹点的 union bounds
  - 或者业务侧传入固定 bounds（更稳定，避免画面跳动）

扩展时需要加一个策略：

- **bounds 策略**
  - `fixedBounds`（外部指定）
  - `autoBounds`（按当前可见点自动计算）

如果使用 `autoBounds`：建议加节流/平滑（否则实时点进入会导致画面频繁缩放抖动）。

---

## 5. 渲染层如何扩展（CanvasRenderer 需要支持多轨迹）

当前 `CanvasRenderer` 面向“单条轨迹”。扩展建议：

### 5.1 新增一个“批量渲染入口”

思路：保留原能力，同时新增：

- `renderScene(scene: RenderScene)`

其中 `RenderScene` 包含：

- 多条路径（不同颜色/不同线宽）
- 多个当前点（每设备一个 current marker）
- 叠加信息（可选 overlay）

### 5.2 渲染优先级建议

- 先 clear
- 画所有轨迹路径（history 可用虚线/浅色，realtime 用实线/高亮）
- 画所有轨迹点（可选，点很多时可以关掉或降采样）
- 画所有设备的 current marker（最醒目）
- 最后画 overlay（排查用）

### 5.3 性能策略（多设备必然需要）

- 点数很大时：
  - history 路径可抽稀（每 N 个点取 1 个）
  - 或按像素距离抽稀
- 多设备叠加：
  - renderer 内避免频繁 slice/copy
  - 允许适度冗余，但要避免 O(devices * points) 级别的重复开销

---

## 6. 播放层如何扩展（每条 history 轨迹一套 controller）

### 6.1 为什么 controller 必须“按轨迹实例化”

- points 模式的 `AnimationController` 内部维护 `currentProgress/accumulatedTime`
- ts 模式的 `TsPlaybackController` 内部维护 `virtualTs/lastConsumedTs`

这些状态不能多设备共享。

因此：

- 每条 **history Track** 都应该有：
  - 一个 pointsController
  - 一个 tsController
  - 以及自己的 `playbackMode/playbackRate/...`

### 6.2 统一消费逻辑（避免复制粘贴）

建议把“消费数据并 appendPoint”这段逻辑抽成：

- `consumeUntilIndex(track, targetIndex)`（points）
- `consumeUntilTs(track, virtualTs)`（ts）

并在其中加入 `maxConsumePerFrame` 上限（你的项目已经验证过必要性）。

---

## 7. 实时轨迹与历史轨迹的同时显示

### 7.1 realtime 的数据来源

实时轨迹通常不是分页拉取，而是：

- websocket / SSE / polling 得到新点
- 每来一个点：append 到 `realtimeTrack.rawPoints`，并转成 canvasPoint

### 7.2 history 的数据来源

历史轨迹继续用 `DataBuffer + onNeedMoreData`：

- UI 开启“显示历史”时初始化 historyTrack
- 需要支持：
  - 开始/暂停/继续/重置
  - points/ts 切换
  - 倍速（playbackRate）
  - 断层跳过阈值（gapJumpThresholdMs）

### 7.3 两条轨迹的绘制样式区分

建议在渲染层区分：

- realtime：
  - 线条更亮、更粗
  - 当前点更显著
- history：
  - 线条更淡或虚线
  - 可不画每个点，只画 path

---

## 8. UI/组件抽离：建议的组件 API（可复用）

目标组件名示例：`<TrajectoryViewer />`

### 8.1 Props 建议

- `devices: DeviceDescriptor[]`
  - 每个设备提供 realtime 数据源 + history 数据源
- `bounds?: {minLat,maxLat,minLng,maxLng}` 或 `boundsStrategy`
- `rendererOptions?`

### 8.2 对外事件

- `onDeviceSelect(deviceId)`（点击某设备）
- `onPlaybackStateChange(deviceId, state)`（历史回放状态变化）

### 8.3 内部 state

- 设备列表（可见性、样式）
- 当前选中设备（用于右侧面板显示）
- 每条 history track 的播放控制 state（mode、rate、pause）

---

## 9. 需要改哪些东西（后续改造清单）

### 9.1 `TrajectoryManager` 的职责调整

当前 `TrajectoryManager` 是“单轨迹的 orchestrator”。多设备建议两条路：

- 方案 A（推荐）：新增 `MultiTrajectoryManager`
  - 内部持有多个 `TrackState`
  - 统一调度 render
  - 原 `TrajectoryManager` 保留（作为单轨迹实现/兜底）

- 方案 B：直接把 `TrajectoryManager` 改成多轨迹
  - 改动范围大、回退成本高，不建议一上来就做

### 9.2 `CanvasRenderer`

- 新增 `renderScene(scene)`
- 或在现有 `render` 上层再包一层 `SceneRenderer`

### 9.3 `CoordinateConverter`

- 需要支持全局 bounds 策略
- 可能需要暴露 `updateBounds(points)`（带节流）

### 9.4 `TrajectoryCanvas`（Demo UI）

- 后续会演进成 `TrajectoryViewer`：
  - 左侧 canvas
  - 右侧设备列表 + 选中设备的控制面板
  - 每设备独立控制 history 的 mode/rate

---

## 10. 建议的渐进迁移步骤（可回退）

1. **保持现有单设备链路不动**（作为兜底）
2. 新增 `MultiTrajectoryManager`，只先支持：
   - 多设备 realtime 绘制（无 history）
3. 在 MultiManager 内，为“单个设备的 history track”复用现有 controller 逻辑
4. UI 增加：设备列表 + 单设备 history 开关
5. 最后再做性能策略（抽稀/分层渲染/节流 bounds）

这样每一步都能单独验收，随时回退到原来的单设备版本。

---

## 11. 常见坑（多设备场景提前规避）

- **坐标系抖动**：autoBounds 会导致画面缩放跳变
- **高倍速卡顿**：history ts 模式必须有 `maxConsumePerFrame`
- **混淆速率单位**：
  - points 模式：点/秒
  - ts 模式：倍速（虚拟时钟）
  UI 必须明确标识
- **实时与历史叠加**：样式一定要区分，否则排查困难
- **多设备 overlay 太吵**：overlay 建议只显示选中设备，或只在 debug 模式开启
