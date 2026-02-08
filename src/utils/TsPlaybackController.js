/**
 * 基于数据时间戳(ts)的回放控制器
 *
 * 核心思路(虚拟时钟):
 * - requestAnimationFrame提供真实时间增量dt(性能时间)
 * - 本控制器维护一个"虚拟数据时间" virtualTs
 * - 每帧 virtualTs += dt * playbackRate
 * - TrajectoryManager 根据 virtualTs 决定应该消费/绘制哪些 ts <= virtualTs 的点
 *
 * 大时间断层处理(可配置):
 * - 当相邻点 ts 间隔过大(> gapJumpThresholdMs)时
 * - 为了避免等待很久，若 virtualTs 还没追上 nextTs，则直接把 virtualTs 跳到 nextTs
 */

export class TsPlaybackController {
	constructor(options = {}) {
		this.playbackRate = options.playbackRate || 1;
		this.gapJumpThresholdMs = options.gapJumpThresholdMs ?? 10 * 1000;

		this.onFrame = options.onFrame || null;
		this.getNextTs = options.getNextTs || null;

		this.isPlaying = false;
		this.isPaused = false;
		this.animationId = null;

		this.lastFrameTime = 0;
		this.virtualTs = null;

		// lastConsumedTs 由上层在"成功消费一个点"后回写，用于判断相邻点是否存在大时间断层
		// （以及断层跳过时作为参照基准）。
		this.lastConsumedTs = null;
	}

	start() {
		if (this.isPlaying) return;

		this.isPlaying = true;
		this.isPaused = false;
		this.lastFrameTime = performance.now();

		const nextTs = this.getNextTs ? this.getNextTs() : null;
		this.virtualTs = typeof nextTs === 'number' ? nextTs : null;

		this.animate();
	}

	animate = () => {
		if (!this.isPlaying || this.isPaused) {
			return;
		}

		this.animationId = requestAnimationFrame(this.animate);

		const currentTime = performance.now();
		const deltaTime = currentTime - this.lastFrameTime;
		this.lastFrameTime = currentTime;

		if (this.virtualTs == null) {
			const nextTs = this.getNextTs ? this.getNextTs() : null;
			if (typeof nextTs === 'number') {
				this.virtualTs = nextTs;
			}
		}

		if (this.virtualTs != null) {
			this.virtualTs += deltaTime * this.playbackRate;

			const nextTs = this.getNextTs ? this.getNextTs() : null;
			if (
				this.lastConsumedTs != null &&
				typeof nextTs === 'number' &&
				nextTs - this.lastConsumedTs > this.gapJumpThresholdMs &&
				this.virtualTs < nextTs
			) {
				// 大时间断层：为了避免"等很久"，直接把虚拟时钟跳到下一个点的ts。
				// 断层阈值 gapJumpThresholdMs 可配置。
				this.virtualTs = nextTs;
			}

			if (this.onFrame) {
				this.onFrame(this.virtualTs);
			}
		}
	}

	pause() {
		this.isPaused = true;
	}

	resume() {
		if (!this.isPlaying) return;

		this.isPaused = false;
		this.lastFrameTime = performance.now();
		this.animate();
	}

	stop() {
		this.isPlaying = false;
		this.isPaused = false;

		if (this.animationId) {
			cancelAnimationFrame(this.animationId);
			this.animationId = null;
		}
	}

	reset() {
		this.stop();
		this.lastFrameTime = 0;
		this.virtualTs = null;
		this.lastConsumedTs = null;
	}

	setPlaybackRate(playbackRate) {
		this.playbackRate = playbackRate;
	}

	setGapJumpThresholdMs(gapJumpThresholdMs) {
		this.gapJumpThresholdMs = gapJumpThresholdMs;
	}

	setLastConsumedTs(ts) {
		this.lastConsumedTs = ts;
		if (this.virtualTs == null) {
			this.virtualTs = ts;
		}
	}

	getStats() {
		return {
			isPlaying: this.isPlaying,
			isPaused: this.isPaused,
			virtualTs: this.virtualTs,
			playbackRate: this.playbackRate,
			gapJumpThresholdMs: this.gapJumpThresholdMs,
			lastConsumedTs: this.lastConsumedTs
		};
	}
}
