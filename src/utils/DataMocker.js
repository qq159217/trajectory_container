/**
 * 数据模拟工具
 * 模拟分页推送的轨迹数据
 */

export class DataMocker {
  constructor() {
    this.pageSize = 50; // 每页数据量
    this.currentPage = 0;
    this.totalPages = 20; // 总页数
    
    // 模拟一个真实的轨迹路径(北京市区)
    this.startLat = 39.9042;
    this.startLng = 116.4074;

		// ts 从固定时间开始，方便测试历史回放
		this.startTs = new Date('2025-01-01T00:00:00.000Z').getTime();
		this.currentTs = this.startTs;

		this.currentLat = this.startLat;
		this.currentLng = this.startLng;
  }

  /**
   * 生成单页数据
   * @returns {Array} 包含经纬度和时间戳的数据点数组
   */
  generatePage() {
    if (this.currentPage >= this.totalPages) {
      return null; // 没有更多数据
    }

    const data = [];
		// baseTime 不再使用，改为 currentTs 按 [1s,5s] 随机间隔递增

    for (let i = 0; i < this.pageSize; i++) {
      const index = this.currentPage * this.pageSize + i;
      
      // 生成模拟的轨迹路径(正弦波动 + 线性移动)
			let lat;
			let lng;
			if (index < 100) {
				const t = index * (Math.PI * 2 / 99);
				lat = this.startLat + Math.sin(t) * 0.001;
				lng = this.startLng + Math.cos(t) * 0.0012;
			} else {
				const t1 = (index - 100) * 0.11;
				const t2 = (index - 100) * 0.07;
				lat = this.startLat + Math.sin(t1) * 0.001;
				lng = this.startLng + Math.cos(t2) * 0.0012 + Math.sin(t1 * 0.5) * 0.0002;
			}
			// 每个点的时间间隔：1s-5s 不等(严格递增)
			const stepMs = (1 + Math.floor(Math.random() * 5)) * 1000;
			this.currentTs += stepMs;
			const ts = this.currentTs;

      data.push({
        lat,
        lng,
        ts
      });
    }

    this.currentPage++;
    return data;
  }

  /**
   * 重置到第一页
   */
  reset() {
    this.currentPage = 0;
		this.currentLat = this.startLat;
		this.currentLng = this.startLng;
		this.currentTs = this.startTs;
  }

  /**
   * 获取总数据量
   */
  getTotalCount() {
    return this.totalPages * this.pageSize;
  }

  /**
   * 检查是否还有更多数据
   */
  hasMore() {
    return this.currentPage < this.totalPages;
  }
}
