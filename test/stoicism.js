'use strict';
/* 斯多葛主义站:语法校验 + DOM 冒烟测试(最小 DOM 桩 + Canvas 2D 桩) */
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'stoicism', 'index.html');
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
  closest(sel) {
    let el = this;
    while (el) { if (matchesSel(el, sel)) return el; el = el.parentElement; }
    return null;
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 420, height: 200 }; }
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
  (function walk(el) { el.children.forEach(c => { if (!c.isText && c._cls.has(cls)) out.push(c); walk(c); }); })(root);
  return out;
}

const bodyEl = new El('body', {});
parseFragment(html.split('<body>')[1].split('<script>')[0], bodyEl);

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
  _listeners: docHandlers,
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
const fireDoc = (type, evt) => { (docHandlers[type] || []).forEach(f => f(evt || {})); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const st = global.__st;
  check('window.__st exposed', !!st && !!st.ch2 && !!st.gauge && !!st.balance && !!st.cosmos);

  let drawErr = '';
  for (const key of ['gauge', 'balance', 'cosmos']) {
    try { st[key].update(0.016); st[key].draw(); } catch (e) { drawErr += key + ':' + e.message + ' '; }
  }
  check('3 canvas scenes draw without error' + (drawErr ? ' [' + drawErr + ']' : ''), drawErr === '');

  check('body data-ready=1', bodyEl.dataset.ready === '1');
  check('ch0 active initially', byId('ch0').classList.contains('active'));

  fire(byId('next-btn'), 'click');
  check('next -> ch1 active', byId('ch1').classList.contains('active'));
  check('progress text 2/10', byId('prog-text').textContent === '2 / 10');

  // ch1 人物卡
  const people = byId('ch1-people').children;
  check('ch1 has 5 philosophers', people.length === 5);
  fire(people[0], 'click');
  check('ch1 card expands on click', people[0].classList.contains('open'));
  fire(people[0], 'click');
  check('ch1 card collapses on second click', !people[0].classList.contains('open'));

  // ch2 控制二分法分类器
  check('ch2 pool starts with 12 cards', byId('ch2-pool-cards').children.length === 12);
  check('ch2 score text initial', byId('ch2-score').textContent.indexOf('0 / 12') >= 0);

  const r1 = st.ch2Classify('judgement', 'in');
  check('ch2 correct classify returns ok', r1 === 'ok');
  check('ch2 placed count 1', st.ch2.placed.size === 1);
  check('ch2 card moved to "in" bin', byId('ch2-drop-in').children.length === 1);
  check('ch2 card got ok class', byId('ch2-drop-in').children[0].classList.contains('ok'));

  const r2 = st.ch2Classify('weather', 'in');
  check('ch2 wrong classify returns wrong', r2 === 'wrong');
  check('ch2 mistakes counted', st.ch2.mistakes === 1);
  check('ch2 wrong card stays in pool', byId('ch2-pool-cards').children.length === 11);
  check('ch2 wrong feedback explains why', byId('ch2-status').textContent.indexOf('再想想') >= 0);

  // 点选 + 点栏路径
  const CARD_BUCKETS = {
    judgement: 'in', action: 'in', effort: 'in', goal: 'in', view: 'in', desire: 'in',
    weather: 'out', opinion: 'out', others: 'out', past: 'out', result: 'out', body: 'out'
  };
  const poolCard = byId('ch2-pool-cards').children[0];
  const selId = poolCard.dataset.id;
  fire(byId('ch2-pool-cards'), 'click', { target: poolCard });
  check('ch2 click selects a card', st.ch2.sel === selId);
  check('ch2 selected card highlighted', poolCard.classList.contains('sel'));
  const selBucket = CARD_BUCKETS[selId];
  fire(byId('ch2-bin-' + selBucket), 'click', { target: byId('ch2-bin-' + selBucket) });
  check('ch2 click-to-bin classifies', st.ch2.placed.has(selId));

  // 归类全部剩余卡片(直接调用;已归类的返回 already,不影响计数)
  Object.keys(CARD_BUCKETS).forEach(id => st.ch2Classify(id, CARD_BUCKETS[id]));
  check('ch2 all 12 classified', st.ch2.placed.size === 12);
  check('ch2 completion panel shown', byId('ch2-done').hidden === false);
  fire(byId('ch2-reset'), 'click');
  check('ch2 reset restores pool', byId('ch2-pool-cards').children.length === 12 && st.ch2.placed.size === 0);

  // ch2 拖拽路径不抛异常
  let dragErr = '';
  try {
    const c = byId('ch2-pool-cards').children[0];
    fire(byId('ch2-pool-cards'), 'pointerdown', { target: c, clientX: 10, clientY: 10 });
    fireDoc('pointermove', { clientX: 60, clientY: 60 });
    fireDoc('pointerup', { clientX: 60, clientY: 60 });
  } catch (e) { dragErr = e.message; }
  check('ch2 pointer drag path safe' + (dragErr ? ' [' + dragErr + ']' : ''), dragErr === '');

  // ch3 情绪仪表
  check('ch3 has 3 scenario chips', byId('ch3-scenarios').children.length === 3);
  check('ch3 has 3 judgements', byId('ch3-options').children.length === 3);
  fire(byId('ch3-options').children[0], 'click');
  check('ch3 first judgement sets high level', st.gauge.target > 0.8);
  check('ch3 note explains judgement', byId('ch3-note').textContent.indexOf('恶意') >= 0);
  fire(byId('ch3-options').children[2], 'click');
  check('ch3 calm judgement lowers level', st.gauge.target < 0.2);
  check('ch3 note updates', byId('ch3-note').textContent.indexOf('行动力') >= 0);
  fire(byId('ch3-scenarios').children[1], 'click');
  check('ch3 scenario switch updates event text', byId('ch3-event').textContent.indexOf('简历') >= 0);
  check('ch3 scenario switch resets pick', st.getCh3Pick() === -1);

  // ch4 天平
  fire(byId('ch4-items').children[0], 'click');
  check('ch4 wealth tilts slightly', Math.abs(st.balance.targetTilt - 0.1) < 0.001);
  check('ch4 wealth note', byId('ch4-note').textContent.indexOf('可取之物') >= 0);
  fire(byId('ch4-items').children[1], 'click');
  check('ch4 wealth+fame still small', Math.abs(st.balance.targetTilt - 0.2) < 0.001);
  check('ch4 combined note', byId('ch4-note').textContent.indexOf('轻轻动了一下') >= 0);
  fire(byId('ch4-items').children[2], 'click');
  check('ch4 virtue dominates', st.balance.targetTilt > 0.9);
  check('ch4 virtue note', byId('ch4-note').textContent.indexOf('唯一真正属于你') >= 0);
  fire(byId('ch4-reset'), 'click');
  check('ch4 reset empties balance', st.balance.targetTilt === 0 && st.balance.items.size === 0);

  // ch5 消极想象
  const bless = byId('ch5-grid').children;
  check('ch5 has 8 blessings', bless.length === 8);
  fire(byId('ch5-lose'), 'click');
  check('ch5 all marked lost', bless.every(b => b.classList.contains('lost')));
  check('ch5 note on losing', byId('ch5-note').textContent.length > 6);
  fire(byId('ch5-back'), 'click');
  check('ch5 restored to found', bless.every(b => b.classList.contains('found') && !b.classList.contains('lost')));

  // ch6 俯瞰视角
  check('ch6 level starts at room', byId('ch6-level').textContent.indexOf('你的房间') >= 0);
  st.ch6SetLevel(6);
  check('ch6 level 7 is observable universe', byId('ch6-level').textContent.indexOf('可观测宇宙') >= 0);
  check('ch6 note at max scale', byId('ch6-note').textContent.indexOf('尺寸') >= 0);
  const slider = byId('ch6-zoom');
  slider.value = '2';
  fire(slider, 'input', { target: slider });
  check('ch6 slider drives level', st.cosmos.level === 2);
  check('ch6 label follows slider', byId('ch6-level').textContent.indexOf('地球') >= 0);

  // ch8 测验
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
  const before = st.getCur();
  global.__handlers.keydown({ key: 'ArrowRight', target: bodyEl });
  check('keyboard ArrowRight navigates', st.getCur() === before + 1);
  global.__handlers.keydown({ key: 'ArrowLeft', target: bodyEl });
  check('keyboard ArrowLeft navigates back', st.getCur() === before);
  check('nav dots rendered for 10 chapters', byId('nav-dots').children.length === 10);

  // 主循环稳定性(真实 rAF 若干帧)
  let loopErr = '';
  process.on('uncaughtException', e => { loopErr = e.message; });
  await sleep(300);
  check('rAF main loop stable' + (loopErr ? ' [' + loopErr + ']' : ''), loopErr === '');

  let fails = 0;
  for (const [s, n] of results) { console.log(s + '  ' + n); if (s === 'FAIL') fails++; }
  console.log('TOTAL: ' + results.length + ', FAIL: ' + fails);
  process.exit(fails ? 1 : 0);
})();
