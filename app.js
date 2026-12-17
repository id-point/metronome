/**
 * js/app.js
 * 状態管理・UI制御
 */

(() => {
  const BPM_MIN = 20, BPM_MAX = 300;
  const BEATS_MIN = 1, BEATS_MAX = 16;
  const DENOMS  = [2, 4, 8, 16];
  const SUBDIVS = [[1, 'なし'], [2, '2分割'], [3, '3連'], [4, '4分割']];
  const PRESETS = [[2, 4], [3, 4], [4, 4], [5, 4], [6, 8], [7, 8]];
  const STORAGE_KEY = 'metronome_settings';

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const $ = id => document.getElementById(id);

  function loadState() {
    const s = { bpm: 120, beats: 4, denom: 4, subdiv: 1, accents: [true], volume: 0.7 };
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw) {
        s.bpm    = clamp(Math.round(+raw.bpm) || s.bpm, BPM_MIN, BPM_MAX);
        s.beats  = clamp(Math.round(+raw.beats) || s.beats, BEATS_MIN, BEATS_MAX);
        s.denom  = DENOMS.includes(raw.denom) ? raw.denom : s.denom;
        s.subdiv = [1, 2, 3, 4].includes(raw.subdiv) ? raw.subdiv : s.subdiv;
        s.volume = isFinite(+raw.volume) ? clamp(+raw.volume, 0, 1) : s.volume;
        if (Array.isArray(raw.accents)) s.accents = raw.accents;
      }
    } catch (e) { /* 壊れた保存データは無視 */ }
    s.accents = Array.from({ length: s.beats }, (_, i) => !!s.accents[i]);
    return s;
  }

  class App {
    constructor() {
      this.s      = loadState();
      this.engine = new MetronomeEngine();
      this.dial   = new Dial($('dial'));
      this.raf    = 0;
      this._loop  = () => this.loop();

      this.dial.onTickClick = i => this.toggleAccent(i);

      this.buildStaticUI();
      this.bind();
      this.pushToEngine();
      this.dial.build(this.s.beats, this.s.subdiv, this.s.accents);
      this.render();
    }

    // ── 固定UIの生成 ───────────────────────────────
    buildStaticUI() {
      const denom = $('denomSeg');
      DENOMS.forEach(d => {
        const b = document.createElement('button');
        b.className = 'btn'; b.textContent = d; b.dataset.v = d;
        b.onclick = () => this.setDenom(d);
        denom.appendChild(b);
      });

      const sub = $('subdivSeg');
      SUBDIVS.forEach(([n, label]) => {
        const b = document.createElement('button');
        b.className = 'btn'; b.textContent = label; b.dataset.v = n;
        b.onclick = () => this.setSubdiv(n);
        sub.appendChild(b);
      });

      const chips = $('presets');
      PRESETS.forEach(([bt, d]) => {
        const b = document.createElement('button');
        b.className = 'btn chip'; b.textContent = `${bt}/${d}`;
        b.dataset.b = bt; b.dataset.d = d;
        b.onclick = () => this.applyPreset(bt, d);
        chips.appendChild(b);
      });
    }

    bind() {
      $('btnStart').onclick = () => this.toggle();

      document.querySelectorAll('[data-bpm]').forEach(b => {
        b.onclick = () => this.setBpm(this.s.bpm + +b.dataset.bpm);
      });
      $('bpmInput').onchange = e => this.setBpm(+e.target.value);
      $('bpmRange').oninput  = e => this.setBpm(+e.target.value);

      $('beatsMinus').onclick = () => this.setBeats(this.s.beats - 1);
      $('beatsPlus').onclick  = () => this.setBeats(this.s.beats + 1);

      $('volume').oninput = e => {
        this.s.volume = clamp(+e.target.value, 0, 1);
        this.engine.volume = this.s.volume;
        this.save();
      };

      document.addEventListener('keydown', e => {
        const t = e.target;
        const typing = t instanceof HTMLInputElement && (t.type === 'number' || t.type === 'text');
        const onRange = t instanceof HTMLInputElement && t.type === 'range';

        if (e.code === 'Space') {
          if (typing) return;
          e.preventDefault();
          if (!e.repeat) this.toggle();
          return;
        }
        if (typing || onRange) return;
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
          this.setBpm(this.s.bpm + step);
        }
      });
      // フォーカス中のボタンがSpaceで二重に反応しないように
      document.addEventListener('keyup', e => {
        const t = e.target;
        const typing = t instanceof HTMLInputElement && t.type === 'number';
        if (e.code === 'Space' && !typing) e.preventDefault();
      });
    }

    // ── 状態変更 ───────────────────────────────────
    setBpm(v) {
      this.s.bpm = clamp(Math.round(v) || this.s.bpm, BPM_MIN, BPM_MAX);
      this.engine.bpm = this.s.bpm;
      this.save(); this.render();
    }

    setBeats(n) {
      n = clamp(n, BEATS_MIN, BEATS_MAX);
      if (n === this.s.beats) return;
      this.s.beats = n;
      this.s.accents = Array.from({ length: n }, (_, i) => !!this.s.accents[i]);
      this.afterMeterChange();
    }

    setDenom(d) {
      this.s.denom = d;
      this.save(); this.render();
    }

    setSubdiv(n) {
      this.s.subdiv = n;
      this.afterMeterChange();
    }

    applyPreset(b, d) {
      this.s.beats = b;
      this.s.denom = d;
      this.s.accents = Array.from({ length: b }, (_, i) => i === 0); // 頭拍のみ
      this.afterMeterChange();
    }

    toggleAccent(i) {
      this.s.accents[i] = !this.s.accents[i];
      this.dial.setAccent(i, this.s.accents[i]);
      this.save(); this.render();
    }

    afterMeterChange() {
      this.pushToEngine();
      this.dial.build(this.s.beats, this.s.subdiv, this.s.accents);
      this.save(); this.render();
    }

    pushToEngine() {
      const e = this.engine, s = this.s;
      e.bpm = s.bpm; e.beats = s.beats; e.subdiv = s.subdiv;
      e.accents = s.accents; e.volume = s.volume;
    }

    save() {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.s)); } catch (e) {}
    }

    // ── 表示更新 ───────────────────────────────────
    render() {
      const s = this.s;
      $('bpmInput').value = s.bpm;
      $('bpmRange').value = s.bpm;
      $('beatsVal').textContent = s.beats;
      $('volume').value = s.volume;

      $('denomSeg').querySelectorAll('.btn').forEach(b =>
        b.classList.toggle('active', +b.dataset.v === s.denom));
      $('subdivSeg').querySelectorAll('.btn').forEach(b =>
        b.classList.toggle('active', +b.dataset.v === s.subdiv));
      $('presets').querySelectorAll('.btn').forEach(b =>
        b.classList.toggle('active', +b.dataset.b === s.beats && +b.dataset.d === s.denom));

      const row = $('accentRow');
      row.replaceChildren();
      s.accents.forEach((on, i) => {
        const b = document.createElement('button');
        b.className = 'beat-btn' + (on ? ' on' : '');
        b.textContent = i + 1;
        b.onclick = () => this.toggleAccent(i);
        row.appendChild(b);
      });

      const sub = `${s.bpm} BPM`;
      if (this.engine.running) this.dial.setCenter(this.dial._main, sub);
      else this.dial.setCenter(`${s.beats}/${s.denom}`, sub);
    }

    // ── 再生制御 ───────────────────────────────────
    toggle() {
      if (this.engine.running) this.stop();
      else this.start();
    }

    async start() {
      if (this.engine.running) return;
      try {
        await this.engine.start();
      } catch (e) {
        console.error('AudioContextを開始できませんでした', e);
        return;
      }
      $('btnStart').textContent = '■ Stop';
      $('btnStart').classList.add('running');
      this.loop();
    }

    stop() {
      this.engine.stop();
      cancelAnimationFrame(this.raf);
      this.dial.setProgress(0);
      this.dial.setFlash(-1);
      $('btnStart').textContent = '▶ Start';
      $('btnStart').classList.remove('running');
      this.render();
    }

    loop() {
      if (!this.engine.running) return;
      const ph = this.engine.getPlayhead();
      if (ph) {
        this.dial.setProgress(ph.position);
        this.dial.setCenter(String(ph.note.beat + 1), `${this.s.bpm} BPM`);
        // 拍の頭では目盛りを一瞬光らせる
        this.dial.setFlash(ph.note.sub === 0 && ph.elapsed < 0.11 ? ph.note.beat : -1);
      } else {
        this.dial.setProgress(0);
        this.dial.setFlash(-1);
      }
      this.raf = requestAnimationFrame(this._loop);
    }
  }

  window.addEventListener('DOMContentLoaded', () => { window.app = new App(); });
})();
