/**
 * js/audio.js
 * メトロノームの音とスケジューリング（Web Audio API）
 *
 * setIntervalの揺れを避けるため「先読みスケジューリング」方式：
 * 25msごとに、0.15秒先までの音をAudioContextの時刻で予約する。
 * タイマーはWeb Worker経由（バックグラウンドタブでの間引き対策）。
 */

class MetronomeEngine {
  constructor() {
    this.ctx     = null;
    this.bpm     = 120;
    this.beats   = 4;
    this.subdiv  = 1;          // 1拍の分割数（1=なし, 2, 3, 4）
    this.accents = [true];     // 拍ごとのアクセントON/OFF
    this.volume  = 0.7;
    this.running = false;

    this.queue   = [];         // 予約済みノート（描画用）
    this._beat = 0;
    this._sub  = 0;
    this._next = 0;            // 次のノートの再生時刻
    this._starting = false;

    this._worker    = null;
    this._workerUrl = null;
    this._timer     = null;

    this.INTERVAL = 25;        // ms
    this.AHEAD    = 0.15;      // 秒
  }

  async start() {
    if (this.running || this._starting) return;
    this._starting = true;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      }
      await this.ctx.resume();
      this._beat = 0;
      this._sub  = 0;
      this._next = this.ctx.currentTime + 0.08;
      this.queue = [];
      this.running = true;
      this._startTimer();
      this._pump();
    } finally {
      this._starting = false;
    }
  }

  stop() {
    this.running = false;
    this._stopTimer();
    this.queue = [];
  }

  // ── タイマー ──────────────────────────────────────
  _startTimer() {
    try {
      const src = 'let id=null;onmessage=e=>{clearInterval(id);' +
                  "if(e.data==='start'){id=setInterval(()=>postMessage(0)," + this.INTERVAL + ')}}';
      this._workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this._worker = new Worker(this._workerUrl);
      this._worker.onmessage = () => this._pump();
      this._worker.postMessage('start');
    } catch (e) {
      this._worker = null;
      this._timer  = setInterval(() => this._pump(), this.INTERVAL);
    }
  }

  _stopTimer() {
    if (this._worker) {
      this._worker.postMessage('stop');
      this._worker.terminate();
      this._worker = null;
    }
    if (this._workerUrl) {
      URL.revokeObjectURL(this._workerUrl);
      this._workerUrl = null;
    }
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  // ── スケジューラ ──────────────────────────────────
  _pump() {
    if (!this.running) return;
    const limit = this.ctx.currentTime + this.AHEAD;

    while (this._next < limit) {
      // 実行中に拍子・分割が変わっても範囲外にならないように
      if (this._beat >= this.beats)  this._beat = 0;
      if (this._sub  >= this.subdiv) this._sub  = 0;

      const interval = 60 / this.bpm / this.subdiv;
      this._play(this._beat, this._sub, this._next);
      this.queue.push({
        time: this._next, beat: this._beat, sub: this._sub,
        subdiv: this.subdiv, beats: this.beats, interval,
      });
      if (this.queue.length > 200) this.queue.shift();

      this._next += interval;
      this._sub++;
      if (this._sub >= this.subdiv) {
        this._sub  = 0;
        this._beat = (this._beat + 1) % this.beats;
      }
    }
  }

  _play(beat, sub, time) {
    const ctx    = this.ctx;
    const isBeat = sub === 0;
    const accent = isBeat && !!this.accents[beat];

    const freq  = accent ? 1568 : isBeat ? 1046 : 784;
    const level = (accent ? 1 : isBeat ? 0.7 : 0.35) * this.volume;

    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(level, 0.0002), time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.09);
  }

  // ── 描画用：今どこを再生しているか ────────────────
  getPlayhead() {
    if (!this.running) return null;
    const t = this.ctx.currentTime - (this.ctx.outputLatency || 0);

    // 過去のノートを捨てる（直近の1つだけ残す）
    while (this.queue.length > 1 && this.queue[1].time <= t) this.queue.shift();

    const cur = this.queue[0];
    if (!cur || cur.time > t) return null;

    const elapsed = t - cur.time;
    const frac    = Math.min(1, Math.max(0, elapsed / cur.interval));
    return {
      note: cur,
      elapsed,
      // 1小節の中での位置 0〜1
      position: (cur.beat + (cur.sub + frac) / cur.subdiv) / cur.beats,
    };
  }
}

window.MetronomeEngine = MetronomeEngine;
