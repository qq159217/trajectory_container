/**
 * 坐标转换工具
 * 将经纬度转换为Canvas坐标
 */

export class CoordinateConverter {
	constructor(canvasWidth, canvasHeight, padding = 50) {
		this.canvasWidth = canvasWidth;
		this.canvasHeight = canvasHeight;
		this.padding = padding;

		// 边界值,会在第一次调用setBounds时设置
		this.minLat = null;
		this.maxLat = null;
		this.minLng = null;
		this.maxLng = null;
	}

	/**
	 * 设置经纬度边界
	 * @param {Array} points - 所有轨迹点
	 */
	setBounds(points) {
		if (!points || points.length === 0) return;

		this.minLat = Math.min(...points.map(p => p.lat));
		this.maxLat = Math.max(...points.map(p => p.lat));
		this.minLng = Math.min(...points.map(p => p.lng));
		this.maxLng = Math.max(...points.map(p => p.lng));

		// 添加一些边距
		const latPadding = (this.maxLat - this.minLat) * 0.1;
		const lngPadding = (this.maxLng - this.minLng) * 0.1;

		this.minLat -= latPadding;
		this.maxLat += latPadding;
		this.minLng -= lngPadding;
		this.maxLng += lngPadding;
	}

	/**
	 * 经纬度转Canvas坐标
	 * @param {number} lat - 纬度
	 * @param {number} lng - 经度
	 * @returns {Object} {x, y} Canvas坐标
	 */
	toCanvas(lat, lng) {
		if (this.minLat === null) {
			throw new Error('请先调用setBounds设置边界');
		}

		// 计算可用画布区域
		const availableWidth = this.canvasWidth - 2 * this.padding;
		const availableHeight = this.canvasHeight - 2 * this.padding;

		// 经度映射到x轴 (从左到右)
		const x = this.padding +
			((lng - this.minLng) / (this.maxLng - this.minLng)) * availableWidth;

		// 纬度映射到y轴 (纬度越大,y越小,因为Canvas的y轴向下)
		const y = this.padding +
			((this.maxLat - lat) / (this.maxLat - this.minLat)) * availableHeight;
		/*边界粗算,防止跑到界外去*/
		const safeX = Math.max(this.padding, Math.min(this.canvasWidth - this.padding, x));
		const safeY = Math.max(this.padding, Math.min(this.canvasHeight - this.padding, y));

		return {x: safeX, y: safeY};
	}

	/**
	 * 批量转换
	 * @param {Array} points - 经纬度点数组
	 * @returns {Array} Canvas坐标数组
	 */
	batchToCanvas(points) {
		return points.map(p => ({
			...this.toCanvas(p.lat, p.lng),
			ts: p.ts,
			lat: p.lat,
			lng: p.lng
		}));
	}
}
