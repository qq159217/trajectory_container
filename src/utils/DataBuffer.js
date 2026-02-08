/**
 * 数据缓冲管理器
 * 核心功能:
 * 1. 管理数据缓冲区,实现数据推送与绘制解耦
 * 2. 监控缓冲区水位,自动触发数据拉取
 * 3. 提供平滑的数据消费接口
 */

export class DataBuffer {
  constructor(options = {}) {
    // 缓冲区
    this.buffer = [];
    
    // 缓冲区配置
    this.lowWaterMark = options.lowWaterMark || 0.2; // 低水位线(20%)
    this.bufferSize = options.bufferSize || 200; // 缓冲区期望大小
    
    // 数据拉取回调
    this.onNeedMoreData = options.onNeedMoreData || null;
    
    // 统计信息
    this.totalReceived = 0; // 总共接收的数据量
    this.totalConsumed = 0; // 总共消费的数据量
    
    // 标记是否正在拉取数据
    this.isFetching = false;
    
    // 标记是否还有更多数据
    this.hasMore = true;
  }

  /**
   * 添加数据到缓冲区
   * @param {Array} data - 新数据数组
   */
  push(data) {
    if (!data || data.length === 0) return;
    
    this.buffer.push(...data);
    this.totalReceived += data.length;
    
    console.log(`[DataBuffer] 接收数据: ${data.length}条, 缓冲区: ${this.buffer.length}条`);
  }

  /**
   * 从缓冲区消费一个数据点
   * @returns {Object|null} 数据点或null
   */
  consume() {
    if (this.buffer.length === 0) {
      return null;
    }

    const point = this.buffer.shift();
    this.totalConsumed++;

    // 检查是否需要拉取更多数据
    this.checkWaterMark();

    return point;
  }

  /**
   * 检查缓冲区水位
   * 当剩余数据低于20%且有更多数据时,触发数据拉取
   */
  checkWaterMark() {
    // 如果正在拉取或没有更多数据,不重复触发
    if (this.isFetching || !this.hasMore) {
      return;
    }

    // 计算剩余百分比
    const remainingRatio = this.buffer.length / this.bufferSize;

    if (remainingRatio < this.lowWaterMark) {
      console.log(`[DataBuffer] 低水位触发 (${(remainingRatio * 100).toFixed(1)}%), 开始拉取数据`);
      this.triggerFetch();
    }
  }

  /**
   * 触发数据拉取
   */
  async triggerFetch() {
    if (!this.onNeedMoreData) return;

    this.isFetching = true;

    try {
      const newData = await this.onNeedMoreData();
      
      if (newData && newData.length > 0) {
        this.push(newData);
      } else {
        // 没有更多数据了
        this.hasMore = false;
        console.log('[DataBuffer] 没有更多数据');
      }
    } catch (error) {
      console.error('[DataBuffer] 数据拉取失败:', error);
    } finally {
      this.isFetching = false;
    }
  }

  /**
   * 查看下一个数据点(不消费)
   * @returns {Object|null}
   */
  peek() {
    return this.buffer.length > 0 ? this.buffer[0] : null;
  }

  /**
   * 获取缓冲区大小
   * @returns {number}
   */
  size() {
    return this.buffer.length;
  }

  /**
   * 获取统计信息
   * @returns {Object}
   */
  getStats() {
    return {
      buffered: this.buffer.length,
      totalReceived: this.totalReceived,
      totalConsumed: this.totalConsumed,
      remaining: this.totalReceived - this.totalConsumed,
      waterMarkRatio: this.buffer.length / this.bufferSize,
      hasMore: this.hasMore,
      isFetching: this.isFetching
    };
  }

  /**
   * 重置缓冲区
   */
  reset() {
    this.buffer = [];
    this.totalReceived = 0;
    this.totalConsumed = 0;
    this.isFetching = false;
    this.hasMore = true;
  }

  /**
   * 设置是否还有更多数据
   */
  setHasMore(hasMore) {
    this.hasMore = hasMore;
  }
}
