'use strict';
/* 观念论站 自检:语法校验 + DOM 冒烟测试
   用法(在 fuzzy-fortnight 目录下):node test\idealism.js */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'idealism', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];

try {
  new Function(script);
  console.log('PASS  JS syntax parse');
} catch (e) {
  console.error('FAIL  JS syntax: ' + e.message);
  process.exit(1);
}

const BOOL_ATTRS = new Set(['disabled', 'hidden', 'checked', 'selected', 'readonly', 'required', 'multiple']);
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'track']);
const registry = {};

function matchesSel(el, sel) {
  if (!el || el.isText) return false;
  if (sel.startsWith('.')) return el._cls.has(sel.slice(1));
  if (sel.startsWith('#')) return el.id === sel.slice(1);
  if (sel.startsWith('[') && sel.endsWith(']')) {
    return el.dataset[sel.slice(1, -1).replace(/^data-/, '')] != null;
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

try {
  new Function(script)();
  console.log('PASS  page script evaluated');
} catch (e) {
  console.error('FAIL  page script threw: ' + (e && e.stack || e));
  process.exit(1);
}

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
  const ide = global.__ide;
  check('window.__ide exposed', !!ide && typeof ide.ideApply === 'function');
  check('body data-ready=1', bodyEl.dataset.ready === '1');

  check('9 chapters rendered', qsa('.chapter').length === 9);
  check('nav dots = 9', byId('nav-dots').children.length === 9);
  check('ch0 active initially', byId('ch0').classList.contains('active'));
  fire(byId('next-btn'), 'click');
  check('next -> ch1 active', byId('ch1').classList.contains('active'));
  check('progress text 2 / 9', byId('prog-text').textContent === '2 / 9');

  // ch2 剥离实验
  check('starts fully un-stripped', ide.strip() === 0);
  check('initial note mentions the red apple', byId('ide-note').textContent.indexOf('红色') >= 0);
  check('percent readout starts at 0%', byId('ide-pct').textContent === '0%');
  check('physical-quantity layer hidden at start', !byId('ide-data').classList.contains('on'));
  check('noumenon hidden at start', !byId('ide-noumenon').classList.contains('on'));

  ide.ideApply(50);
  check('mid strip recorded', Math.abs(ide.strip() - 0.5) < 0.001);
  check('colourless stage revealed', byId('ide-data').classList.contains('on'));
  check('mid note explains what remains', byId('ide-note').textContent.indexOf('形状') >= 0);
  check('percent readout follows', byId('ide-pct').textContent === '50%');
  check('slider position synced', byId('ide-strip').value === '50');

  ide.ideApply(95);
  check('deep strip shows the thing-in-itself panel', byId('ide-noumenon').classList.contains('on'));
  check('deep note speaks of the thing-in-itself', byId('ide-note').textContent.indexOf('物自体') >= 0);

  // 滑块事件
  const slider = byId('ide-strip');
  slider.value = '20';
  fire(slider, 'input', { target: slider });
  check('slider input drives the strip', Math.abs(ide.strip() - 0.2) < 0.001);
  check('early note warns red is not in the apple', byId('ide-note').textContent.indexOf('620') >= 0);

  fire(byId('ide-reset'), 'click');
  check('reset restores full scene', ide.strip() === 0 && !byId('ide-data').classList.contains('on'));
  check('reset hides the noumenon panel', !byId('ide-noumenon').classList.contains('on'));

  // 自动剥离
  fire(byId('ide-auto'), 'click');
  await sleep(400);
  check('auto-strip advances on its own', ide.strip() > 0.05);
  fire(byId('ide-reset'), 'click');
  await sleep(80);
  check('reset stops auto-strip', !ide.autoRunning());

  // ch6 三观点
  const views = qsa('#ide-views .view');
  check('three positions rendered', views.length === 3);
  check('idealism selected by default', views.find(v => v.dataset.id === 'ideal').classList.contains('on'));
  fire(views.find(v => v.dataset.id === 'naive'), 'click');
  check('switching to naive realism updates note', byId('ide-view-note').textContent.indexOf('素朴') >= 0);
  fire(views.find(v => v.dataset.id === 'soli'), 'click');
  check('solipsism is called out as a contrast case', byId('ide-view-note').textContent.indexOf('唯我论') >= 0);

  // 测验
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
  const c = ide.getCur();
  global.__handlers.keydown({ key: 'ArrowRight', target: bodyEl });
  check('keyboard ArrowRight navigates', ide.getCur() === c + 1);
  global.__handlers.keydown({ key: 'ArrowLeft', target: bodyEl });
  check('keyboard ArrowLeft navigates back', ide.getCur() === c);

  let loopErr = '';
  process.on('uncaughtException', e => { loopErr = e.message; });
  await sleep(150);
  check('no uncaught errors' + (loopErr ? ' [' + loopErr + ']' : ''), loopErr === '');

  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
