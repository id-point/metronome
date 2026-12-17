/**
 * js/dial.js
 * 円形ダイヤルの描画（SVG）
 *  - 円周上の目盛り = 拍
 *  - 太い円弧 = 小節内の進行（12時から時計回り）
 */

class Dial {
  constructor(svg) {
    this.svg = svg;
    this.NS  = 'http://www.w3.org/2000/svg';
    this.C   = 200;   // 中心
    this.R   = 132;   // 円の半径
    this.onTickClick = null;

    this.ticks     = [];
    this.flashIdx  = -1;
    this._main     = '';
    this._sub      = '';

    this._init();
  }

  _el(name, attrs = {}, parent = this.svg) {
    const el = document.createElementNS(this.NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  }

  _init() {
    const { C, R } = this;
    this._el('circle', { cx: C, cy: C, r: R, class: 'dial-track' });
    this.arc = this._el('circle', {
      cx: C, cy: C, r: R, class: 'dial-arc',
      pathLength: 1000, transform: `rotate(-90 ${C} ${C})`,
    });
    this.subG   = this._el('g');
    this.tickG  = this._el('g');
    this.labelG = this._el('g');
    this.centerMain = this._el('text', { x: C, y: C - 6,  class: 'dial-main' });
    this.centerSub  = this._el('text', { x: C, y: C + 52, class: 'dial-sub' });
    this.setProgress(0);
  }

  // 拍数・分割数が変わったときに作り直す
  build(beats, subdiv, accents) {
    const { C, R } = this;
    this.tickG.replaceChildren();
    this.subG.replaceChildren();
    this.labelG.replaceChildren();
    this.ticks    = [];
    this.flashIdx = -1;

    for (let i = 0; i < beats; i++) {
      const a = (i / beats) * Math.PI * 2 - Math.PI / 2;

      // 分割クリックの小さい目盛り
      for (let j = 1; j < subdiv; j++) {
        const sa = ((i + j / subdiv) / beats) * Math.PI * 2 - Math.PI / 2;
        this._el('line', {
          class: 'sub-tick',
          x1: C + Math.cos(sa) * (R - 7), y1: C + Math.sin(sa) * (R - 7),
          x2: C + Math.cos(sa) * (R + 7), y2: C + Math.sin(sa) * (R + 7),
        }, this.subG);
      }

      // 拍の目盛り（クリックでアクセント切替）
      const g    = this._el('g', { class: 'tick-g' }, this.tickG);
      const hit  = this._el('line', { class: 'tick-hit' }, g);
      const line = this._el('line', { class: 'tick' }, g);
      g.addEventListener('click', () => { if (this.onTickClick) this.onTickClick(i); });
      this.ticks.push({ a, line, hit });
      this.setAccent(i, !!accents[i]);

      // 拍番号
      const label = this._el('text', {
        class: 'beat-label',
        x: C + Math.cos(a) * (R + 50),
        y: C + Math.sin(a) * (R + 50),
      }, this.labelG);
      label.textContent = i + 1;
    }
  }

  setAccent(i, on) {
    const t = this.ticks[i];
    if (!t) return;
    const { C, R } = this;
    const half = on ? 30 : 20;
    const cos = Math.cos(t.a), sin = Math.sin(t.a);
    const set = (el, h) => {
      el.setAttribute('x1', C + cos * (R - h));
      el.setAttribute('y1', C + sin * (R - h));
      el.setAttribute('x2', C + cos * (R + h));
      el.setAttribute('y2', C + sin * (R + h));
    };
    set(t.line, half);
    set(t.hit, 34);
    t.line.classList.toggle('accent', on);
  }

  // p: 0〜1（12時から時計回り）
  setProgress(p) {
    this.arc.style.strokeDasharray = `${(p * 1000).toFixed(2)} 2000`;
  }

  setFlash(idx) {
    if (idx === this.flashIdx) return;
    if (this.ticks[this.flashIdx]) this.ticks[this.flashIdx].line.classList.remove('flash');
    if (this.ticks[idx])           this.ticks[idx].line.classList.add('flash');
    this.flashIdx = idx;
  }

  setCenter(main, sub) {
    if (main !== this._main) { this.centerMain.textContent = main; this._main = main; }
    if (sub  !== this._sub)  { this.centerSub.textContent  = sub;  this._sub  = sub;  }
  }
}

window.Dial = Dial;
