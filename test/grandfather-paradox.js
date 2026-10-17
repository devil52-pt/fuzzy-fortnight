'use strict';
/* 祖父悖论站:语法校验 + DOM 冒烟测试(最小 DOM 桩 + Canvas 2D 桩) */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'grandfather-paradox', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];

/* ---------- 0. 语法校验 ---------- */
try {
  new Function(script);
  console.log('PASS  JS syntax parse');
} catch (e) {
  console.error('FAIL  JS syntax: ' + e.message);
  process.exit(1);
}

/* ---------- 1. 最小 DOM ---------- */
class El {
  constructor(tag, attrs) {
    attrs = attrs || {};
    this.tagName = String(tag).toUpperCase();
    this.children = [];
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
    this.clientWidth = 420;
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
      if (k === 'hidden') { this.hidden = true; continue; }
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
  get textContent() {
    if (this._textSet) return this._textValue;
    return this.children.map(c => c.textContent).join('');
  }
  set textContent(v) { this._textSet = true; this._textValue = String(v); this.children = []; }
  set innerHTML(v) { this.children = []; this._textSet = false; parseFragment(String(v), this); }
  get innerHTML() { return ''; }
  appendChild(ch) { ch.parentElement = this; this.children.push(ch); return ch; }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
  querySelectorAll(sel) { return filterByClass(this, sel.replace(/^\./, '')); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 420, height: 230 }; }
}

const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'track']);
const BOOL_ATTRS = new Set(['disabled', 'hidden', 'checked', 'selected', 'readonly', 'required', 'multiple']);
const registry = {};

function parseAttrs(str) {
  const attrs = {}; const re = /([a-zA-Z-]+)(?:="([^"]*)")?/g; let m;
  while ((m = re.exec(str)) !== null) {
    if (!m[1]) continue;
    attrs[m[1]] = m[2] === undefined ? '' : m[2];
  }
  return attrs;
}
function appendText(parent, txt) {
  if (!txt) return;
  const last = parent.children[parent.children.length - 1];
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
  (function walk(el) {
    el.children.forEach(c => { if (!c.isText && c._cls.has(cls)) out.push(c); walk(c); });
  })(root);
  return out;
}

const bodyEl = new El('body', {});
parseFragment(html.split('<body>')[1].split('<script>')[0], bodyEl);

/* Canvas 2D 桩:自引用 Proxy,支持 createLinearGradient().addColorStop() 这类链式调用 */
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

const documentObj = {
  body: bodyEl,
  querySelector: s => (s.startsWith('#') ? registry[s.slice(1)] || null : null),
  querySelectorAll: sel => {
    const parts = sel.trim().split(/\s+/);
    if (parts.length === 1 && parts[0].startsWith('.')) return filterByClass(bodyEl, parts[0].slice(1));
    if (parts.length >= 2 && parts[0].startsWith('#')) {
      const parent = registry[parts[0].slice(1)];
      if (!parent) return [];
      const cls = parts[1].startsWith('.') ? parts[1].slice(1) : parts[1];
      return filterByClass(parent, cls);
    }
    return [];
  },
  createElement: t => new El(t, {})
};

global.window = global;
global.document = documentObj;
global.devicePixelRatio = 1;
global.scrollTo = () => {};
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

(async () => {
  const gf = global.__gf;
  check('window.__gf exposed', !!gf && !!gf.paradox && !!gf.branch && !!gf.fate);

  // 所有场景 draw/update 不抛异常
  let drawErr = '';
  for (const key of ['chainScene', 'paradox', 'novikov', 'branch', 'fate']) {
    try { gf[key].update(0.016); gf[key].draw(); }
    catch (e) { drawErr += key + ':' + e.message + ' '; }
  }
  check('all 5 scenes draw without error' + (drawErr ? ' [' + drawErr + ']' : ''), drawErr === '');

  check('body data-ready=1', bodyEl.dataset.ready === '1');
  check('ch0 active initially', byId('ch0').classList.contains('active'));

  fire(byId('next-btn'), 'click');
  check('next -> ch1 active', byId('ch1').classList.contains('active'));
  check('progress text 2/9', byId('prog-text').textContent === '2 / 9');

  // ch1 链条逐步点亮
  await sleep(4200);
  check('ch1 chain fully revealed (5)', gf.chainScene.revealed === 5);
  check('ch1 caption updated', byId('ch1-caption').textContent.indexOf('第 5 环') >= 0);
  fire(byId('ch1-replay'), 'click');
  check('ch1 replay resets chain', gf.chainScene.revealed === 0);

  // ch2 拖拽 + 击杀
  check('ch2 fire disabled initially', byId('ch2-fire').disabled === true);
  const p = gf.paradox;
  const xTraveler = p.xOf(2040), yTraveler = p.timelineY + 62;
  fire(byId('ch2-canvas'), 'pointerdown', { clientX: xTraveler, clientY: yTraveler, pointerId: 1 });
  check('ch2 pointerdown starts drag', p.dragging === true);
  fire(byId('ch2-canvas'), 'pointermove', { clientX: p.xOf(1930), clientY: yTraveler, pointerId: 1 });
  check('ch2 drag sets traveler year ~1930', Math.abs(p.travelerYear - 1930) < 8);
  fire(byId('ch2-canvas'), 'pointerup', { clientX: p.xOf(1930), clientY: yTraveler, pointerId: 1 });
  check('ch2 pointerup ends drag', p.dragging === false);
  check('ch2 armed after drag to past', p.phase === 'armed');
  check('ch2 fire enabled when armed', byId('ch2-fire').disabled === false);
  check('ch2 status mentions grandpa', byId('ch2-status').textContent.indexOf('祖父') >= 0);

  fire(byId('ch2-fire'), 'click');
  check('ch2 fired -> phase fired', p.phase === 'fired');
  const dead = p.nodes.filter(n => n.state === 'dead').map(n => n.id);
  check('ch2 causal chain killed (gpa/meet/father/you)',
    dead.indexOf('gpa') >= 0 && dead.indexOf('meet') >= 0 && dead.indexOf('father') >= 0 && dead.indexOf('you') >= 0);
  await sleep(3000);
  check('ch2 escalates to paradox', p.phase === 'paradox');
  check('ch2 status reports paradox', byId('ch2-status').textContent.indexOf('悖论爆发') >= 0);
  fire(byId('ch2-reset'), 'click');
  check('ch2 reset restores timeline', p.phase === 'idle' && p.nodes.every(n => n.state === 'normal'));

  // ch3 因果链 DOM
  check('ch3 chain has 5 steps', byId('ch3-chain').children.length === 5);

  // ch4 自洽性原则
  const nv = gf.novikov;
  fire(byId('ch4-try'), 'click');
  fire(byId('ch4-try'), 'click');
  fire(byId('ch4-try'), 'click');
  check('ch4 attempts counted (3)', nv.attempts === 3);
  check('ch4 counter text', byId('ch4-count').textContent === '尝试 3 次 · 成功 0 次');
  check('ch4 log has 3 entries', byId('ch4-log').children.length === 3);
  fire(byId('ch4-reset'), 'click');
  check('ch4 reset clears log', nv.attempts === 0 && byId('ch4-log').children.length === 0);

  // ch5 平行宇宙分叉
  const br = gf.branch;
  fire(byId('ch5-shoot'), 'click');
  check('ch5 branching started', br.phase === 'branching');
  check('ch5 status mentions branch', byId('ch5-status').textContent.indexOf('分叉') >= 0);
  await sleep(1700);
  check('ch5 branched', br.phase === 'branched');
  check('ch5 status resolves paradox', byId('ch5-status').textContent.indexOf('悖论消解') >= 0);
  fire(byId('ch5-reset'), 'click');
  check('ch5 reset back to single', br.phase === 'single');

  // ch6 宿命闭环 + 霍金
  check('ch6 conclusion hidden initially', byId('ch6-conclusion').hidden === true);
  fire(byId('ch6-reveal'), 'click');
  check('ch6 story revealed', byId('ch6-story').textContent.length > 8);
  check('ch6 conclusion shown', byId('ch6-conclusion').hidden === false);
  fire(byId('ch6-hawking'), 'click');
  check('ch6 hawking result filled', byId('ch6-hawking-result').textContent.indexOf('量子效应') >= 0);
  fire(byId('ch6-reset'), 'click');
  check('ch6 reset hides conclusion', byId('ch6-conclusion').hidden === true);

  // ch7 测验
  const opts0 = byId('quiz-opts');
  check('quiz has 4 options', opts0.children.length === 4);
  fire(opts0.children[0], 'click');
  check('quiz locks after answer', opts0.children[0].dataset.locked === '1');
  check('quiz next visible', byId('quiz-next').style.display !== 'none');
  let guard = 0;
  while (!registry['quiz-restart'] && guard < 10) { fire(byId('quiz-next'), 'click'); guard++; }
  check('quiz reaches result view', !!registry['quiz-restart']);
  fire(registry['quiz-restart'], 'click');
  check('quiz restart works', registry['quiz-opts'].children.length === 4);

  // 导航
  global.__handlers.keydown({ key: 'ArrowRight', target: bodyEl });
  check('keyboard ArrowRight navigates', gf.getCur() > 0);

  /* ---------- 报告 ---------- */
  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
