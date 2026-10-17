'use strict';
/* 荒诞主义站 自检:语法校验 + DOM/Canvas 冒烟测试
   用法(在 fuzzy-fortnight 目录下):node test\absurdism.js
   零第三方依赖:自带最小 DOM 桩与 Canvas 2D 桩。 */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'absurdism', 'index.html');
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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const qsa = sel => documentObj.querySelectorAll(sel);

(async () => {
  const ab = global.__ab;
  check('window.__ab exposed', !!ab && typeof ab.abPush === 'function');
  check('body data-ready=1', bodyEl.dataset.ready === '1');

  // 结构
  check('9 chapters rendered', qsa('.chapter').length === 9);
  check('nav dots = 9', byId('nav-dots').children.length === 9);
  check('ch0 active initially', byId('ch0').classList.contains('active'));
  fire(byId('next-btn'), 'click');
  check('next -> ch1 active', byId('ch1').classList.contains('active'));
  check('progress text 2 / 9', byId('prog-text').textContent === '2 / 9');

  // ch1 荒诞 = 关系
  check('both sides on by default', ab.sideA() === true && ab.sideB() === true);
  check('absurd indicator lit when both on', byId('ab-mid').classList.contains('on'));
  check('absurd label shown', byId('ab-mid').textContent === '荒诞');
  fire(byId('ab-sw-a'), 'click');
  check('turning off "human call" kills the absurd', ab.sideA() === false && !byId('ab-mid').classList.contains('on'));
  check('status explains why absurd vanished', byId('ab-eq-status').textContent.indexOf('荒诞随之消失') >= 0);
  fire(byId('ab-sw-a'), 'click');
  check('re-enabling restores the absurd', ab.sideA() === true && byId('ab-mid').classList.contains('on'));
  fire(byId('ab-sw-b'), 'click');
  check('turning off "world silence" also kills it', ab.sideB() === false && !byId('ab-mid').classList.contains('on'));
  fire(byId('ab-sw-b'), 'click');
  check('back to both on', ab.sideB() === true && byId('ab-mid').classList.contains('on'));

  // ch2 西西弗斯:状态机
  const sisy = ab.sisy;
  check('starts idle with 0 pushes', sisy.state === 'idle' && sisy.pushes === 0);
  check('counter shows 0', byId('ab-count').textContent === '0');
  check('three choices exist', qsa('#ab-choices .choice').length === 3);
  check('choices disabled before 3 pushes', qsa('#ab-choices .choice').every(b => b.disabled === true));

  check('push starts raising the stone', ab.abPush() === true && sisy.state === 'pushing');
  check('pushing twice at once is refused', ab.abPush() === false);

  // 用固定步长推进动画(不依赖 rAF)
  const advance = sec => { const step = 0.05; for (let i = 0; i < Math.ceil(sec / step); i++) sisy.update(step); };
  advance(1.6);
  check('stone reaches the top (state rest)', sisy.state === 'rest' && sisy.p >= 0.999);
  advance(0.7);
  check('stone starts falling', sisy.state === 'falling');
  advance(1.0);
  check('after fall: back to idle and pushes = 1', sisy.state === 'idle' && sisy.pushes === 1);
  check('counter updates to 1', byId('ab-count').textContent === '1');
  check('status mentions the stone rolled back', byId('ab-status').textContent.indexOf('滚回山脚') >= 0);

  // 再推两次
  for (let n = 0; n < 2; n++) { ab.abPush(); advance(1.6); advance(0.7); advance(1.0); }
  check('three pushes counted', sisy.pushes === 3);
  check('choices become enabled after 3 pushes', qsa('#ab-choices .choice').every(b => b.disabled === false));
  check('status invites the choice', byId('ab-status').textContent.indexOf('推了三次') >= 0);
  check('fourth push refused (cap reached)', ab.abPush() === false);

  // 选择"反抗"
  const revoltBtn = qsa('#ab-choices .choice').find(b => b.dataset.id === 'revolt');
  fire(revoltBtn, 'click');
  check('revolt ending recorded', sisy.ending === 'revolt');
  check('revolt outcome explains happiness', byId('ab-outcome').textContent.indexOf('必须想象西西弗斯是幸福的') >= 0);
  check('revolt outcome styled as revolt', qsa('#ab-outcome .outcome')[0].classList.contains('revolt'));

  // 重置后选"跳跃",验证光环强度增长
  fire(byId('ab-reset'), 'click');
  check('reset clears pushes and ending', sisy.pushes === 0 && sisy.ending === null && sisy.state === 'idle');
  check('reset disables choices again', qsa('#ab-choices .choice').every(b => b.disabled === true));
  check('reset clears outcome panel', byId('ab-outcome').textContent.trim() === '');
  const leapBtn = qsa('#ab-choices .choice').find(b => b.dataset.id === 'leap');
  fire(leapBtn, 'click');
  check('leap ending recorded', sisy.ending === 'leap');
  advance(0.6);
  check('leap builds the fake halo', sisy.rage > 0.5);
  check('leap outcome calls it a jump', byId('ab-outcome').textContent.indexOf('跳跃') >= 0);

  // 放弃结局
  const abandonBtn = qsa('#ab-choices .choice').find(b => b.dataset.id === 'abandon');
  fire(abandonBtn, 'click');
  check('abandon ending recorded', sisy.ending === 'abandon');
  check('abandon outcome mentions cancelling the asker', byId('ab-outcome').textContent.indexOf('取消提问者') >= 0);

  // 渲染安全
  let drawErr = '';
  try { sisy.update(0.016); sisy.draw(); } catch (e) { drawErr = e.message; }
  check('sisyphus draw safe' + (drawErr ? ' [' + drawErr + ']' : ''), drawErr === '');

  // ch7 测验
  const opts0 = byId('quiz-opts');
  check('quiz has 4 options', opts0.children.length === 4);
  fire(opts0.children[2], 'click');
  check('quiz locks after answer', opts0.children[2].dataset.locked === '1');
  check('quiz shows feedback', byId('quiz-fb').textContent.indexOf('正确') >= 0);
  let guard = 0;
  while (!registry['quiz-restart'] && guard < 10) { fire(byId('quiz-next'), 'click'); guard++; }
  check('quiz reaches result view', !!registry['quiz-restart']);
  fire(registry['quiz-restart'], 'click');
  check('quiz restart works', registry['quiz-opts'].children.length === 4);

  // 导航 + 键盘
  fire(byId('prev-btn'), 'click');
  const c1 = ab.getCur();
  global.__handlers.keydown({ key: 'ArrowRight', target: bodyEl });
  check('keyboard ArrowRight navigates', ab.getCur() === c1 + 1);
  global.__handlers.keydown({ key: 'ArrowLeft', target: bodyEl });
  check('keyboard ArrowLeft navigates back', ab.getCur() === c1);

  let loopErr = '';
  process.on('uncaughtException', e => { loopErr = e.message; });
  await sleep(200);
  check('rAF loop stable' + (loopErr ? ' [' + loopErr + ']' : ''), loopErr === '');

  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
