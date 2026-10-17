'use strict';
/* 存在主义站 自检:语法校验 + DOM 冒烟测试
   用法(在 fuzzy-fortnight 目录下):node test\existentialism.js
   零第三方依赖:自带最小 DOM 桩与 Canvas 2D 桩。 */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'existentialism', 'index.html');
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
const SVG_VOID = new Set(['circle', 'path', 'line', 'rect', 'ellipse', 'polygon', 'polyline', 'use', 'stop']);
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
      return this.children.filter(c => c.dataset[key] != null);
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
      if (!VOID.has(tag) && !SVG_VOID.has(tag)) stack.push(el);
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
const fireDoc = (type, evt) => { (docHandlers[type] || []).forEach(f => f(evt || {})); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const qsa = sel => documentObj.querySelectorAll(sel);
const seg = i => byId('ex-seg-' + i);

(async () => {
  const ex = global.__ex;
  check('window.__ex exposed', !!ex && typeof ex.exAnswer === 'function');
  check('body data-ready=1', bodyEl.dataset.ready === '1');

  // 结构
  check('9 chapters rendered', qsa('.chapter').length === 9);
  check('nav dots = 9', byId('nav-dots').children.length === 9);
  check('ch0 active initially', byId('ch0').classList.contains('active'));
  fire(byId('next-btn'), 'click');
  check('next -> ch1 active', byId('ch1').classList.contains('active'));
  check('progress text 2 / 9', byId('prog-text').textContent === '2 / 9');

  // 背景
  check('bloom canvas exposed', !!global.__exBloom && typeof global.__exBloom.draw === 'function');
  let bloomErr = '';
  try { global.__exBloom.draw(0.016); } catch (e) { bloomErr = e.message; }
  check('bloom draw safe' + (bloomErr ? ' [' + bloomErr + ']' : ''), bloomErr === '');
  check('bloom particles built', global.__exBloom.count() > 15);

  // ch1 两种顺序(修复:只在进入该章时播放)
  check('order columns built (4 + 4 steps)',
    qsa('#ex-order-a .ostep').length === 4 && qsa('#ex-order-b .ostep').length === 4);
  check('order animation NOT auto-played at load', ex.orderShown().a === 0);
  ex.go(1);
  await sleep(600);
  check('entering ch1 starts the order animation', ex.orderShown().a >= 1 || ex.orderShown().b >= 1);
  await sleep(3400);
  check('order animation completes both columns',
    ex.orderShown().a === 4 && ex.orderShown().b === 4);
  check('order steps got .on class', qsa('#ex-order-a .ostep').every(s => s.classList.contains('on')));

  // ch2 核心:轮廓自绘
  check('six silhouette segments exist',
    [0, 1, 2, 3, 4, 5].every(i => !!seg(i)));
  check('segments start unmarked',
    [0, 1, 2, 3, 4, 5].every(i => !seg(i).classList.contains('self') && !seg(i).classList.contains('other')));
  check('progress starts at 0 / 6', byId('ex-progress').textContent === '已画 0 / 6 段');
  check('next disabled before answering', byId('ex-next').disabled === true);
  check('first scene rendered', byId('ex-scene').textContent.indexOf('处境 1') >= 0);
  check('first scene has 3 options', qsa('#ex-opts .exopt').length === 3);

  // 处境 1:选"承认"(index 1 -> self)
  fire(qsa('#ex-opts .exopt')[1], 'click');
  check('choosing authentic option marks segment as self', seg(0).classList.contains('self'));
  check('authentic feedback shown', byId('ex-feedback').textContent.indexOf('承认') >= 0);
  check('next becomes enabled after answering', byId('ex-next').disabled === false);
  check('progress updates to 1 / 6', byId('ex-progress').textContent === '已画 1 / 6 段');
  check('chosen option highlighted as self', qsa('#ex-opts .exopt')[1].classList.contains('picked-self'));
  check('all options locked after choosing', qsa('#ex-opts .exopt').every(o => o.dataset.locked === '1'));

  // 重复点击不应改变结果
  fire(qsa('#ex-opts .exopt')[0], 'click');
  check('re-answering same scene is ignored', seg(0).classList.contains('self'));

  // 进入处境 2,选"推责"(index 0 -> self:false)
  fire(byId('ex-next'), 'click');
  check('advanced to scene 2', byId('ex-scene').textContent.indexOf('处境 2') >= 0);
  check('next disabled again in new scene', byId('ex-next').disabled === true);
  fire(qsa('#ex-opts .exopt')[0], 'click');
  check('choosing evasive option marks segment as other', seg(1).classList.contains('other'));
  check('evasive feedback shown', byId('ex-feedback').textContent.indexOf('推给') >= 0);

  // 走完剩余 4 段(每段选 index 0,即推责)
  for (let n = 0; n < 4; n++) {
    fire(byId('ex-next'), 'click');
    fire(qsa('#ex-opts .exopt')[0], 'click');
  }
  check('all six scenes answered', ex.ex.answers.length === 6);
  fire(byId('ex-next'), 'click');   // 第 6 段后的"看结果"
  check('completion panel shown', byId('ex-done').hidden === false);
  check('summary counts both kinds',
    byId('ex-summary').textContent.indexOf('六段里') >= 0 &&
    byId('ex-summary').textContent.indexOf('1 段') >= 0);
  check('feedback reports final tally', byId('ex-feedback').textContent.indexOf('虚线') >= 0);

  // 重置
  fire(byId('ex-reset'), 'click');
  check('reset clears all segments',
    [0, 1, 2, 3, 4, 5].every(i => !seg(i).classList.contains('self') && !seg(i).classList.contains('other')));
  check('reset restores progress text', byId('ex-progress').textContent === '已画 0 / 6 段');
  check('reset hides completion panel', byId('ex-done').hidden === true);
  check('reset returns to scene 1', byId('ex-scene').textContent.indexOf('处境 1') >= 0);

  // ch6 他人的注视
  const gazeLabels = qsa('#ex-gaze .glabel');
  check('7 gaze labels rendered', gazeLabels.length === 7);
  check('gaze labels hidden initially', gazeLabels.every(l => !l.classList.contains('on')));
  fire(byId('ex-gaze-btn'), 'click');
  await sleep(900);
  check('gaze labels all appear after click', gazeLabels.every(l => l.classList.contains('on')));
  check('gaze note explains objectification', byId('ex-gaze-note').textContent.indexOf('标签') >= 0);
  fire(byId('ex-gaze-reset'), 'click');
  check('gaze labels can be cleared', gazeLabels.every(l => !l.classList.contains('on')));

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

  // 导航 + 键盘
  fire(byId('prev-btn'), 'click');
  const c1 = ex.getCur();
  global.__handlers.keydown({ key: 'ArrowRight', target: bodyEl });
  check('keyboard ArrowRight navigates', ex.getCur() === c1 + 1);
  global.__handlers.keydown({ key: 'ArrowLeft', target: bodyEl });
  check('keyboard ArrowLeft navigates back', ex.getCur() === c1);

  // 后台暂停
  documentObj.hidden = true;
  fireDoc('visibilitychange');
  check('background tab pauses bloom loop', global.__exBloom.raf() === null);
  documentObj.hidden = false;
  fireDoc('visibilitychange');
  check('foreground resumes bloom loop', global.__exBloom.raf() !== null);

  let loopErr = '';
  process.on('uncaughtException', e => { loopErr = e.message; });
  await sleep(220);
  check('rAF loop stable' + (loopErr ? ' [' + loopErr + ']' : ''), loopErr === '');

  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
