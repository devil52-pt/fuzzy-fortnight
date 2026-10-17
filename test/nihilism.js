'use strict';
/* 虚无主义站 自检:语法校验 + DOM 冒烟测试
   用法(在 fuzzy-fortnight 目录下):node test\nihilism.js
   零第三方依赖:自带最小 DOM 桩与 Canvas 2D 桩。 */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'nihilism', 'index.html');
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
const fireDoc = (type, evt) => { (docHandlers[type] || []).forEach(f => f(evt || {})); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const qsa = sel => documentObj.querySelectorAll(sel);

(async () => {
  const nm = global.__nm;
  check('window.__nm exposed', !!nm && typeof nm.nmPull === 'function');
  check('body data-ready=1', bodyEl.dataset.ready === '1');

  // 结构
  check('9 chapters rendered', qsa('.chapter').length === 9);
  check('nav dots = 9', byId('nav-dots').children.length === 9);
  check('ch0 active initially', byId('ch0').classList.contains('active'));
  fire(byId('next-btn'), 'click');
  check('next -> ch1 active', byId('ch1').classList.contains('active'));
  check('progress text 2 / 9', byId('prog-text').textContent === '2 / 9');

  // 背景粒子
  check('fog canvas exposed', !!global.__nmFog && typeof global.__nmFog.draw === 'function');
  let fogErr = '';
  try { global.__nmFog.draw(0.016); } catch (e) { fogErr = e.message; }
  check('fog draw safe' + (fogErr ? ' [' + fogErr + ']' : ''), fogErr === '');
  check('fog particles built', global.__nmFog.count() > 20);

  // ch1 三层
  const layers = qsa('#nm-layers .layer');
  check('ch1 has 3 layers', layers.length === 3);
  fire(layers[0], 'click');
  check('layer expands on click', layers[0].classList.contains('open'));
  fire(layers[0], 'click');
  check('layer collapses on second click', !layers[0].classList.contains('open'));
  check('layer is keyboard focusable (tabIndex=0)', layers[0].tabIndex === 0);
  fire(layers[0], 'keydown', { key: 'Enter' });
  check('layer toggles via keyboard Enter', layers[0].classList.contains('open'));
  fire(layers[0], 'keydown', { key: 'Enter' });
  check('keyboard toggle works both ways', !layers[0].classList.contains('open'));

  // ch2 塔
  const floors = qsa('#nm-tower .floor');
  const pillars = qsa('#nm-pillars .pillar');
  check('tower has 7 floors', floors.length === 7);
  check('4 pillars rendered', pillars.length === 4);
  check('all 7 beliefs standing initially', byId('nm-left').textContent === '7');
  check('free floor marked (我关心朋友)', floors.some(f => f.classList.contains('free')));

  check('floor need-labels use clean short names',
    qsa('#nm-tower .floor').find(f => f.dataset.id === 'f4').textContent.indexOf('神意') >= 0);

  // 先抽「客观道德律」——此时没有任何一层立刻塌(它们还能靠神意/理性撑着)
  nm.nmPull('moral');
  check('pulling moral alone -> still 7 standing', byId('nm-left').textContent === '7');
  check('status tells the truth when nothing collapses yet',
    byId('nm-status').textContent.indexOf('暂时没有') >= 0);

  nm.nmPull('god');                         // 此时 f3 / f4 / f5 一起塌
  check('pull god -> 4 standing', byId('nm-left').textContent === '4');
  check('status reports 3 floors fell', byId('nm-status').textContent.indexOf('3 层') >= 0);
  check('pull god collapses 我的痛苦有意义',
    qsa('#nm-tower .floor').find(f => f.dataset.id === 'f4').classList.contains('collapsed'));
  check('pull god NOW collapses 善有善报 (moral 也抽了)',
    qsa('#nm-tower .floor').find(f => f.dataset.id === 'f3').classList.contains('collapsed'));

  nm.nmPull('god');                         // 幂等
  check('pulling same pillar twice is idempotent', byId('nm-left').textContent === '4');

  nm.nmPull('social');                      // 塌 f1
  check('pull social -> 3 standing', byId('nm-left').textContent === '3');
  check('status reports 1 floor fell', byId('nm-status').textContent.indexOf('1 层') >= 0);
  check('我关心朋友 never collapses',
    !qsa('#nm-tower .floor').find(f => f.dataset.id === 'f7').classList.contains('collapsed'));
  nm.nmPull('reason');                      // 塌 f2 / f6 -> 只剩 f7
  check('all pillars pulled -> 1 standing', byId('nm-left').textContent === '1');
  check('completion panel shown', byId('nm-done').hidden === false);
  check('status mentions the survivor', byId('nm-status').textContent.indexOf('只剩下') >= 0);

  fire(byId('nm-reset'), 'click');
  check('reset restores 7 standing', byId('nm-left').textContent === '7');
  check('reset re-hides completion', byId('nm-done').hidden === true);
  check('reset clears pulled pillars', qsa('#nm-pillars .pillar').every(p => !p.classList.contains('gone')));

  // ch3 时间线(修复后:不在加载时播放,进入第 3 章时才开始)
  check('timeline has 5 entries', qsa('#nm-tl .tl-item').length === 5);
  check('timeline does NOT auto-play while user is still on ch0', nm.tlShown() === 0);
  nm.go(3);
  check('go(3) makes ch3 active', byId('ch3').classList.contains('active'));
  await sleep(900);
  check('timeline starts playing when entering ch3', nm.tlShown() >= 1);
  fire(byId('nm-tl-replay'), 'click');
  check('replay resets reveal counter', nm.tlShown() <= 1);

  // ch4 消极/积极(初始文案现在由 JS 数据单一来源渲染)
  const modeChips = qsa('#nm-modes .chip');
  check('2 mode chips', modeChips.length === 2);
  check('initial mode card matches JS data',
    byId('nm-mode-text').textContent === nm.MODES.neg.text &&
    byId('nm-mode-tag').textContent === nm.MODES.neg.tag);
  const negTextBefore = byId('nm-mode-text').textContent;
  fire(modeChips[0], 'click');
  check('clicking already-active mode leaves text unchanged',
    byId('nm-mode-text').textContent === negTextBefore);
  fire(modeChips[1], 'click');
  check('switching to positive updates title', byId('nm-mode-title').textContent.indexOf('积极') >= 0);
  check('mode card gets pos class', byId('nm-mode-card').classList.contains('pos'));

  // ch5 三步检验
  const steps = qsa('#nm-steps .step');
  check('3 reasoning steps rendered', steps.length === 3);
  const box = byId('nm-steps');
  const btnOf = (step, v) => step.querySelectorAll('[data-v]').find(b => b.dataset.v === v);
  // 第 1 步(成立是对的)
  fire(box, 'click', { target: btnOf(steps[0], '1') });
  check('step1 judged correctly -> right class', steps[0].classList.contains('done') && steps[0].classList.contains('right'));
  // 第 2 步(说"成立"是错的)
  fire(box, 'click', { target: btnOf(steps[1], '1') });
  check('step2 wrong judgement -> wrong class', steps[1].classList.contains('done') && steps[1].classList.contains('wrong'));
  // 第 3 步说"不成立"是对的
  fire(box, 'click', { target: btnOf(steps[2], '0') });
  check('step3 judged correctly', steps[2].classList.contains('right'));
  check('all steps done -> conclusion shown', byId('nm-step-done').hidden === false);
  // 已完成的步骤不能再改
  const before = steps[0].className;
  fire(box, 'click', { target: btnOf(steps[0], '0') });
  check('answered step is locked', steps[0].className === before);

  // ch6 五条岔路
  const roads = qsa('#nm-roads .road');
  check('5 roads rendered', roads.length === 5);
  fire(roads[2], 'click');
  check('road selection highlights', roads[2].classList.contains('on'));
  check('outcome panel filled', byId('nm-outcome').textContent.length > 10);
  check('outcome mentions 荒诞', byId('nm-outcome').textContent.indexOf('荒诞') >= 0);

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
  const c1 = nm.getCur();
  global.__handlers.keydown({ key: 'ArrowRight', target: bodyEl });
  check('keyboard ArrowRight navigates', nm.getCur() === c1 + 1);
  global.__handlers.keydown({ key: 'ArrowLeft', target: bodyEl });
  check('keyboard ArrowLeft navigates back', nm.getCur() === c1);

  // 后台暂停
  documentObj.hidden = true;
  fireDoc('visibilitychange');
  check('background tab pauses fog loop', global.__nmFog.raf() === null);
  documentObj.hidden = false;
  fireDoc('visibilitychange');
  check('foreground resumes fog loop', global.__nmFog.raf() !== null);

  let loopErr = '';
  process.on('uncaughtException', e => { loopErr = e.message; });
  await sleep(220);
  check('rAF loop stable' + (loopErr ? ' [' + loopErr + ']' : ''), loopErr === '');

  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
