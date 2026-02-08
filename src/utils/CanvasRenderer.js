/**
 * Canvas渲染器
 * 负责绘制轨迹路径和点位
 */

export class CanvasRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    
    // 绘制配置
    this.pathColor = options.pathColor || '#3b82f6'; // 路径颜色(蓝色)
    this.pathWidth = options.pathWidth || 3; // 路径宽度
    this.pointColor = options.pointColor || '#ef4444'; // 点位颜色(红色)
    this.pointRadius = options.pointRadius || 4; // 点位半径
    this.backgroundColor = options.backgroundColor || '#f8fafc'; // 背景色

    this.startPointColor = options.startPointColor || '#22c55e';
    this.ringPointColor = options.ringPointColor || '#ef4444';

    this.droneIconSrc = options.droneIconSrc || '/无人机.svg';
    this.droneIconSize = options.droneIconSize || this.pointRadius * 6;
    this.droneImg = null;
    this.droneImgLoaded = false;
    this.loadDroneIcon();
    
    // 绘制优化
    this.enableSmoothing = options.enableSmoothing !== false;
  }

  /* 异步加载图片 */
  loadDroneIcon() {
    try {
      this.droneImg = new Image();
      this.droneImg.onload = () => {
        this.droneImgLoaded = true;
      };
      this.droneImg.onerror = () => {
        this.droneImgLoaded = false;
      };
      this.droneImg.src = this.droneIconSrc;
    } catch (e) {
      this.droneImgLoaded = false;
    }
  }

  /**
   * 清空画布
   */
  clear() {
    this.ctx.fillStyle = this.backgroundColor;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * 绘制网格(用于调试)
   */
  drawGrid(gridSize = 50) {
    this.ctx.strokeStyle = '#e2e8f0';
    this.ctx.lineWidth = 1;

    // 绘制垂直线
    for (let x = 0; x <= this.canvas.width; x += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, this.canvas.height);
      this.ctx.stroke();
    }

    // 绘制水平线
    for (let y = 0; y <= this.canvas.height; y += gridSize) {
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(this.canvas.width, y);
      this.ctx.stroke();
    }
  }

  /**
   * 绘制完整轨迹路径
   * @param {Array} points - Canvas坐标点数组
   */
  drawPath(points) {
    if (!points || points.length < 2) return;

    this.ctx.strokeStyle = this.pathColor;
    this.ctx.lineWidth = this.pathWidth;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    // 启用抗锯齿
    if (this.enableSmoothing) {
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
    }

    this.ctx.beginPath();
    this.ctx.moveTo(points[0].x, points[0].y);

    // 使用二次贝塞尔曲线实现平滑连接
    for (let i = 1; i < points.length - 1; i++) {
      const xc = (points[i].x + points[i + 1].x) / 2;
      const yc = (points[i].y + points[i + 1].y) / 2;
      this.ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
    }

    // 最后一段直线
    if (points.length > 1) {
      const last = points[points.length - 1];
      this.ctx.lineTo(last.x, last.y);
    }

    this.ctx.stroke();
  }

  /**
   * 绘制轨迹点
   * @param {Array} points - Canvas坐标点数组
   * @param {number} startIndex - 开始索引
   * @param {number} endIndex - 结束索引
   */
  drawPoints(points, startIndex = 0, endIndex = points.length) {
    this.ctx.strokeStyle = this.ringPointColor;
    this.ctx.lineWidth = 2;

    for (let i = startIndex; i < Math.min(endIndex, points.length); i++) {
      const point = points[i];

      this.ctx.beginPath();
      this.ctx.arc(point.x, point.y, this.pointRadius, 0, Math.PI * 2);
      this.ctx.stroke();
    }
  }

  drawStartPoint(point) {
    if (!point) return;

    this.ctx.fillStyle = this.startPointColor;
    this.ctx.beginPath();
    this.ctx.arc(point.x, point.y, this.pointRadius + 1, 0, Math.PI * 2);
    this.ctx.fill();
  }

  /**
   * 绘制当前进度点(高亮显示)
   * @param {Object} point - 当前点
   */
  drawCurrentPoint(point) {
    if (!point) return;

    if (this.droneImg && this.droneImgLoaded) {
      const size = this.droneIconSize;
      const half = size / 2;
      this.ctx.drawImage(this.droneImg, point.x - half, point.y - half, size, size);
      return;
    }

    // 绘制外圈(发光效果)
    this.ctx.fillStyle = 'rgba(239, 68, 68, 0.3)';
    this.ctx.beginPath();
    this.ctx.arc(point.x, point.y, this.pointRadius * 2, 0, Math.PI * 2);
    this.ctx.fill();

    // 绘制内圈
    this.ctx.fillStyle = '#ef4444';
    this.ctx.beginPath();
    this.ctx.arc(point.x, point.y, this.pointRadius, 0, Math.PI * 2);
    this.ctx.fill();
  }

  /**
   * 完整渲染场景
   * @param {Array} allPoints - 所有点(用于绘制完整路径)
   * @param {number} drawnIndex - 已绘制到的索引
   * @param {Object} debugStats - 调试统计信息
   */
  render(allPoints, drawnIndex, debugStats) {
    // 清空画布
    this.clear();

    if (!allPoints || allPoints.length === 0) {
      if (debugStats) {
        this.drawDebugInfo(debugStats);
      }
      return;
    }

    // 绘制已经走过的路径
    if (drawnIndex > 0) {
      const drawnPoints = allPoints.slice(0, drawnIndex + 1);
      this.drawPath(drawnPoints);
      
      // 绘制路径上的点
			if (drawnPoints.length > 2) {
				this.drawPoints(drawnPoints, 1, drawnPoints.length - 1);
			}
			// 绘制调试信息
			if (debugStats) {
				this.drawDebugInfo(debugStats);
			}

    }

		if (drawnIndex >= 0 && allPoints.length > 0) {
			this.drawStartPoint(allPoints[0]);
		}

    // 绘制当前位置(高亮)
    if (drawnIndex >= 0 && drawnIndex < allPoints.length) {
      this.drawCurrentPoint(allPoints[drawnIndex]);
    }

    if (debugStats && drawnIndex <= 0) {
      this.drawDebugInfo(debugStats);
    }
  }

  /**
   * 绘制调试信息
   * @param {Object} stats - 统计信息
   */
  drawDebugInfo(stats) {
    // stats 支持字段（由 TrajectoryManager 传入）：
    // - fps/drawn/buffered/total: 基础统计
    // - mode: points/ts
    // - virtualTs/nextTs: ts模式排查用（可选）
    this.ctx.fillStyle = '#1e293b';
    this.ctx.font = '14px monospace';
    
    const lines = [
      `FPS: ${stats.fps || 0}`,
      `绘制点数: ${stats.drawn || 0}`,
      `缓冲区: ${stats.buffered || 0}`,
      `总数据: ${stats.total || 0}`
    ];

		if (stats.mode) {
			lines.push(`Mode: ${stats.mode}`);
		}
		if (typeof stats.virtualTs === 'number') {
			lines.push(`virtualTs: ${Math.floor(stats.virtualTs)}`);
		}
		if (typeof stats.nextTs === 'number') {
			lines.push(`nextTs: ${Math.floor(stats.nextTs)}`);
		}

    lines.forEach((line, i) => {
      this.ctx.fillText(line, 10, 20 + i * 20);
    });
  }

  /**
   * 调整画布大小
   */
  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
  }
}
