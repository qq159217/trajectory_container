# 轨迹路径渲染器 (Trajectory Renderer)

基于 React + Canvas 的高性能轨迹路径绘制系统

## 核心特性

### 1. 数据与绘制解耦
- ✅ 使用 `DataBuffer` 缓冲区管理数据流
- ✅ 数据推送频率与绘制频率完全独立
- ✅ 缓冲区低水位(20%)自动触发数据拉取

### 2. 平滑动画
- ✅ 使用 `requestAnimationFrame` 控制帧率
- ✅ 目标60fps,确保动画流畅
- ✅ 时间累积算法防止跳帧
- ✅ 贝塞尔曲线平滑路径连接

### 3. 架构设计
```
TrajectoryManager (总管理器)
├── DataBuffer (数据缓冲)
├── AnimationController (动画控制)
├── CoordinateConverter (坐标转换)
└── CanvasRenderer (Canvas渲染)
```

### 4. 数据流程
```
DataMocker (模拟数据源)
    ↓
DataBuffer (缓冲区)
    ↓ (自动触发,当剩余<20%)
拉取更多数据
    ↓
AnimationController (60fps控制)
    ↓
消费缓冲区数据
    ↓
CoordinateConverter (经纬度→Canvas坐标)
    ↓
CanvasRenderer (绘制路径+点位)
```

## 快速开始

### 安装依赖
```bash
npm install
```

### 启动开发服务器
```bash
npm start
```

浏览器自动打开 http://localhost:3000

## 核心文件说明

### 工具类 (src/utils/)

#### DataMocker.js
- 模拟分页数据源
- 生成经纬度轨迹数据
- 每页50个点,共20页(可配置)

#### DataBuffer.js ⭐核心
- 管理数据缓冲区
- 监控水位自动拉取数据
- 实现数据推送与绘制解耦

#### AnimationController.js ⭐核心
- requestAnimationFrame 动画循环
- 60fps 帧率控制
- 时间累积算法防止跳帧
- 平滑的进度控制

#### CoordinateConverter.js
- 经纬度转Canvas坐标
- 自动计算边界和缩放
- 批量转换优化

#### CanvasRenderer.js
- Canvas绘制引擎
- 贝塞尔曲线平滑路径
- 点位标记和高亮

#### TrajectoryManager.js
- 整合所有工具类
- 统一的管理接口
- 状态管理和回调

### React组件 (src/components/)

#### TrajectoryCanvas.js
- 主UI组件
- 播放控制
- 统计信息显示
- 速度调节

## 关键技术点

### 1. requestAnimationFrame 帧率控制

```javascript
animate = () => {
  this.animationId = requestAnimationFrame(this.animate);
  
  const currentTime = performance.now();
  const deltaTime = currentTime - this.lastFrameTime;
  
  // 帧率控制:只有达到目标帧间隔才执行
  if (deltaTime >= this.frameInterval) {
    // 累积时间,防止跳帧
    this.accumulatedTime += deltaTime;
    
    // 计算应该前进的点数
    const pointsToAdvance = (this.accumulatedTime / 1000) * this.pointsPerSecond;
    
    if (pointsToAdvance >= 1) {
      const steps = Math.floor(pointsToAdvance);
      this.currentProgress += steps;
      
      // 减去已处理时间
      this.accumulatedTime -= (steps / this.pointsPerSecond) * 1000;
      
      // 执行绘制
      this.onFrame(this.currentProgress);
    }
    
    this.lastFrameTime = currentTime - (deltaTime % this.frameInterval);
  }
}
```

### 2. 数据缓冲区水位监控

```javascript
checkWaterMark() {
  const remainingRatio = this.buffer.length / this.bufferSize;
  
  // 剩余 < 20% 时自动拉取
  if (remainingRatio < this.lowWaterMark) {
    this.triggerFetch();
  }
}
```

### 3. 平滑路径绘制

```javascript
// 使用二次贝塞尔曲线
for (let i = 1; i < points.length - 1; i++) {
  const xc = (points[i].x + points[i + 1].x) / 2;
  const yc = (points[i].y + points[i + 1].y) / 2;
  this.ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
}
```

## 调试建议

### 控制台日志
所有关键操作都有详细日志输出:
- `[DataBuffer]` - 缓冲区操作
- `[AnimationController]` - 动画状态
- `[TrajectoryManager]` - 管理器状态
- `[TrajectoryCanvas]` - 数据拉取

### UI统计信息
右侧面板实时显示:
- 绘制进度
- 缓冲区水位
- FPS
- 数据拉取状态

### 性能监控
使用浏览器开发者工具:
- Performance 标签查看帧率
- Console 查看日志
- Network 查看数据拉取(实际项目)

## 数据格式

### 输入格式 (经纬度)
```javascript
{
  lat: 39.9042,  // 纬度
  lng: 116.4074, // 经度
  ts: 1234567890 // 时间戳(毫秒)
}
```

### Canvas坐标格式
```javascript
{
  x: 150,        // Canvas x坐标
  y: 200,        // Canvas y坐标
  lat: 39.9042,  // 原始纬度
  lng: 116.4074, // 原始经度
  ts: 1234567890 // 时间戳
}
```

## 配置参数

### TrajectoryManager
```javascript
{
  pointsPerSecond: 10,     // 每秒绘制点数
  padding: 50,             // Canvas边距
  onNeedMoreData: fn,      // 数据拉取回调
  onStatsUpdate: fn,       // 统计更新回调
  renderer: {              // 渲染器配置
    pathColor: '#3b82f6',
    pathWidth: 3,
    pointColor: '#ef4444',
    pointRadius: 4
  }
}
```

## 扩展建议

### 接入真实数据
替换 `DataMocker`,实现真实的数据拉取:
```javascript
onNeedMoreData: async () => {
  const response = await fetch('/api/trajectory?page=' + page);
  const data = await response.json();
  return data.points;
}
```

### 添加更多控制
- 播放/暂停/快进/后退
- 拖拽进度条
- 缩放和平移
- 导出动画

## 技术栈

- React 18
- Canvas API
- requestAnimationFrame
- ES6+ 模块化

## 浏览器兼容性

- Chrome 60+
- Firefox 55+
- Safari 11+
- Edge 79+

## License

MIT
