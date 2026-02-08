import React, { useRef, useEffect, useState } from 'react';
import { TrajectoryManager } from '../utils/TrajectoryManager';
import { DataMocker } from '../utils/DataMocker';
import './TrajectoryCanvas.css';

/**
 * 轨迹Canvas组件
 * React层面的主要组件,负责UI和用户交互
 */
const TrajectoryCanvas = () => {
  const canvasRef = useRef(null);
  const managerRef = useRef(null);
  const mockerRef = useRef(null);
  const instanceIdRef = useRef(Math.random().toString(16).slice(2));
  // 统计信息状态
  const [stats, setStats] = useState({
    drawnPoints: 0,
    totalPoints: 0,
    bufferedPoints: 0,
    totalReceived: 0,
    fps: 0,
    isPlaying: false,
    hasMore: true,
    isFetching: false
  });

  // 控制状态
  const [speed, setSpeed] = useState(10);
  const [isPaused, setIsPaused] = useState(false);
	const [playbackMode, setPlaybackMode] = useState('points');
	const [activeTab, setActiveTab] = useState('main');
	const [playbackRate, setPlaybackRate] = useState(1);
	// playbackMode:
	// - points: 按"点速(点/秒)"匀速回放（由 AnimationController 驱动）
	// - ts: 按"数据时间轴"回放（由 TsPlaybackController 的虚拟时钟驱动，倍速控制 playbackRate）

  /**
   * 初始化Canvas和TrajectoryManager
   */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // 设置Canvas大小
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    // 初始化数据模拟器
    mockerRef.current = new DataMocker();

    // 初始化轨迹管理器
    managerRef.current = new TrajectoryManager(canvas, {
      pointsPerSecond: speed,
      onNeedMoreData: async () => {
        // 模拟网络延迟
        await new Promise(resolve => setTimeout(resolve, 500));

        // 获取下一页数据
        const data = mockerRef.current.generatePage();
        console.log('[TrajectoryCanvas] 拉取新数据:', data?.length || 0);
        return data;
      },
      onStatsUpdate: (newStats) => {
        setStats(newStats);
      }
    });

		managerRef.current.setPlaybackMode(playbackMode);
		managerRef.current.setPlaybackRate(playbackRate);

    // 初始化第一批数据
    const initData = async () => {
      const firstPage = mockerRef.current.generatePage();
      await managerRef.current.initialize(firstPage);
    };

    initData();

    // 清理函数
    return () => {
      if (managerRef.current) {
        managerRef.current.stop();
      }
    };
  }, []);

  /**
   * 播放控制
   */
  const handlePlay = () => {
    if (managerRef.current) {
      setIsPaused(false);
      managerRef.current.play();
    }
  };

  const handlePause = () => {
    if (managerRef.current) {
      setIsPaused(true);
      managerRef.current.pause();
    }
  };

  const handleResume = () => {
    if (managerRef.current) {
      setIsPaused(false);
      managerRef.current.resume();
    }
  };

  const handlePauseOrResume = () => {
    if (!stats.isPlaying) return;
    if (isPaused) {
      handleResume();
    } else {
      handlePause();
    }
  };

  const handleReset = () => {
    if (managerRef.current && mockerRef.current) {
      managerRef.current.reset();
      /* 重置数据模拟器 */
      mockerRef.current.reset();
      

      // 重新初始化
      const firstPage = mockerRef.current.generatePage();
      managerRef.current.initialize(firstPage);
			managerRef.current.setPlaybackMode(playbackMode);
			managerRef.current.setPlaybackRate(playbackRate);
      setIsPaused(false);
      setStats({
        isPlaying:false,

      })
    }
  };

	const handleTogglePlaybackMode = () => {
		if (!managerRef.current) return;
		// 播放中切换会涉及进度对齐/状态重置，容易产生歧义；这里简单约束为"停止后才能切换"。
		if (stats.isPlaying) return;

		const nextMode = playbackMode === 'points' ? 'ts' : 'points';
		setPlaybackMode(nextMode);
		managerRef.current.setPlaybackMode(nextMode);
	};

  /**
   * 速度控制
   */
  const handleSpeedChange = (e) => {
    const newSpeed = parseInt(e.target.value);
    setSpeed(newSpeed);
    if (managerRef.current) {
      managerRef.current.setSpeed(newSpeed);
    }
  };

	const handlePlaybackRateChange = (e) => {
		// playbackRate 仅在 ts 模式下生效（虚拟时钟推进倍速）
		const newRate = parseFloat(e.target.value);
		setPlaybackRate(newRate);
		if (managerRef.current) {
			managerRef.current.setPlaybackRate(newRate);
		}
	};

  /**
   * 计算百分比
   */
  const getProgress = () => {
    if (stats.totalReceived === 0) return 0;
    return ((stats.drawnPoints / stats.totalReceived) * 100).toFixed(1);
  };

  const getBufferProgress = () => {
    if (stats.bufferedPoints === 0) return 0;
    return ((stats.bufferedPoints / 200) * 100).toFixed(1);
  };

  return (
    <div className="trajectory-container">
      <div className="canvas-wrapper">
        <canvas ref={canvasRef} className="trajectory-canvas" />
      </div>

      <div className="control-panel">
			<div className="control-section">
				<div className="button-group">
					<button onClick={() => setActiveTab('main')} disabled={activeTab === 'main'}>
						控制/统计
					</button>
					<button onClick={() => setActiveTab('debug')} disabled={activeTab === 'debug'}>
						排查
					</button>
				</div>
			</div>

			{activeTab === 'main' ? (
        <>
        <div className="control-section">
          <h3>播放控制</h3>
          <div className="button-group">
            <button onClick={handlePlay} disabled={stats.isPlaying}>
              ▶ 开始
            </button>
            <button onClick={handlePauseOrResume} disabled={!stats.isPlaying}>
              {isPaused ? '▶ 继续' : '⏸ 暂停'}
            </button>
            <button onClick={handleReset}>
              ↻ 重置
            </button>
				<button onClick={handleTogglePlaybackMode} disabled={stats.isPlaying}>
					模式: {playbackMode === 'points' ? '点速' : '时间轴'}
				</button>
          </div>
        </div>

        <div className="control-section">
          <h3>速度控制</h3>
          <div className="speed-control">
					{playbackMode === 'points' ? (
						<>
							<label>
								点速: {speed} 点/秒
							</label>
							<input
								type="range"
								min="1"
								max="50"
								value={speed}
								onChange={handleSpeedChange}
							/>
						</>
					) : (
						<>
							<label>
								倍速: {playbackRate}x
							</label>
							<input
								type="range"
								min="0.25"
								max="200"
								step="1"
								value={playbackRate}
								onChange={handlePlaybackRateChange}
							/>
						</>
					)}
          </div>
        </div>

        <div className="stats-section">
          <h3>统计信息</h3>
          <div className="stat-item">
            <span className="stat-label">实例ID:</span>
            <span className="stat-value">{instanceIdRef.current}</span>
          </div>
          <div className="stat-item">
            <span className="stat-label">绘制进度:</span>
            <span className="stat-value">
              {stats.drawnPoints} / {stats.totalReceived} ({getProgress()}%)
            </span>
          </div>

          <div className="stat-item">
            <span className="stat-label">已绘制点数:</span>
            <span className="stat-value highlight">{stats.drawnPoints}</span>
          </div>

          <div className="stat-item">
            <span className="stat-label">缓冲区剩余:</span>
            <span className="stat-value">{stats.bufferedPoints} 点</span>
          </div>

          <div className="stat-item">
            <span className="stat-label">缓冲区水位:</span>
            <span className="stat-value">{getBufferProgress()}%</span>
          </div>

          <div className="stat-item">
            <span className="stat-label">总接收数据:</span>
            <span className="stat-value">{stats.totalReceived}</span>
          </div>

          <div className="stat-item">
            <span className="stat-label">FPS:</span>
            <span className="stat-value">{stats.fps}</span>
          </div>

          <div className="stat-item">
            <span className="stat-label">状态:</span>
            <span className="stat-value">
              {stats.isPlaying ? '🟢 播放中' : '⏸ 已暂停'}
            </span>
          </div>

          <div className="stat-item">
            <span className="stat-label">数据拉取:</span>
            <span className="stat-value">
              {stats.isFetching ? '🔄 拉取中...' : stats.hasMore ? '✓ 待命' : '✓ 完成'}
            </span>
          </div>
        </div>

        <div className="info-section">
          <h3>说明</h3>
          <ul>
            <li>🔵 蓝色线条: 轨迹路径</li>
            <li>🔴 红色点: 轨迹点位</li>
            <li>💡 缓冲区低于20%时自动拉取数据</li>
            <li>⚡ 使用requestAnimationFrame确保60fps</li>
          </ul>
        </div>
			</>
			) : (
				<div className="stats-section">
					<h3>排查信息</h3>
					<div className="stat-item">
						<span className="stat-label">播放模式:</span>
						<span className="stat-value">{stats?.debug?.playbackMode || '-'}</span>
					</div>
					<div className="stat-item">
						<span className="stat-label">nextTs:</span>
						<span className="stat-value">{stats?.debug?.nextTs ?? '-'}</span>
					</div>

					{stats?.debug?.playbackMode === 'ts' ? (
						<>
							<div className="stat-item">
								<span className="stat-label">virtualTs:</span>
								<span className="stat-value">{stats?.debug?.ts?.virtualTs ?? '-'}</span>
							</div>
							<div className="stat-item">
								<span className="stat-label">playbackRate:</span>
								<span className="stat-value">{stats?.debug?.ts?.playbackRate ?? '-'}</span>
							</div>
							<div className="stat-item">
								<span className="stat-label">gapJumpThresholdMs:</span>
								<span className="stat-value">{stats?.debug?.ts?.gapJumpThresholdMs ?? '-'}</span>
							</div>
							<div className="stat-item">
								<span className="stat-label">lastConsumedTs:</span>
								<span className="stat-value">{stats?.debug?.ts?.lastConsumedTs ?? '-'}</span>
							</div>
						</>
					) : (
						<>
							<div className="stat-item">
								<span className="stat-label">pointsPerSecond:</span>
								<span className="stat-value">{stats?.debug?.points?.pointsPerSecond ?? '-'}</span>
							</div>
							<div className="stat-item">
								<span className="stat-label">currentProgress:</span>
								<span className="stat-value">{stats?.debug?.points?.currentProgress ?? '-'}</span>
							</div>
						</>
					)}
				</div>
			)}
      </div>
    </div>
  );
};

export default TrajectoryCanvas;
