/**
 * 轨迹管理器
 * 整合DataBuffer、AnimationController、CoordinateConverter和CanvasRenderer
 * 实现完整的轨迹绘制流程
 */

import { DataBuffer } from './DataBuffer';
import { AnimationController } from './AnimationController';
import { CoordinateConverter } from './CoordinateConverter';
import { CanvasRenderer } from './CanvasRenderer';
import { TsPlaybackController } from './TsPlaybackController';

export class TrajectoryManager {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    
    // 初始化渲染器
    this.renderer = new CanvasRenderer(canvas, options.renderer);
    
    // 初始化坐标转换器
    this.converter = new CoordinateConverter(
      canvas.width,
      canvas.height,
      options.padding || 50
    );
    
    // 初始化数据缓冲区
    this.dataBuffer = new DataBuffer({
      lowWaterMark: 0.2,
      bufferSize: 200,
      onNeedMoreData: options.onNeedMoreData
    });
    
    // 初始化动画控制器
    // points模式：AnimationController 只负责把"真实时间"推进成"点索引进度(progress)"。
    // TrajectoryManager 在 onAnimationFrame 内根据 progress 消费 DataBuffer 并渲染。
    this.animationController = new AnimationController({
      targetFPS: 60,
      pointsPerSecond: options.pointsPerSecond || 10,
      onFrame: this.onAnimationFrame.bind(this)
    });

		// 初始化基于ts的回放控制器(虚拟时钟)
		// gapJumpThresholdMs: 当相邻点的ts间隔超过该阈值时，直接跳过断层(virtualTs直接跳到nextTs)
		// ts模式：TsPlaybackController 只负责把"真实时间"推进成"虚拟数据时间(virtualTs)"。
		// TrajectoryManager 在 onTsAnimationFrame 内根据 virtualTs 消费 DataBuffer 并渲染。
		this.tsPlaybackController = new TsPlaybackController({
			playbackRate: options.playbackRate || 1,
			gapJumpThresholdMs: options.gapJumpThresholdMs ?? 10 * 1000,
			getNextTs: () => {
				const next = this.dataBuffer.peek();
				return next ? next.ts : null;
			},
			onFrame: this.onTsAnimationFrame.bind(this)
		});

		// 播放模式: points(按点速) / ts(按数据时间轴)
		this.playbackMode = options.playbackMode || 'points';

		// ts模式每帧最大消费点数，防止高倍速导致单帧while循环太久卡顿
		this.maxConsumePerFrame = options.maxConsumePerFrame || 200;
    
    // 数据存储
    this.rawPoints = []; // 原始经纬度点
    this.canvasPoints = []; // 转换后的Canvas坐标点
    this.currentIndex = -1; // 当前绘制到的索引
    
    // 回调
    this.onStatsUpdate = options.onStatsUpdate || null;
  }

	setPlaybackMode(mode) {
		// 仅切换模式本身，不会重置进度；为了排查方便，UI侧一般要求停止后再切换。
		if (mode !== 'points' && mode !== 'ts') return;
		this.playbackMode = mode;
	}

	getPlaybackMode() {
		return this.playbackMode;
	}

	getIsPlaying() {
		return this.animationController.isPlaying || this.tsPlaybackController.isPlaying;
	}

	setPlaybackRate(playbackRate) {
		// 仅影响 ts 模式（虚拟时钟推进速度），points 模式不使用该参数。
		this.tsPlaybackController.setPlaybackRate(playbackRate);
	}

	appendPoint(point) {
		this.rawPoints.push(point);

		const canvasPoint = this.converter.toCanvas(point.lat, point.lng);
		canvasPoint.ts = point.ts;
		canvasPoint.lat = point.lat;
		canvasPoint.lng = point.lng;
		this.canvasPoints.push(canvasPoint);
		this.currentIndex++;
	}

  /**
   * 初始化第一批数据
   * @param {Array} initialData - 初始数据
   */
  async initialize(initialData) {
    console.log('[TrajectoryManager] 开始初始化');
    
    // 添加初始数据到缓冲区
    if (initialData && initialData.length > 0) {
      this.dataBuffer.push(initialData);
    }
    
    // 预加载一些数据以便设置坐标边界
    const preloadCount = Math.min(100, this.dataBuffer.size());
    for (let i = 0; i < preloadCount; i++) {
      const point = this.dataBuffer.peek();
      if (point) {
        this.rawPoints.push(point);
        this.dataBuffer.consume();
      }
    }
    
    // 设置坐标转换边界
    if (this.rawPoints.length > 0) {
      this.converter.setBounds(this.rawPoints);
      this.canvasPoints = this.converter.batchToCanvas(this.rawPoints);
    }
    
    console.log(`[TrajectoryManager] 初始化完成,预加载 ${preloadCount} 个点`);
  }

  /**
   * 动画帧回调
   * 每帧从缓冲区消费数据并渲染
   * @param {number} progress - 当前进度
   */
  onAnimationFrame(progress) {
    const targetIndex = Math.floor(progress);
    
    // points模式的消费规则：目标是把 currentIndex 推进到 targetIndex。
    // DataBuffer.consume() 可能触发低水位拉取，因此消费在这里完成，渲染在后面完成。
    while (this.currentIndex < targetIndex) {
      const point = this.dataBuffer.consume();
      
      if (point) {
				this.appendPoint(point);
      } else {
        // 缓冲区为空,检查是否完成
        if (!this.dataBuffer.hasMore && this.dataBuffer.size() === 0) {
          console.log('[TrajectoryManager] 所有数据绘制完成');
          this.animationController.stop();
          break;
        }
        // 缓冲区暂时为空,等待数据
        break;
      }
    }

    const bufferStats = this.dataBuffer.getStats();
    const animStats = this.animationController.getStats();
		const next = this.dataBuffer.peek();

    const uiStats = {
      // 绘制信息
      drawnPoints: this.currentIndex + 1,
      totalPoints: this.rawPoints.length,

      // 缓冲区信息
      bufferedPoints: bufferStats.buffered,
      totalReceived: bufferStats.totalReceived,

      // 动画信息
      fps: animStats.actualFPS,
      isPlaying: animStats.isPlaying,

      // 数据拉取信息
      hasMore: bufferStats.hasMore,
			isFetching: bufferStats.isFetching,

			// 调试信息：仅用于排查，不参与绘制逻辑判断（避免业务逻辑耦合调试字段）
			debug: {
				playbackMode: this.playbackMode,
				nextTs: next ? next.ts : null,
				points: {
					pointsPerSecond: animStats.pointsPerSecond,
					currentProgress: animStats.currentProgress
				}
			}
    };

    // 渲染当前状态
    // 统计面板信息,在及时更新下
    this.renderer.render(this.canvasPoints, this.currentIndex, {
      fps: uiStats.fps,
      drawn: uiStats.drawnPoints,
      buffered: uiStats.bufferedPoints,
      total: uiStats.totalReceived,
			mode: uiStats.debug.playbackMode,
			nextTs: uiStats.debug.nextTs
    });

    // 更新统计信息
    if (this.onStatsUpdate) {
      this.onStatsUpdate(uiStats);
    }
  }

	/**
	 * 基于ts的回放帧回调
	 * virtualTs是"虚拟数据时间"(由TsPlaybackController根据真实时间raf推进)
	 * 这里根据 virtualTs 决定应该消费多少个点(消费所有 ts <= virtualTs 的点)
	 */
	onTsAnimationFrame(virtualTs) {
		// ts模式的消费规则：消费所有 ts <= virtualTs 的点。
		// 注意：DataBuffer.peek() 不消费，用于判断下一个点的ts是否可消费。
		// 为防止高倍速下单帧消费过多导致卡顿，这里设置每帧最大消费点数上限。
		let consumedThisFrame = 0;
		while (true) {
			if (consumedThisFrame >= this.maxConsumePerFrame) {
				break;
			}

			const next = this.dataBuffer.peek();
			if (!next) {
				break;
			}
			if (next.ts > virtualTs) {
				break;
			}

			const point = this.dataBuffer.consume();
			if (!point) {
				break;
			}

			this.appendPoint(point);
			this.tsPlaybackController.setLastConsumedTs(point.ts);
			consumedThisFrame++;
		}

		if (!this.dataBuffer.hasMore && this.dataBuffer.size() === 0) {
			console.log('[TrajectoryManager] 所有数据绘制完成');
			this.tsPlaybackController.stop();
		}

		const bufferStats = this.dataBuffer.getStats();
		const tsStats = this.tsPlaybackController.getStats();
		const next = this.dataBuffer.peek();

		const uiStats = {
			drawnPoints: this.currentIndex + 1,
			totalPoints: this.rawPoints.length,
			bufferedPoints: bufferStats.buffered,
			totalReceived: bufferStats.totalReceived,
			fps: 0,
			isPlaying: tsStats.isPlaying,
			hasMore: bufferStats.hasMore,
			isFetching: bufferStats.isFetching,

			debug: {
				playbackMode: this.playbackMode,
				nextTs: next ? next.ts : null,
				ts: {
					virtualTs: tsStats.virtualTs,
					playbackRate: tsStats.playbackRate,
					gapJumpThresholdMs: tsStats.gapJumpThresholdMs,
					lastConsumedTs: tsStats.lastConsumedTs
				}
			}
		};

		this.renderer.render(this.canvasPoints, this.currentIndex, {
			fps: uiStats.fps,
			drawn: uiStats.drawnPoints,
			buffered: uiStats.bufferedPoints,
			total: uiStats.totalReceived,
			mode: uiStats.debug.playbackMode,
			virtualTs: uiStats.debug.ts.virtualTs,
			nextTs: uiStats.debug.nextTs
		});

		if (this.onStatsUpdate) {
			this.onStatsUpdate(uiStats);
		}
	}

  /**
   * 渲染当前状态
   */
  render() {
    this.renderer.render(this.canvasPoints, this.currentIndex);
  }

  /**
   * 更新统计信息
   */
  updateStats() {
    if (!this.onStatsUpdate) return;
    
    const bufferStats = this.dataBuffer.getStats();
    const animStats = this.animationController.getStats();
    
    this.onStatsUpdate({
      // 绘制信息
      drawnPoints: this.currentIndex + 1,
      totalPoints: this.rawPoints.length,
      
      // 缓冲区信息
      bufferedPoints: bufferStats.buffered,
      totalReceived: bufferStats.totalReceived,
      
      // 动画信息
      fps: animStats.actualFPS,
      isPlaying: animStats.isPlaying,
      
      // 数据拉取信息
      hasMore: bufferStats.hasMore,
      isFetching: bufferStats.isFetching
    });
  }

  /**
   * 开始播放
   */
  play() {
		if (this.playbackMode === 'ts') {
			this.tsPlaybackController.start();
			return;
		}
		this.animationController.start();
  }

  /**
   * 暂停播放
   */
  pause() {
		this.animationController.pause();
		this.tsPlaybackController.pause();
  }

  /**
   * 恢复播放
   */
  resume() {
		if (this.playbackMode === 'ts') {
			this.tsPlaybackController.resume();
			return;
		}
		this.animationController.resume();
  }

  /**
   * 停止播放
   */
  stop() {
		this.animationController.stop();
		this.tsPlaybackController.stop();
  }

  /**
   * 重置
   */
  reset() {
		this.animationController.reset();
		this.tsPlaybackController.reset();
    this.dataBuffer.reset();
    this.rawPoints = [];
    this.canvasPoints = [];
    this.currentIndex = -1;
    this.renderer.clear();
  }

  /**
   * 设置播放速度
   * @param {number} pointsPerSecond - 每秒绘制的点数
   */
  setSpeed(pointsPerSecond) {
    this.animationController.setSpeed(pointsPerSecond);
  }

  /**
   * 获取统计信息
   */
  getStats() {
    const bufferStats = this.dataBuffer.getStats();
    const animStats = this.animationController.getStats();
    
    return {
      drawnPoints: this.currentIndex + 1,
      totalPoints: this.rawPoints.length,
      bufferedPoints: bufferStats.buffered,
      totalReceived: bufferStats.totalReceived,
      fps: animStats.actualFPS,
      isPlaying: animStats.isPlaying,
      hasMore: bufferStats.hasMore
    };
  }
}
