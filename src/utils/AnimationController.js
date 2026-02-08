/**
 * 动画控制器
 * 核心功能:
 * 1. 使用requestAnimationFrame控制帧率
 * 2. 保证动画连续性,防止跳帧
 * 3. 从DataBuffer中平滑消费数据
 * 4. 管理绘制状态和时间控制
 */

export class AnimationController {
  constructor(options = {}) {
    // 目标帧率(fps)
    this.targetFPS = options.targetFPS || 60;
    this.frameInterval = 1000 / this.targetFPS; // 每帧时间间隔(ms)
    
    // 动画速度:每秒绘制多少个点
    this.pointsPerSecond = options.pointsPerSecond || 10;
    
    // 计算每帧应该前进的点数
    this.pointsPerFrame = this.pointsPerSecond / this.targetFPS;
    
    // 动画状态
    this.isPlaying = false;
    this.isPaused = false;
    this.animationId = null;
    
    // 时间控制
    this.lastFrameTime = 0;
    this.accumulatedTime = 0; // 累积的未处理时间
    
    // 绘制进度
    this.currentProgress = 0; // 当前绘制进度(可以是小数)
    this.drawnPoints = []; // 已绘制的点
    
    // 回调函数
    this.onFrame = options.onFrame || null; // 每帧绘制回调
    this.onComplete = options.onComplete || null; // 完成回调
    
    // 统计信息
    this.frameCount = 0;
    this.actualFPS = 0;
    this.fpsHistory = [];
  }

  /**
   * 启动动画循环
   * 核心方法:使用requestAnimationFrame实现平滑动画
   */
  start() {
    if (this.isPlaying) return;
    
    this.isPlaying = true;
    this.isPaused = false;
    this.lastFrameTime = performance.now();
    
    console.log('[AnimationController] 动画启动');
    
    // 启动动画循环
    this.animate();
  }

  /**
   * 动画循环核心方法
   * 使用requestAnimationFrame确保与浏览器刷新率同步
   */
  animate = () => {
    if (!this.isPlaying || this.isPaused) {
      return;
    }

    // 请求下一帧
    this.animationId = requestAnimationFrame(this.animate);

    const currentTime = performance.now();
    const deltaTime = currentTime - this.lastFrameTime;

    // 帧率控制:只有当经过的时间大于等于目标帧间隔时才执行
    if (deltaTime >= this.frameInterval) {
      // 计算实际FPS
      this.calculateFPS(deltaTime);
      
      // 累积时间,用于平滑处理
      this.accumulatedTime += deltaTime;
      
      // 根据累积时间计算应该前进多少个点
      // 这样可以确保即使帧率波动,动画速度也保持恒定
      const pointsToAdvance = (this.accumulatedTime / 1000) * this.pointsPerSecond;
      
      if (pointsToAdvance >= 1) {
        // 前进整数个点
        const steps = Math.floor(pointsToAdvance);
        this.currentProgress += steps;
        
        // 减去已处理的时间
        this.accumulatedTime -= (steps / this.pointsPerSecond) * 1000;
        
        // 执行绘制回调
        if (this.onFrame) {
          this.onFrame(this.currentProgress);
        }
        
        this.frameCount++;
      }
      
      // 更新上一帧时间
      this.lastFrameTime = currentTime - (deltaTime % this.frameInterval);
    }
  }

  /**
   * 计算实际FPS
   * @param {number} deltaTime - 与上一帧的时间差
   */
  calculateFPS(deltaTime) {
    const currentFPS = 1000 / deltaTime;
    this.fpsHistory.push(currentFPS);
    
    // 只保留最近30帧的数据
    if (this.fpsHistory.length > 30) {
      this.fpsHistory.shift();
    }
    
    // 计算平均FPS
    this.actualFPS = this.fpsHistory.reduce((a, b) => a + b, 0) / this.fpsHistory.length;
  }

  /**
   * 暂停动画
   */
  pause() {
    this.isPaused = true;
    console.log('[AnimationController] 动画暂停');
  }

  /**
   * 恢复动画
   */
  resume() {
    if (!this.isPlaying) return;
    
    this.isPaused = false;
    this.lastFrameTime = performance.now();
    this.accumulatedTime = 0;
    
    console.log('[AnimationController] 动画恢复');
    this.animate();
  }

  /**
   * 停止动画
   */
  stop() {
    this.isPlaying = false;
    this.isPaused = false;
    
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    
    console.log('[AnimationController] 动画停止');
  }

  /**
   * 重置动画
   */
  reset() {
    this.stop();
    this.currentProgress = 0;
    this.drawnPoints = [];
    this.frameCount = 0;
    this.accumulatedTime = 0;
    this.fpsHistory = [];
    this.actualFPS = 0;
  }

  /**
   * 设置动画速度
   * @param {number} pointsPerSecond - 每秒绘制的点数
   */
  setSpeed(pointsPerSecond) {
    this.pointsPerSecond = pointsPerSecond;
    this.pointsPerFrame = pointsPerSecond / this.targetFPS;
    console.log(`[AnimationController] 速度设置为: ${pointsPerSecond}点/秒`);
  }

  /**
   * 获取统计信息
   */
  getStats() {
    return {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      currentProgress: Math.floor(this.currentProgress),
      frameCount: this.frameCount,
      actualFPS: Math.round(this.actualFPS),
      targetFPS: this.targetFPS,
      pointsPerSecond: this.pointsPerSecond
    };
  }
}
