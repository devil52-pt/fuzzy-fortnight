'use strict';
/* 反直觉研究所 首页:语法校验 + DOM 冒烟测试
   用法:node test/smoke.js   (零第三方依赖,自带最小 DOM / Canvas 桩) */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'index.html');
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
  if (sel.startsWith('[') && sel.endsWith(']')) return el.dataset[sel.slice(1, -1).replace('data-', '')] != null;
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
  querySelectorAll(sel) { return filterByClass(this, sel.replace(/^\./, '')); }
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
const fireDoc = (type, evt) => { (docHandlers[type] || []).forEach(f => f(evt || {})); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const ii = global.__ii;
  check('window.__ii exposed', !!ii && typeof ii.drawSky === 'function');
  check('body data-ready=1', bodyEl.dataset.ready === '1');

  const st = ii.state();
  check('sky canvas sized from viewport', st.w === 1280 && st.h === 800);
  check('starfield built (120 + 60 = 180)', st.count === 180);
  check('motion not reduced by default', st.reduce === false);
  check('sky loop running', ii.getRaf() !== null);

  let drawErr = '';
  for (let i = 0; i < 3; i++) { try { ii.drawSky(0.016); } catch (e) { drawErr = e.message; } }
  check('drawSky runs without error' + (drawErr ? ' [' + drawErr + ']' : ''), drawErr === '');

  // 星体与链接
  const starsEls = documentObj.querySelectorAll('.star');
  const lines = documentObj.querySelectorAll('.lk');
  check('nine star links rendered', starsEls.length === 9);
  check('nine constellation lines rendered', lines.length === 9);

  const hrefs = {};
  starsEls.forEach(a => { hrefs[a.dataset.key] = a.href; });
  check('star tc -> twos-complement/', hrefs.tc === 'twos-complement/index.html');
  check('star gp -> grandfather-paradox/', hrefs.gp === 'grandfather-paradox/index.html');
  check('star st -> stoicism/', hrefs.st === 'stoicism/index.html');
  check('star ni -> nihilism/', hrefs.ni === 'nihilism/index.html');
  check('star ex -> existentialism/', hrefs.ex === 'existentialism/index.html');
  check('star ab -> absurdism/', hrefs.ab === 'absurdism/index.html');
  check('star he -> hedonism/', hrefs.he === 'hedonism/index.html');
  check('star pe -> pessimism/', hrefs.pe === 'pessimism/index.html');
  check('star ide -> idealism/', hrefs.ide === 'idealism/index.html');

  const lineKeys = lines.map(l => l.dataset.a + '-' + l.dataset.b).sort().join(',');
  check('nine meaningful relations wired', lineKeys === 'ex-ab,he-st,ide-ex,ni-ab,ni-ex,pe-he,pe-ni,st-ni,tc-gp');

  // 悬停高亮 + 关系说明
  const tcStar = starsEls.find(a => a.dataset.key === 'tc');
  const niStar = starsEls.find(a => a.dataset.key === 'ni');
  fire(tcStar, 'mouseenter');
  const tcOn = lines.filter(l => l.classList.contains('on'));
  check('hovering 补码 lights its single relation', tcOn.length === 1 &&
    tcOn.every(l => l.dataset.a === 'tc' || l.dataset.b === 'tc'));
  fire(tcStar, 'mouseleave');
  check('mouseleave clears line highlight', lines.every(l => !l.classList.contains('on')));

  const relDefault = byId('relation').textContent;
  fire(niStar, 'mouseenter');
  const niOn = lines.filter(l => l.classList.contains('on'));
  check('hovering 虚无主义 lights its four relations', niOn.length === 4 &&
    niOn.every(l => l.dataset.a === 'ni' || l.dataset.b === 'ni'));
  check('relation notes appear while hovering', byId('relation').textContent.indexOf('回应') >= 0);
  fire(niStar, 'mouseleave');
  check('default hint restored after leaving', byId('relation').textContent === relDefault);

  let focusErr = '';
  try { fire(tcStar, 'focus'); fire(tcStar, 'blur'); } catch (e) { focusErr = e.message; }
  check('focus/blur handlers safe' + (focusErr ? ' [' + focusErr + ']' : ''), focusErr === '');

  // 第二屏作品卡
  const works = documentObj.querySelectorAll('.work');
  check('nine work cards rendered', works.length === 9);
  const enterHrefs = [];
  works.forEach(w => { const a = filterByClass(w, 'enter')[0]; if (a) enterHrefs.push(a.href); });
  check('nine "enter" links present', enterHrefs.length === 9);
  check('enter links point at all nine subsites',
    ['twos-complement', 'grandfather-paradox', 'stoicism', 'nihilism', 'existentialism',
     'absurdism', 'pessimism', 'hedonism', 'idealism']
      .every(n => enterHrefs.indexOf(n + '/index.html') >= 0));
  check('two cluster groups rendered', documentObj.querySelectorAll('.group').length === 2);

  // 交互与降级
  let moveErr = '';
  try { global.__handlers.mousemove({ clientX: 1200, clientY: 200 }); } catch (e) { moveErr = e.message; }
  check('mousemove parallax handler safe' + (moveErr ? ' [' + moveErr + ']' : ''), moveErr === '');

  let resizeErr = '';
  try { ii.resize(); } catch (e) { resizeErr = e.message; }
  check('resize rebuilds starfield' + (resizeErr ? ' [' + resizeErr + ']' : ''), resizeErr === '' && ii.state().count === 180);

  documentObj.hidden = true;
  fireDoc('visibilitychange');
  check('background tab pauses sky loop', ii.getRaf() === null);
  documentObj.hidden = false;
  fireDoc('visibilitychange');
  check('foreground tab resumes sky loop', ii.getRaf() !== null);

  // 主循环稳定性
  let loopErr = '';
  process.on('uncaughtException', e => { loopErr = e.message; });
  await sleep(220);
  check('rAF loop stable' + (loopErr ? ' [' + loopErr + ']' : ''), loopErr === '');

  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
