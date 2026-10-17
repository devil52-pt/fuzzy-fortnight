'use strict';
/* 悲观主义站 自检:语法校验 + DOM/Canvas 冒烟测试
   用法(在 fuzzy-fortnight 目录下):node test\pessimism.js
   零第三方依赖:自带最小 DOM 桩与 Canvas 2D 桩。 */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'pessimism', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];

/* ---------- 0. 语法 ---------- */
try {
  new Function(script);
  console.log('PASS  JS syntax parse');
} catch (e) {
  console.error('FAIL  JS syntax: ' + e.message);
  process.exit(1);
}

/* ---------- 1. 最小 DOM ---------- */
const BOOL_ATTRS = new Set(['disabled', 'hidden', 'checked', 'selected', 'readonly', 'required', 'multiple']);
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'track']);
const registry = {};

function matchesSel(el, sel) {
  if (!el || el.isText) return false;
  if (sel.startsWith('.')) return el._cls.has(sel.slice(1));
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel.startsWith('[') && sel.endsWith(']')) {
    const key = sel.slice(1, -1).replace(/^data-/, '');
    return el.dataset[key] != null;
  }
  return el.tagName === sel.toUpperCase();
}

class El {
  constructor(tag, attrs) {
    attrs = attrs || {};
    this.tagName = String(tag).toUpperCase();
    this._nodes = [];
    this.parentElement = null;
    this.id = attrs.id || '';
    this.dataset = {};
    this.style = {};
    this.textContent = '';
    this._textSet = false;
    this.isText = false;
    this.hidden = false;
    this.disabled = false;
    this.value = attrs.value != null ? attrs.value : '';
    this.clientWidth = 1024;
    this._listeners = {};
    this._cls = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
    for (const k of Object.keys(attrs)) {
      if (k === 'class' || k === 'id') continue;
      if (k.startsWith('data-')) { this.dataset[k.slice(5)] = attrs[k]; continue; }
      if (BOOL_ATTRS.has(k)) { this[k] = true; continue; }
      if (k === 'style') {
        String(attrs[k]).split(';').filter(Boolean).forEach(pair => {
          const i = pair.indexOf(':');
          if (i > 0) this.style[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
        });
        continue;
      }
      this[k] = attrs[k];
    }
  }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() {
    const self = this;
    return {
      add: (...cs) => cs.forEach(c => self._cls.add(c)),
      remove: (...cs) => cs.forEach(c => self._cls.delete(c)),
      contains: c => self._cls.has(c),
      toggle: (c, force) => {
        const has = self._cls.has(c);
        const on = force === undefined ? !has : !!force;
        if (on) self._cls.add(c); else self._cls.delete(c);
        return on;
      }
    };
  }
  get children() { return this._nodes.filter(n => !n.isText); }
  get textContent() {
    if (this._textSet) return this._textValue;
    return this._nodes.map(c => c.textContent).join('');
  }
  set textContent(v) { this._textSet = true; this._textValue = String(v); this._nodes = []; }
  set innerHTML(v) { this._nodes = []; this._textSet = false; parseFragment(String(v), this); }
  get innerHTML() { return ''; }
  appendChild(ch) {
    const prev = ch.parentElement;
    if (prev && prev._nodes) {
      const i = prev._nodes.indexOf(ch);
      if (i >= 0) prev._nodes.splice(i, 1);
    }
    ch.parentElement = this;
    this._nodes.push(ch);
    return ch;
  }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
  querySelectorAll(sel) {
    if (sel.startsWith('[')) {
      const key = sel.slice(1, -1).replace(/^data-/, '');
      const out = [];
      (function walk(el) { el.children.forEach(c => { if (c.dataset[key] != null) out.push(c); walk(c); }); })(this);
      return out;
    }
    return filterByClass(this, sel.replace(/^\./, ''));
  }
  querySelector(sel) { const r = this.querySelectorAll(sel); return r.length ? r[0] : null; }
  closest(sel) { let el = this; while (el) { if (matchesSel(el, sel)) return el; el = el.parentElement; } return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1024, height: 768 }; }
}

function parseAttrs(str) {
  const attrs = {}; const re = /([a-zA-Z-]+)(?:="([^"]*)")?/g; let m;
  while ((m = re.exec(str)) !== null) { if (m[1]) attrs[m[1]] = m[2] === undefined ? '' : m[2]; }
  return attrs;
}
function appendText(parent, txt) {
  if (!txt) return;
  const nodes = parent._nodes;
  const last = nodes[nodes.length - 1];
  if (last && last.isText) last.textContent += txt;
  else { const t = new El('#text', {}); t.isText = true; t.textContent = txt; parent.appendChild(t); }
}
function parseFragment(htmlStr, parent) {
  const tagRe = /<(\/?)([a-zA-Z0-9]+)([^>]*)>/g;
  let last = 0, m; const stack = [parent];
  while ((m = tagRe.exec(htmlStr)) !== null) {
    appendText(stack[stack.length - 1], htmlStr.slice(last, m.index));
    const closing = m[1] === '/'; const tag = m[2].toLowerCase();
    if (closing) { if (stack.length > 1) stack.pop(); }
    else {
      const el = new El(tag, parseAttrs(m[3]));
      if (el.id) registry[el.id] = el;
      stack[stack.length - 1].appendChild(el);
      if (!VOID.has(tag)) stack.push(el);
    }
    last = tagRe.lastIndex;
  }
  appendText(stack[stack.length - 1], htmlStr.slice(last));
}
function filterByClass(root, cls) {
  const out = [];
  (function walk(el) { el.children.forEach(c => { if (c._cls.has(cls)) out.push(c); walk(c); }); })(root);
  return out;
}

const bodyEl = new El('body', {});
parseFragment(html.slice(html.indexOf('<body>') + 6, html.indexOf('<script>')), bodyEl);

const ctxStub = new Proxy(function () {}, {
  get: (t, p) => {
    if (p === Symbol.toPrimitive) return () => 0;
    if (typeof p === 'symbol') return undefined;
    return ctxStub;
  },
  apply: () => ctxStub,
  set: () => true
});
for (const el of Object.values(registry)) if (el.tagName === 'CANVAS') el.getContext = () => ctxStub;

const docHandlers = {};
const documentObj = {
  body: bodyEl,
  hidden: false,
  addEventListener: (t, fn) => { (docHandlers[t] = docHandlers[t] || []).push(fn); },
  querySelector: s => (s.startsWith('#') ? registry[s.slice(1)] || null : null),
  querySelectorAll: sel => {
    const parts = sel.trim().split(/\s+/);
    if (parts.length === 1 && parts[0].startsWith('.')) return filterByClass(bodyEl, parts[0].slice(1));
    if (parts.length >= 2 && parts[0].startsWith('#')) {
      const parent = registry[parts[0].slice(1)];
      if (!parent) return [];
      return filterByClass(parent, parts[1].startsWith('.') ? parts[1].slice(1) : parts[1]);
    }
    return [];
  },
  createElement: t => new El(t, {})
};

global.window = global;
global.document = documentObj;
global.innerWidth = 1280;
global.innerHeight = 800;
global.devicePixelRatio = 1;
global.scrollTo = () => {};
global.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
global.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 16);
global.cancelAnimationFrame = id => clearTimeout(id);
global.__handlers = {};
global.addEventListener = (t, fn) => { global.__handlers[t] = fn; };

/* ---------- 2. 执行页面脚本 ---------- */
try {
  new Function(script)();
  console.log('PASS  page script evaluated');
} catch (e) {
  console.error('FAIL  page script threw: ' + (e && e.stack || e));
  process.exit(1);
}

/* ---------- 3. 断言 ---------- */
const results = [];
const check = (name, cond) => results.push([cond ? 'PASS' : 'FAIL', name]);
const byId = id => registry[id];
const fire = (el, type, evt) => {
  evt = evt || {};
  if (el && el._listeners && el._listeners[type]) el._listeners[type].forEach(f => f(evt));
  if (el && typeof el['on' + type] === 'function') el['on' + type](evt);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const qsa = sel => documentObj.querySelectorAll(sel);

(async () => {
  const pe = global.__pe;
  check('window.__pe exposed', !!pe && !!pe.pend && typeof pe.pend.satisfy === 'function');
  check('body data-ready=1', bodyEl.dataset.ready === '1');

  // 结构
  check('9 chapters rendered', qsa('.chapter').length === 9);
  check('nav dots = 9', byId('nav-dots').children.length === 9);
  check('ch0 active initially', byId('ch0').classList.contains('active'));
  fire(byId('next-btn'), 'click');
  check('next -> ch1 active', byId('ch1').classList.contains('active'));
  check('progress text 2 / 9', byId('prog-text').textContent === '2 / 9');

  // ch2 钟摆
  const pend = pe.pend;
  check('pendulum starts idle at midpoint', pend.phase === 'idle' && Math.abs(pend.a) < 0.001);
  check('counter starts at 0', byId('pe-count').textContent === '0');
  check('no wants listed yet', pe.wantsCount() === 0);

  fire(byId('pe-satisfy'), 'click');
  check('satisfy() starts the cycle', pend.phase === 'running');
  check('a second click mid-cycle is refused', pend.satisfy() === false);

  const advance = sec => { const step = 0.05; for (let i = 0; i < Math.ceil(sec / step); i++) pend.update(step); };
  advance(0.9);
  check('pendulum swings to the PAIN side first', pend.a < -0.5);
  check('status names the pain side', byId('pe-status').textContent.indexOf('痛苦') >= 0);
  advance(0.9);
  check('then passes the SATISFIED midpoint', Math.abs(pend.a) < 0.25);
  check('status notes how brief satisfaction is', byId('pe-status').textContent.indexOf('短') >= 0);
  advance(1.2);
  check('and ends on the BOREDOM side', pend.a > 0.5);
  check('cycle marked done, counter = 1', pend.phase === 'done' && pend.satisfied === 1);
  check('counter text updated', byId('pe-count').textContent === '1');
  check('a want was added to the list', pe.wantsCount() === 1);
  check('amplitude grows with each want', pend.amp > 1);

  // 再走两轮
  for (let n = 0; n < 2; n++) { pend.satisfy(); advance(3.0); }
  check('three cycles completed', pend.satisfied === 3);
  check('three wants listed', pe.wantsCount() === 3);
  check('completion note shown after 3', byId('pe-done').hidden === false);

  fire(byId('pe-reset'), 'click');
  check('reset clears counter and wants', pend.satisfied === 0 && pe.wantsCount() === 0 && pend.phase === 'idle');
  check('reset hides the completion note', byId('pe-done').hidden === true);

  let drawErr = '';
  try { pend.update(0.016); pend.draw(); } catch (e) { drawErr = e.message; }
  check('pendulum draw safe' + (drawErr ? ' [' + drawErr + ']' : ''), drawErr === '');

  // ch4 四格表
  const cells = qsa('#pe-quad .cell');
  check('four cells rendered', cells.length === 4);
  const pick = (id, v) => {
    const cell = cells.find(c => c.dataset.id === id);
    const btn = cell.querySelectorAll('[data-v]').find(b => b.dataset.v === v);
    fire(byId('pe-quad'), 'click', { target: btn });
    return cell;
  };
  const c1 = pick('p1', '0');
  check('① 有痛苦 = 坏 -> judged correct', c1.classList.contains('done') && c1.classList.contains('good'));
  const c3 = pick('p0', '1');
  check('③ 无痛苦 = 好 -> judged correct', c3.classList.contains('good'));
  const c2 = pick('g1', '1');
  check('② 有快乐 = 好 -> judged correct', c2.classList.contains('good'));
  const c4 = pick('g0', '1');
  check('④ 无快乐 = 不是坏 -> judged correct', c4.classList.contains('good'));
  check('④ is flagged as the key asymmetry', c4.classList.contains('key-good'));
  check('all four answered -> conclusion shown', byId('pe-quad-done').hidden === false);
  check('answering twice is ignored', (() => {
    const before = cells[0].className;
    pick('p1', '1');
    return cells.find(c => c.dataset.id === 'p1').className === before;
  })());

  // ch7 测验
  const opts0 = byId('quiz-opts');
  check('quiz has 4 options', opts0.children.length === 4);
  fire(opts0.children[1], 'click');
  check('quiz locks after answer', opts0.children[1].dataset.locked === '1');
  check('quiz shows feedback', byId('quiz-fb').textContent.indexOf('正确') >= 0);
  let guard = 0;
  while (!registry['quiz-restart'] && guard < 10) { fire(byId('quiz-next'), 'click'); guard++; }
  check('quiz reaches result view', !!registry['quiz-restart']);
  fire(registry['quiz-restart'], 'click');
  check('quiz restart works', registry['quiz-opts'].children.length === 4);

  // 导航
  fire(byId('prev-btn'), 'click');
  const c = pe.getCur();
  global.__handlers.keydown({ key: 'ArrowRight', target: bodyEl });
  check('keyboard ArrowRight navigates', pe.getCur() === c + 1);
  global.__handlers.keydown({ key: 'ArrowLeft', target: bodyEl });
  check('keyboard ArrowLeft navigates back', pe.getCur() === c);

  let loopErr = '';
  process.on('uncaughtException', e => { loopErr = e.message; });
  await sleep(200);
  check('rAF loop stable' + (loopErr ? ' [' + loopErr + ']' : ''), loopErr === '');

  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
