// ==UserScript==
// @name         Статистика дневника
// @namespace    ediary-stats
// @version      1.13.0
// @description  Средние баллы, распределение отметок, тренды, пропуски, домашние задания и тёмная тема для diary.e-schools.by
// @match        https://diary.e-schools.by/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// @homepageURL  https://github.com/aalexmeup/ediary-stats
// @updateURL    https://raw.githubusercontent.com/aalexmeup/ediary-stats/main/ediary-stats.user.js
// @downloadURL  https://raw.githubusercontent.com/aalexmeup/ediary-stats/main/ediary-stats.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.__ediaryStats) return;
  window.__ediaryStats = true;

  const VERSION = '1.13.0';
  const UPDATE_URL = 'https://raw.githubusercontent.com/aalexmeup/ediary-stats/main/ediary-stats.user.js';

  // ---------- 0. Настройки и тёмная тема (применяется сразу, чтобы не мигало белым) ----------
  const SET_KEY = 'ediary-stats-settings';
  // theme: light | dark | auto | p:<id> (тема автора из themes.json) | m:<id> (своя тема)
  // logo: custom | site; marks/fx/vpn/tilt: on | off; season: auto | snow | leaves | petals | fireflies | off
  const SET = { theme: 'light', logo: 'custom', marks: 'on', fx: 'on', vpn: 'on', season: 'auto', tilt: 'on', title: '' }; // title: свой заголовок сайта ('' — как на сайте)
  try { Object.assign(SET, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { /* нет хранилища — значения по умолчанию */ }
  function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(SET)); } catch (e) { /* не сохранится, но работает */ } }
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ок */ } };

  // ---- Свои темы ----
  // Темы автора лежат в themes.json на GitHub (скачиваются, новые появляются без обновления скрипта),
  // свои — в localStorage. Тема = основа (светлая/тёмная) + цвета, на которые перекрашиваются цвета сайта.
  const THEMES_URL = 'https://raw.githubusercontent.com/aalexmeup/ediary-stats/main/themes.json';
  const PRESETS_KEY = 'ediary-stats-themes';   // { at, list } — кэш themes.json
  const MINE_KEY = 'ediary-stats-mythemes';    // [тема, …]
  const T_COLORS = ['bg', 'paper', 'text', 'accent', 'head', 'today', 'link', 'onAccent'];
  const T_EFFECTS = ['', 'snow', 'leaves', 'petals', 'fireflies', 'stars', 'none'];
  const HEX_RE = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
  const GRAD_RE = /^(?:\s*(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[^;{}<>()\\"']|\([^;{}<>()\\"']*\))*\)\s*,?)+$/i;
  const IMG_RE = /^https:\/\/[^\s"'()<>;{}\\]{4,500}$/i;
  const hex2 = n => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
  const rgbHex = c => '#' + hex2(c[0]) + hex2(c[1]) + hex2(c[2]);
  const lum = c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  const mixC = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, (a[3] == null ? 1 : a[3]) + ((b[3] == null ? 1 : b[3]) - (a[3] == null ? 1 : a[3])) * t];
  // Проверяем всё, что пришло из themes.json / кода темы: в CSS попадают только цвета, имя шрифта и безопасный фон
  function normTheme(t, id) {
    if (!t || typeof t !== 'object') return null;
    const src = t.colors && typeof t.colors === 'object' ? t.colors : {};
    const base = t.base === 'light' ? 'light' : 'dark';
    const c = {};
    for (const k of T_COLORS) if (typeof src[k] === 'string' && HEX_RE.test(src[k].trim())) c[k] = src[k].trim().toLowerCase();
    const D = base === 'dark'
      ? { bg: '#131313', paper: '#000000', text: '#e6e6e6', accent: '#4982dd', head: '#262626', today: '#4d4d4d' }
      : { bg: '#f0f2f5', paper: '#ffffff', text: '#252525', accent: '#4982dd', head: '#dce5f1', today: '#fff1c2' };
    for (const k in D) if (!c[k]) c[k] = D[k];
    const acc = parseColor(c.accent);
    if (!c.link) c.link = base === 'dark' && lum(acc) < .55 ? rgbHex(mixC(acc, [255, 255, 255, 1], .35)) : c.accent;
    if (!c.onAccent) c.onAccent = lum(acc) > .6 ? '#111111' : '#ffffff';
    const font = typeof t.font === 'string' && /^[A-Za-z0-9 ]{1,40}$/.test(t.font.trim()) ? t.font.trim() : '';
    const bgImage = typeof t.bgImage === 'string' && (GRAD_RE.test(t.bgImage.trim()) || IMG_RE.test(t.bgImage.trim())) ? t.bgImage.trim() : '';
    const tid = String(id || t.id || '').toLowerCase();
    return {
      id: /^[a-z0-9_-]{1,32}$/.test(tid) ? tid : 't' + Date.now().toString(36),
      name: String(t.name || 'Без названия').slice(0, 30), base, colors: c,
      effect: T_EFFECTS.includes(t.effect) ? t.effect : '', font, bgImage, glass: !!t.glass, titleFont: !!t.titleFont,
    };
  }
  const presets = () => (lsGet(PRESETS_KEY, {}).list || []).map(t => normTheme(t)).filter(Boolean);
  const myThemes = () => (lsGet(MINE_KEY, []) || []).map(t => normTheme(t)).filter(Boolean);
  let DRAFT = null; // тема, которую сейчас редактируют (живой предпросмотр)
  function curTheme() {
    if (DRAFT) return DRAFT;
    const m = /^([pm]):(.+)$/.exec(SET.theme || '');
    if (!m) return null;
    return (m[1] === 'p' ? presets() : myThemes()).find(t => t.id === m[2]) || null;
  }
  let TH = { key: null, t: null }; // кэш: curTheme() читает localStorage, а applyTheme зовётся часто
  const theme = () => TH.t;

  // Тёмная тема для всего сайта: перекрашиваем CSS-правила самого сайта.
  // Белое → чёрное, светло-серое/голубоватое → тёмно-серое, синий акцент → серый, текст → светлый.
  // Цветные отметки (зелёные, красные…) не трогаем. Исходные значения запоминаем, чтобы вернуть светлую тему.
  const THEME_CSS = `html.eds-dark { color-scheme: dark; background: #131313; --eds-primary: #3b3b3b; }
    html.eds-theme.eds-theme { background: var(--eds-bg); }
    html.eds-theme:not(.eds-dark) { color-scheme: light; }
    html.eds-img body { background: var(--eds-img) center / cover no-repeat fixed, var(--eds-bg) !important; }
    html.eds-glass .MuiPaper-root, html.eds-glass header, html.eds-glass nav, html.eds-glass .MuiDrawer-paper { -webkit-backdrop-filter: blur(16px) saturate(1.3); backdrop-filter: blur(16px) saturate(1.3); }
    .eds-ten { position: relative; overflow: hidden; }
    .eds-ten::after { content: ''; position: absolute; inset: 0; pointer-events: none;
      background: linear-gradient(110deg, transparent 35%, rgba(255,255,255,.6) 50%, transparent 65%); background-size: 250% 100%;
      animation: eds-shine 3s ease-in-out infinite; }
    html.eds-dark .eds-ten::after { background-image: linear-gradient(110deg, transparent 35%, rgba(255,255,255,.2) 50%, transparent 65%); }
    @keyframes eds-shine { 0% { background-position: 150% 0; } 60%, 100% { background-position: -100% 0; } }
    @media (prefers-reduced-motion: reduce) { .eds-ten::after { animation: none; display: none; } }
    .eds-new { box-shadow: inset 0 0 0 2px #F14343, 0 0 12px rgba(241,67,67,.55); animation: eds-glow 1.6s ease-in-out infinite; }
    @keyframes eds-glow { 50% { box-shadow: inset 0 0 0 2px #F14343, 0 0 2px rgba(241,67,67,.2); } }
    @media (prefers-reduced-motion: reduce) { .eds-new { animation: none; } }`;
  const RC = { on: false, key: '', fn: null, font: '', done: new Set(), orig: new WeakMap() };

  function parseColor(s) {
    s = s.toLowerCase();
    if (s === 'white') return [255, 255, 255, 1];
    if (s === 'black') return [0, 0, 0, 1];
    if (s[0] === '#') {
      let h = s.slice(1);
      if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      const n = i => parseInt(h.slice(i, i + 2), 16);
      return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
    }
    const p = s.replace(/^rgba?\(|\)$/g, '').split(/[\s,/]+/).filter(Boolean);
    if (p.length < 3 || p.slice(0, 3).some(x => x.includes('%') || Number.isNaN(parseFloat(x)))) return null;
    const a = p[3] == null ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
    return [parseFloat(p[0]), parseFloat(p[1]), parseFloat(p[2]), a];
  }
  const toCss = ([r, g, b, a]) => (a < 1 ? `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${+a.toFixed(3)})` : `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`);
  function toHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, s, l];
  }
  function fromHsl(h, s, l, a) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255, a];
  }
  function darkColor(c, role) {
    const [h, s, l] = toHsl(c[0], c[1], c[2]);
    const gray = v => { const x = Math.max(0, Math.min(1, v)) * 255; return [x, x, x, c[3]]; };
    if (role === 'bg' && c[3] < 1 && l < .25) return c; // затемняющие подложки (под окнами) оставляем
    if (role !== 'text' && h >= 30 && h <= 65 && s > .5 && l > .55 && l <= .85) { // жёлтая подсветка (сегодняшний день) → светлее остальных серых
      return role === 'border' ? gray(.42) : gray(.3);
    }
    if (h >= 195 && h <= 245 && s > .3 && l > .2 && l < .86) { // синий акцент и голубые рамки → серый
      return role === 'text' ? gray(.75) : role === 'border' ? gray(.3) : gray(.23 + (l - .58) * .4);
    }
    if (s < .3 || l > .85) { // белые, серые, бледные фоны и тёмный текст
      if (role === 'text') return gray(l > .9 ? .95 : 1 - l * .9);
      if (role === 'border') return gray((1 - l) * 1.5 + .03);
      return gray((1 - l) * 1.5);
    }
    if (role === 'text' && l < .4) return fromHsl(h, s, .65, c[3]); // тёмный цветной текст — светлее
    return c;
  }
  function colorRole(name) {
    if (name.startsWith('--')) return /text|contrast|foreground/i.test(name) ? 'text' : /border|divider|outline/i.test(name) ? 'border' : 'bg';
    if (name === 'color' || name === 'fill' || name === 'stroke' || name === 'caret-color' || name === '-webkit-text-fill-color' || name.startsWith('text-decoration')) return 'text';
    if (/^(border|outline|column-rule)/.test(name)) return 'border';
    if (name.startsWith('background')) return 'bg';
    return null;
  }
  // Своя тема: те же правила, что у тёмной, но цвета берутся из темы.
  // Белое → «карточки», серый фон → «фон», голубые заголовки → «заголовки», синий → «акцент», жёлтое → «сегодня».
  function themeFn(T) {
    const P = {};
    for (const k of T_COLORS) P[k] = parseColor(T.colors[k]);
    const W = [255, 255, 255, 1], K = [0, 0, 0, 1], dark = T.base === 'dark';
    const PS = [P.paper[0], P.paper[1], P.paper[2], 1]; // карточки без прозрачности — для текста и рамок
    const clamp = v => Math.max(0, Math.min(1, v));
    return (c, role) => {
      const [h, s, l] = toHsl(c[0], c[1], c[2]);
      const A = c[3];
      const out = x => [x[0], x[1], x[2], A * (x[3] == null ? 1 : x[3])];
      if (role === 'bg' && A < 1 && l < .25) return c; // затемняющие подложки под окнами
      if (role !== 'text' && h >= 30 && h <= 65 && s > .5 && l > .55 && l <= .85) return out(role === 'border' ? mixC(P.today, P.text, .2) : P.today);
      if (h >= 195 && h <= 245 && s > .3 && l > .2 && l < .86) { // синий акцент
        if (role === 'text') return out(P.link);
        const d = (l - .58) * .7; // оттенки посветлее/потемнее (наведение, нажатие) сохраняем
        return out(d > 0 ? mixC(P.accent, W, d) : mixC(P.accent, K, -d));
      }
      if (role !== 'text' && h >= 190 && h <= 250 && s > .2 && l >= .86 && l < .985) { // голубые заголовки и подсветки
        return out(mixC(P.paper, P.head, clamp((.985 - l) / .08)));
      }
      if (s < .3 || l > .85) {
        if (!dark && s >= .3) return c; // в светлой теме пастельные цвета оставляем
        if (role === 'text') return l > .9 ? out(P.onAccent) : out(mixC(PS, P.text, clamp((1 - l) / .85)));
        if (role === 'border') return out(mixC(PS, P.text, clamp((1 - l) * 1.5 + .05)));
        if (l >= .985) return out(P.paper);
        if (l >= .9) {
          if (T.bgImage && l > .93 && l < .975) return [0, 0, 0, 0]; // серый фон страницы — прозрачный, видна картинка
          return out(mixC(P.paper, P.bg, clamp((.985 - l) / .035)));
        }
        return out(mixC(P.bg, P.text, clamp((.9 - l) * 1.2)));
      }
      if (dark && role === 'text' && l < .4) return fromHsl(h, s, .65, A); // тёмный цветной текст — светлее
      return c;
    };
  }
  const COLOR_RE = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/gi;

  function recolorRule(rule) {
    if (!rule) return;
    if (rule.style && !RC.done.has(rule)) {
      const st = rule.style, saved = [];
      for (let i = 0; i < st.length; i++) {
        const name = st[i];
        if (name === 'font-family') { // шрифт темы — только вместо основного шрифта сайта (Inter); заголовки и значки не трогаем
          const v = st.getPropertyValue(name);
          // заголовки (Unbounded) — только если в теме включено «Шрифт и для заголовков»
          if (RC.font && !v.includes(RC.font) && (/Unbounded/i.test(v) ? RC.titleFont : /\bInter\b/i.test(v))) saved.push([name, v, st.getPropertyPriority(name), `'${RC.font}', ${v}`]);
          continue;
        }
        const role = colorRole(name);
        if (!role) continue;
        const v = st.getPropertyValue(name);
        const nv = v.replace(COLOR_RE, m => { const c = parseColor(m); return c ? toCss(RC.fn(c, role)) : m; });
        if (nv !== v) saved.push([name, v, st.getPropertyPriority(name), nv]);
      }
      for (const [name, , prio, nv] of saved) st.setProperty(name, nv, prio);
      RC.orig.set(rule, saved);
      RC.done.add(rule);
    }
    if (rule.cssRules) for (const r of rule.cssRules) recolorRule(r); // @media, @supports, вложенные
  }
  function recolorAll() {
    for (const sh of document.styleSheets) {
      if (sh.ownerNode && sh.ownerNode.id === 'ediary-stats-theme') continue; // свои тёмные стили не перекрашиваем
      let rules;
      try { rules = sh.cssRules; } catch (e) { continue; } // чужой домен — не читается
      for (const r of rules) recolorRule(r);
    }
  }
  function restoreAll() {
    for (const r of RC.done) for (const [name, v, prio] of RC.orig.get(r) || []) { try { r.style.setProperty(name, v, prio); } catch (e) { /* правило удалено */ } }
    RC.done.clear();
  }
  // Сайт (MUI/emotion) добавляет стили через insertRule — перекрашиваем их сразу
  const xInsertRule = CSSStyleSheet.prototype.insertRule;
  CSSStyleSheet.prototype.insertRule = function () {
    const i = xInsertRule.apply(this, arguments);
    if (RC.on) { try { recolorRule(this.cssRules[i]); } catch (e) { /* не страшно */ } }
    return i;
  };

  const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const sysDark = () => SET.theme === 'dark' || (SET.theme === 'auto' && !!darkMQ && darkMQ.matches);
  const isDark = () => (TH.t ? TH.t.base === 'dark' : sysDark());
  const ROOTS = []; // наши Shadow DOM — им включаем свою тёмную палитру
  const cssImg = v => (/^https:/i.test(v) ? `url("${v}")` : v);
  // Палитра наших окон (Shadow DOM) из цветов темы
  function rootVars(T) {
    if (!T) return '';
    const c = k => parseColor(T.colors[k]);
    const K = [0, 0, 0, 1], paper = c('paper'), solid = [paper[0], paper[1], paper[2], 1], acc = c('accent');
    const v = {
      '--primary': toCss(acc), '--primary-dark': toCss(mixC(acc, K, .15)), '--primary-bg': toCss(mixC(solid, acc, .18)),
      '--page': toCss(c('bg')), '--paper': toCss(paper), '--head': toCss(c('head')), '--head-soft': toCss(mixC(solid, c('head'), .55)),
      '--cyan': toCss(mixC(solid, acc, .1)), '--text': toCss(c('text')), '--text2': toCss(mixC(c('text'), solid, .4)),
      '--line': toCss(mixC(solid, c('text'), .14)), '--link': toCss(c('link')), '--on': toCss(c('onAccent')),
      '--fab-shadow': toCss([acc[0], acc[1], acc[2], .4]),
    };
    if (T.font) { v['--font'] = `'${T.font}', 'Inter Variable', Inter, sans-serif`; if (T.titleFont) v['--fonth'] = v['--font']; }
    if (T.bgImage) v['--img'] = cssImg(T.bgImage);
    return Object.entries(v).map(([k, x]) => `${k}:${x}`).join(';');
  }
  function applyRoot(r) {
    const T = TH.t;
    r.classList.toggle('dark', isDark());
    r.classList.toggle('fx', SET.fx !== 'off');
    r.classList.toggle('th', !!T);
    r.classList.toggle('img', !!(T && T.bgImage));
    r.classList.toggle('glass', !!(T && T.glass));
    if (r.dataset.tk !== TH.key) { r.style.cssText = rootVars(T); r.dataset.tk = TH.key; }
  }
  function fontLink(name) {
    let l = document.getElementById('ediary-stats-font');
    if (!name) { if (l) l.remove(); return; }
    const fam = name.replace(/ /g, '+');
    if (l && l.dataset.fam === fam) return;
    if (!l) { l = document.createElement('link'); l.id = 'ediary-stats-font'; l.rel = 'stylesheet'; }
    l.dataset.fam = fam;
    l.onerror = () => { if (l.dataset.fam === fam && !l.dataset.fb) { l.dataset.fb = '1'; l.href = `https://fonts.googleapis.com/css2?family=${fam}&display=swap`; } }; // у шрифта нет жирных начертаний
    delete l.dataset.fb;
    l.href = `https://fonts.googleapis.com/css2?family=${fam}:wght@400;500;600;700&display=swap`;
    if (!l.isConnected) (document.head || document.documentElement).appendChild(l);
  }
  function applyTheme() {
    let st = document.getElementById('ediary-stats-theme');
    if (!st || !st.isConnected) {
      st = document.createElement('style');
      st.id = 'ediary-stats-theme';
      st.textContent = THEME_CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    const T = curTheme();
    TH.t = T;
    const dark = isDark();
    const key = T ? 'c' + JSON.stringify(T) : dark ? 'dark' : '';
    if (key !== RC.key) {
      if (RC.on) restoreAll();
      RC.key = key; RC.on = !!key; RC.fn = T ? themeFn(T) : darkColor; RC.font = T && T.font ? T.font : ''; RC.titleFont = !!(T && T.titleFont);
    }
    TH.key = key;
    if (RC.on) recolorAll(); // уже перекрашенные правила пропускаются, так что это дёшево
    const de = document.documentElement, cl = de.classList;
    const tog = (c, on) => { if (cl.contains(c) !== on) cl.toggle(c, on); };
    tog('eds-dark', dark); tog('eds-theme', !!T);
    tog('eds-img', !!(T && T.bgImage)); tog('eds-glass', !!(T && T.glass));
    const prop = (k, v) => { if (v) { if (de.style.getPropertyValue(k) !== v) de.style.setProperty(k, v); } else if (de.style.getPropertyValue(k)) de.style.removeProperty(k); };
    prop('--eds-bg', T && T.colors.bg);
    prop('--eds-primary', T && T.colors.accent);
    prop('--eds-on', T && T.colors.onAccent);
    prop('--eds-img', T && T.bgImage && cssImg(T.bgImage));
    if (document.head) fontLink(T && T.font);
    ROOTS.forEach(applyRoot);
    try { placeLogo(); } catch (e) { /* ещё рано: страница не загружена */ }
  }
  applyTheme();
  if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', applyTheme);
  document.addEventListener('DOMContentLoaded', applyTheme);
  document.addEventListener('load', e => { if (e.target && e.target.tagName === 'LINK') applyTheme(); }, true); // загрузился CSS-файл

  // ---------- 1. Перехват токена и id ученика из запросов самого сайта ----------
  const S = { token: null, base: null, data: null, loading: null, quarter: 'auto', sort: 'name', view: 'stats', cache: null, hw: null, prog: 0 };
  const API = '/api/v1/education/diary';
  const RE_BASE = /\/api\/v1\/education\/diary\/schools\/([\w-]+)\/classes\/([\w-]+)\/students\/([\w-]+)\//;

  const xOpen = XMLHttpRequest.prototype.open;
  const xHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (method, url) {
    const m = RE_BASE.exec(String(url));
    if (m) {
      const base = `${API}/schools/${m[1]}/classes/${m[2]}/students/${m[3]}`;
      if (S.base && S.base !== base) S.data = null; // сменили ребёнка — сбросить кэш
      S.base = base;
      updateFab();
      // Сайт сам грузит неделю уроков — забираем ответ себе: это кэш и источник «новых отметок», без лишних запросов
      const wk = /\/lessons\?week_activity_uuid=([^&]+)/.exec(String(url));
      if (wk) {
        const uuid = decodeURIComponent(wk[1]);
        this.addEventListener('load', () => {
          try {
            if (this.status !== 200 || S.base !== base) return;
            const d = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
            if (Array.isArray(d)) gotWeek(uuid, d);
          } catch (e) { /* не наш формат — пропускаем */ }
        });
      }
    }
    return xOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (/^authorization$/i.test(name) && value && value !== 'null') { S.token = value; updateFab(); }
    return xHeader.apply(this, arguments);
  };

  // Сайт хранит свежий токен в localStorage и обновляет его раз в минуту — берём оттуда, если есть
  function currentToken() {
    try {
      const t = JSON.parse(localStorage.getItem('e-school-auth-diary') || 'null');
      if (t && t.authToken) return t.authToken;
    } catch (e) { /* нет доступа к хранилищу */ }
    return S.token;
  }

  async function api(path) {
    const r = await fetch(path, { headers: { Authorization: currentToken(), Accept: 'application/json' }, credentials: 'same-origin' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  // Если сайт ещё не сделал ни одного запроса — сами узнаём школу, ученика и класс из сохранённого входа
  async function resolveBase() {
    if (S.base) return S.base;
    let a = null;
    try { a = JSON.parse(localStorage.getItem('e-school-auth-diary') || 'null'); } catch (e) { return null; }
    const school = a && a.school && a.school.org_id;
    const p = (a && a.person) || {};
    const student = p.person_kind === 'PARENT' ? p.activeChild : p.profile_id;
    if (!school || !student || !currentToken()) return null;
    const d = new Date();
    const day = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
    const r = await fetch(`${API}/schools/${school}/students/${student}/classes`, {
      method: 'POST', credentials: 'same-origin',
      headers: { Authorization: currentToken(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ from: day, to: day }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const cls = (Object.values(j.classes_by_date || {})[0] || [])[0] || (j.classes && j.classes[0] && j.classes[0].uuid);
    if (!cls || S.base) return S.base;
    S.base = `${API}/schools/${school}/classes/${cls}/students/${student}`;
    return S.base;
  }

  async function pool(items, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }));
  }

  // ---------- 2. Загрузка данных ----------
  // Кэш недель и уроков (общий для статистики и домашних заданий); сбрасывается кнопкой «Обновить» и при смене ребёнка
  function cache() {
    if (!S.cache || S.cache.base !== S.base) S.cache = { base: S.base, weeks: null, weeksV: null, days: {}, dv: {} };
    return S.cache;
  }
  function getWeeks() {
    const c = cache();
    if (!c.weeks) {
      c.weeks = api(`${API}/time_activities/week_activities`).then(w => (c.weeksV = [...w].sort((a, b) => a.start_ts - b.start_ts)));
      c.weeks.catch(() => { if (S.cache === c) c.weeks = null; });
    }
    return c.weeks;
  }
  // Недели храним и на устройстве (localStorage): старые недели почти не меняются, поэтому повторно их не качаем.
  // Неделя старше 2 недель берётся из памяти до 7 дней; свежие недели — всегда с сервера. «Обновить» очищает всё.
  const LS_WEEKS = 'ediary-stats-weeks';
  let lsw = null, lswTimer = 0;
  function weeksStore() {
    if (!lsw || lsw.base !== S.base) {
      try { lsw = JSON.parse(localStorage.getItem(LS_WEEKS) || 'null'); } catch (e) { lsw = null; }
      if (!lsw || lsw.base !== S.base) lsw = { base: S.base, weeks: {} };
    }
    return lsw;
  }
  function weeksStorePut(uuid, days) {
    weeksStore().weeks[uuid] = { d: days, at: Date.now() };
    clearTimeout(lswTimer);
    lswTimer = setTimeout(() => { try { localStorage.setItem(LS_WEEKS, JSON.stringify(lsw)); } catch (e) { /* место кончилось — работаем без кэша */ } }, 800);
  }
  function weeksStoreClear() { lsw = { base: S.base, weeks: {} }; try { localStorage.removeItem(LS_WEEKS); } catch (e) { /* ок */ } }
  // Храним только нужные поля урока
  const trimDays = days => (days || []).map(d => ({ date: d.date, slots: (d.slots || []).map(x => x && ({
    subject_id: x.subject_id, subject_title: x.subject_title, homework: x.homework, lesson_mark: x.lesson_mark,
  })) }));
  function gotWeek(uuid, raw) {
    const days = trimDays(raw);
    const c = cache();
    c.dv[uuid] = days;
    c.days[uuid] = Promise.resolve(days);
    weeksStorePut(uuid, days);
    noteMarks(days);
    return days;
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function weekDays(uuid) {
    const c = cache();
    if (!c.days[uuid]) {
      const w = (c.weeksV || []).find(x => x.uuid === uuid);
      const kept = weeksStore().weeks[uuid];
      if (kept && w && w.end_ts < Date.now() - 14 * 864e5 && Date.now() - kept.at < 7 * 864e5) {
        c.dv[uuid] = kept.d;
        c.days[uuid] = Promise.resolve(kept.d);
      } else {
        c.days[uuid] = api(`${S.base}/lessons?week_activity_uuid=${encodeURIComponent(uuid)}`)
          .then(async d => { await sleep(150); return gotWeek(uuid, d); }); // небольшая пауза — запросы не идут пачкой
        c.days[uuid].catch(() => { delete c.days[uuid]; });
      }
    }
    return c.days[uuid];
  }
  function getActs() {
    const c = cache();
    if (!c.acts) {
      c.acts = api(`${API}/time_activities`).then(a => (S.actsV = a));
      c.acts.catch(() => { if (S.cache === c) c.acts = null; });
    }
    return c.acts;
  }

  async function load(onProgress) {
    const [weeks, activities, subjects, finals] = await Promise.all([
      getWeeks(),
      getActs(),
      api(`${S.base}/educational_subjects`),
      api(`${S.base}/final/whole`).catch(() => ({ marks: {} })),
    ]);
    const now = Date.now();
    const past = weeks.filter(w => w.start_ts <= now);
    const marks = [];
    let done = 0;
    await pool(past, 2, async w => {
      const days = await weekDays(w.uuid);
      for (const d of days) for (const s of d.slots || []) {
        if (s.lesson_mark) marks.push({ date: d.date, subject: s.subject_id, title: s.subject_title, q: w.time_activity_id, ...s.lesson_mark });
      }
      onProgress && onProgress(++done, past.length);
    });
    marks.sort((a, b) => a.date - b.date);
    const quarters = activities.filter(a => a.type === 'QUARTER').sort((a, b) => a.start_date - b.start_date);
    return { marks, quarters, subjects, finals: finals.marks || {}, loadedAt: now };
  }

  // ---------- Новые отметки ----------
  // Помним все отметки, которые уже видели (по ребёнку). Новая = которой не было. Первый раз всё недавнее считаем «виденным».
  const LS_SEEN = 'ediary-stats-seen';
  let seen = null;
  S.newMarks = new Set();
  function seenStore() {
    if (!seen || seen.base !== S.base) {
      let o = null;
      try { o = JSON.parse(localStorage.getItem(LS_SEEN) || 'null'); } catch (e) { o = null; }
      seen = o && o.base === S.base ? { base: S.base, keys: new Set(o.keys || []), floor: o.floor || '' } : { base: S.base, keys: new Set(), floor: null };
    }
    return seen;
  }
  function seenSave() {
    const keys = [...seen.keys].slice(-4000);
    try { localStorage.setItem(LS_SEEN, JSON.stringify({ base: seen.base, keys, floor: seen.floor })); } catch (e) { /* ок */ }
  }
  // Ключ отметки: день | предмет | отметка | номер повтора в этот день
  function markKeys(days) {
    const out = [];
    for (const d of days || []) {
      const dk = dayKey(dayTs(d)), cnt = {};
      for (const x of d.slots || []) {
        if (!x || !x.lesson_mark || !x.lesson_mark.mark) continue;
        const k = `${dk}|${x.subject_title}|${x.lesson_mark.mark}`;
        cnt[k] = (cnt[k] || 0) + 1;
        out.push({ key: `${k}|${cnt[k]}`, short: k, dk });
      }
    }
    return out;
  }
  function noteMarks(days) {
    if (!S.base) return;
    const st = seenStore();
    if (st.floor === null) return; // ещё не «засеяли» — см. seedSeen()
    let n = 0;
    for (const m of markKeys(days)) if (m.dk >= st.floor && !st.keys.has(m.key) && !S.newMarks.has(m.key)) { S.newMarks.add(m.key); n++; }
    if (n) updateBadges();
  }
  let seeding = false;
  async function seedSeen() {
    if (seeding || !S.base || !currentToken() || seenStore().floor !== null) return;
    seeding = true;
    try {
      const weeks = await getWeeks();
      const now = Date.now(), recent = weeks.filter(w => w.start_ts <= now).slice(-3); // последние 3 недели
      const st = seenStore();
      for (const w of recent) for (const m of markKeys(await weekDays(w.uuid))) st.keys.add(m.key);
      st.floor = dayKey(now - 21 * 864e5); // что старше — никогда не «новое»
      seenSave();
    } catch (e) { /* попробуем позже */ }
    seeding = false;
  }
  function markAllSeen() {
    if (!S.newMarks.size) return;
    const st = seenStore();
    S.newMarks.forEach(k => st.keys.add(k));
    S.shownNew = new Set(S.newMarks); // подсветка остаётся, пока страница открыта
    S.newMarks.clear();
    seenSave();
    updateBadges();
    colorMarks(true);
  }
  const isNewShort = short => [...S.newMarks].some(k => k.startsWith(`${short}|`));
  function updateBadges() {
    const n = S.newMarks.size, txt = n ? `+${n}` : '';
    for (const host of document.querySelectorAll('.ediary-stats-nav:not(.ediary-calc-nav), #ediary-stats-inline')) {
      let b = host.querySelector('.eds-badge');
      if (!n) { if (b) b.remove(); continue; }
      if (!b) {
        b = document.createElement('span');
        b.className = 'eds-badge';
        b.style.cssText = 'display:inline-grid;place-items:center;min-width:22px;height:18px;padding:0 6px;margin-left:8px;border-radius:9px;background:#F14343;color:#fff;font-size:11px;font-weight:700;line-height:1;vertical-align:middle;';
        (host.querySelector('h5, .MuiListItemText-primary') || host.querySelector('span:last-child') || host).appendChild(b);
      }
      b.textContent = txt;
    }
    if (fab) fab.dataset.badge = txt;
  }

  // ---------- 3. Подсчёт ----------
  const Q_NAMES = { FIRST_QUARTER: 'I четверть', SECOND_QUARTER: 'II четверть', THIRD_QUARTER: 'III четверть', FOURTH_QUARTER: 'IV четверть' };
  const qName = t => Q_NAMES[t] || t;
  const nums = m => (m.kind === 'SINGLE' || m.kind === 'DOUBLE')
    ? String(m.mark).split('/').map(Number).filter(n => n >= 0 && n <= 10 && !Number.isNaN(n)) : [];
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;

  function currentQuarter(quarters) {
    const now = Date.now();
    const inQ = quarters.find(q => q.start_date <= now && now <= q.end_date + 864e5);
    if (inQ) return inQ.uuid;
    const before = quarters.filter(q => q.start_date <= now);
    return before.length ? before[before.length - 1].uuid : 'all';
  }

  function tensNeeded(sum, cnt, target) {
    const thr = target - 0.5;
    if (cnt && sum / cnt >= thr) return 0;
    return Math.max(1, Math.ceil((cnt * thr - sum) / (10 - thr)));
  }

  function compute(data, qId) {
    const qObj = data.quarters.find(q => q.uuid === qId);
    const list = qId === 'all' ? data.marks : data.marks.filter(m => m.q === qId);
    const names = Object.fromEntries(data.subjects.map(s => [s.uuid, s.name]));
    const by = {};
    for (const m of list) {
      const s = by[m.subject] || (by[m.subject] = { id: m.subject, name: names[m.subject] || m.title, vals: [], series: [], absent: 0 });
      if (m.kind === 'ABSENT') { s.absent++; continue; }
      for (const v of nums(m)) { s.vals.push(v); s.series.push({ v, date: m.date }); }
    }
    const subjects = Object.values(by).map(s => {
      const sum = s.vals.reduce((a, b) => a + b, 0), cnt = s.vals.length, avg = cnt ? sum / cnt : NaN;
      const dist = Array(11).fill(0); s.vals.forEach(v => dist[v]++);
      let trend = 0;
      if (cnt >= 4) {
        const k = Math.max(2, Math.round(cnt / 3));
        const d = mean(s.vals.slice(-k)) - mean(s.vals.slice(0, -k));
        trend = d >= 0.5 ? 1 : d <= -0.5 ? -1 : 0;
      }
      const rounded = cnt ? Math.floor(avg + 0.5) : null;
      const target = rounded !== null && rounded < 10 ? rounded + 1 : null;
      const fin = qObj && data.finals[s.id] && data.finals[s.id][qObj.title];
      return { ...s, sum, cnt, avg, dist, trend, target, need: target ? tensNeeded(sum, cnt, target) : 0, final: fin ? fin.mark : null };
    }).filter(s => s.cnt || s.absent);
    const allVals = subjects.flatMap(s => s.vals);
    const graded = subjects.filter(s => s.cnt);
    return {
      subjects,
      avg: mean(allVals),
      count: allVals.length,
      absent: subjects.reduce((a, s) => a + s.absent, 0),
      best: graded.length ? graded.reduce((a, b) => (b.avg > a.avg ? b : a)) : null,
      worst: graded.length > 1 ? graded.reduce((a, b) => (b.avg < a.avg ? b : a)) : null,
      dist: allVals.reduce((d, v) => (d[v]++, d), Array(11).fill(0)),
      recent: list.slice(-12).reverse().map(m => ({ ...m, name: names[m.subject] || m.title })),
    };
  }

  // ---------- 3б. Домашние задания ----------
  const dayTs = d => (typeof d.date === 'number' ? d.date : /^\d+$/.test(String(d.date)) ? Number(d.date) : Date.parse(d.date));
  const dayKey = ts => { const x = new Date(ts); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

  // Поле homework может быть строкой, объектом или списком; бывает с HTML-разметкой
  function hwText(h) {
    if (h == null) return '';
    if (Array.isArray(h)) return h.map(hwText).filter(Boolean).join('\n');
    if (typeof h === 'object') {
      for (const k of ['text', 'description', 'content', 'value', 'homework', 'title']) if (typeof h[k] === 'string' && h[k].trim()) return hwText(h[k]);
      return Object.values(h).filter(v => typeof v === 'string').join('\n').trim();
    }
    let s = String(h);
    if (/<[a-z][^>]*>/i.test(s)) {
      s = new DOMParser().parseFromString(s.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n'), 'text/html').body.textContent || '';
    }
    return s.replace(/\n{3,}/g, '\n\n').trim();
  }

  const schoolDays = days => days
    .filter(d => (d.slots || []).some(s => s && (s.subject_id || s.subject_title)))
    .map(d => ({ ts: dayTs(d), key: dayKey(dayTs(d)), slots: d.slots || [] }))
    .sort((a, b) => a.ts - b.ts);
  const hwItems = day => day.slots.map((s, i) => ({ n: i + 1, title: s && s.subject_title, text: hwText(s && s.homework), mark: s && s.lesson_mark }))
    .filter(x => x.title && x.text);

  // Открываем на следующем учебном дне после сегодняшнего (в пятницу — на понедельник)
  async function pickHwStart() {
    const weeks = await getWeeks();
    if (!weeks.length) return null;
    const today = dayKey(Date.now());
    const sod = new Date(); sod.setHours(0, 0, 0, 0);
    let i = weeks.findIndex(w => w.end_ts >= sod.getTime());
    if (i < 0) i = weeks.length - 1;
    for (let j = i; j < Math.min(i + 3, weeks.length); j++) {
      const next = schoolDays(await weekDays(weeks[j].uuid)).find(d => d.key > today);
      if (next) return { week: weeks[j].uuid, day: next.key };
    }
    return { week: weeks[i].uuid, day: 'week' };
  }


  // ---------- 4. Интерфейс (в стиле «Электронной школы») ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number.isNaN(n) ? '—' : n.toFixed(2).replace('.', ',');
  const tone = v => Number.isNaN(v) || v === null ? 'n' : v >= 8.5 ? 'a' : v >= 6.5 ? 'b' : v >= 4.5 ? 'c' : v >= 2.5 ? 'd' : 'e';
  const markTone = m => m.kind === 'ABSENT' ? 'abs' : tone(mean(nums(m)));
  const dateStr = ts => new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });

  // Цвета и шрифты взяты из темы самого сайта
  const CSS = `
  :host { all: initial; display: block; }
  * { box-sizing: border-box; }
  .root {
    --primary: #4982DD; --primary-dark: #396BBB; --primary-bg: #DAEDFE;
    --page: #F0F2F5; --paper: #fff; --head: #DCE5F1; --head-soft: #E4EAF3; --cyan: #EAF6FF;
    --text: #252525; --text2: #5E5E5E; --line: #DCE5F1;
    --a: #2A9D90; --a-bg: #DDF5F1; --b: #4982DD; --b-bg: #DAEDFE; --c: #C9940F; --c-bg: #FFF5DD;
    --d: #E06A12; --d-bg: #FFEBDC; --e: #F14343; --e-bg: #FFE6E6; --n: #5E5E5E; --n-bg: #F0F2F5;
    --abs: #BF31CC; --abs-bg: #F8E6F9; --link: #4982DD; --fab-shadow: rgba(73,130,221,.4);
    font: 14px/1.45 var(--font, 'Inter Variable', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
    color: var(--text); -webkit-font-smoothing: antialiased;
  }
  /* Тёмная тема: белое → чёрное, синий → серый; цвета отметок остаются, но ярче */
  .root.dark {
    --primary: #3b3b3b; --primary-dark: #2e2e2e; --primary-bg: #1f1f1f;
    --page: #131313; --paper: #000; --head: #262626; --head-soft: #1b1b1b; --cyan: #1a1a1a;
    --text: #E6E6E6; --text2: #9A9A9A; --line: #2a2a2a; --link: #C8C8C8; --fab-shadow: rgba(0,0,0,.6);
    --a: #3CC2B2; --a-bg: #0F2E2A; --b: #6BA0F0; --b-bg: #15233A; --c: #E0B23A; --c-bg: #30260C; --d: #F08A3C; --d-bg: #341D0D;
    --e: #FF6B6B; --e-bg: #381414; --n: #9A9A9A; --n-bg: #1a1a1a; --abs: #D46BE0; --abs-bg: #2E1431;
    color-scheme: dark;
  }
  .root.dark .banner { background-image: linear-gradient(#ffffff0d 0.75px, transparent 0.75px), linear-gradient(to right, #ffffff0d 0.75px, transparent 0.75px); }
  button { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; }
  .fab {
    position: fixed; right: 16px; bottom: calc(16px + env(safe-area-inset-bottom)); z-index: 2147483646;
    width: 52px; height: 52px; border-radius: 16px; border: 0; background: var(--primary); color: var(--on, #fff);
    box-shadow: 0 6px 18px var(--fab-shadow); display: grid; place-items: center; cursor: pointer;
    transition: transform .15s, opacity .2s;
  }
  .fab:active { transform: scale(.92); }
  .fab.wait { opacity: .45; }
  .fab svg { width: 24px; height: 24px; }

  .page { padding: 0 0 24px; animation: fade .18s ease-out; }
  .page.overlay {
    position: fixed; inset: 0; z-index: 2147483647; background: var(--page); overflow-y: auto;
    -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
    padding: calc(10px + env(safe-area-inset-top)) 10px calc(24px + env(safe-area-inset-bottom));
  }
  @keyframes fade { from { opacity: 0; transform: translateY(6px); } }

  .banner {
    position: relative; background: var(--head); border-radius: 20px; padding: 26px 104px 26px 28px; margin-bottom: 16px;
    background-image: linear-gradient(#8C93F71a 0.75px, transparent 0.75px), linear-gradient(to right, #8C93F71a 0.75px, transparent 0.75px);
    background-size: 40px 40px;
  }
  /* ---- Эффекты (класс .fx на .root; при «уменьшить движение» всё статично) ---- */
  .banner { overflow: hidden; isolation: isolate; }
  .banner > :not(.aurora) { position: relative; z-index: 1; }
  .banner > .acts { position: absolute; }
  .aurora { display: none; position: absolute; inset: 0; z-index: 0; pointer-events: none; }
  .fx .aurora { display: block; }
  .aurora i { position: absolute; width: 60%; height: 160%; border-radius: 50%; filter: blur(38px); opacity: .55; animation: drift 14s ease-in-out infinite alternate; }
  .aurora i:nth-child(1) { background: #7FB2FF; left: -10%; top: -60%; }
  .aurora i:nth-child(2) { background: #C59BFF; left: 35%; top: -30%; animation-duration: 18s; animation-delay: -5s; }
  .aurora i:nth-child(3) { background: #6FE3C8; left: 65%; top: -70%; animation-duration: 16s; animation-delay: -9s; }
  .root.dark .aurora i { opacity: .35; }
  .root.dark .aurora i:nth-child(1) { background: #2F5BFF; } .root.dark .aurora i:nth-child(2) { background: #8A2BE2; } .root.dark .aurora i:nth-child(3) { background: #00B894; }
  @keyframes drift { 0% { transform: translate(0, 0) scale(1); } 50% { transform: translate(18%, 12%) scale(1.15); } 100% { transform: translate(-12%, 20%) scale(.95); } }

  .fx .page.fx-in .kpi, .fx .page.fx-in .section, .fx .page.fx-in .subj { animation: pop .55s cubic-bezier(.2,.9,.3,1.25) both; animation-delay: calc(var(--i, 0) * 45ms); }
  @keyframes pop { from { opacity: 0; transform: translateY(14px) scale(.96); } }
  .fx .page.fx-in .bar i { animation: grow .8s cubic-bezier(.2,.9,.3,1.1) both; animation-delay: calc(200ms + var(--i, 0) * 40ms); transform-origin: bottom; }
  @keyframes grow { from { transform: scaleY(0); } }
  .fx .kpi { transition: transform .2s; } .fx .kpi:hover { transform: translateY(-2px); }
  .kpi[data-act] { cursor: pointer; }

  .radar { display: block; width: 100%; max-width: 380px; margin: 0 auto; overflow: visible; }
  .radar text { font: 500 10px 'Inter Variable', Inter, sans-serif; fill: var(--text2); }
  .fx .page.fx-in .radar .rpoly { animation: rgrow 1s cubic-bezier(.2,.9,.3,1.2) both .25s; transform-box: view-box; transform-origin: 180px 160px; }
  @keyframes rgrow { from { transform: scale(0) rotate(-30deg); opacity: 0; } }
  .fx .radar .rdot { animation: pulse 2.4s ease-in-out infinite; animation-delay: calc(var(--i, 0) * 120ms); transform-box: fill-box; transform-origin: center; }
  @keyframes pulse { 50% { transform: scale(1.5); } }

  .heatwrap { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: thin; }
  .heatdays { display: grid; grid-template-rows: repeat(6, var(--c, 14px)); gap: 3px; font-size: 10px; color: var(--text2); line-height: var(--c, 14px); }
  .heat { display: grid; grid-auto-flow: column; grid-template-rows: repeat(6, var(--c, 14px)); grid-auto-columns: var(--c, 14px); gap: var(--g, 3px); }
  .heat i { display: block; border-radius: 4px; background: var(--head-soft); cursor: default; }
  .heat i.e { background: transparent; }
  .heat i.on { outline: 2px solid var(--text); outline-offset: 1px; }
  .fx .page.fx-in .heat i { animation: hpop .45s cubic-bezier(.2,.9,.3,1.4) both; animation-delay: calc(var(--d, 0) * 28ms + var(--r, 0) * 18ms); }
  @keyframes hpop { from { transform: scale(0); opacity: 0; } }
  .heatlegend { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 12px; color: var(--text2); }
  .heatlegend b { flex: 0 1 140px; height: 8px; border-radius: 4px; background: linear-gradient(90deg, hsla(0,85%,50%,.7), hsla(40,85%,50%,.7), hsla(60,85%,50%,.7), hsla(120,85%,45%,.7)); }
  .heatinfo { margin-top: 8px; font-size: 13px; min-height: 19px; }

  .confetti { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 2147483647; }
  @media (prefers-reduced-motion: reduce) { .fx *, .fx *::before, .fx *::after { animation: none !important; transition: none !important; } }

  /* ---- Свои темы ---- */
  .root.th .aurora i:nth-child(1) { background: var(--primary); } .root.th .aurora i:nth-child(2) { background: var(--link); } .root.th .aurora i:nth-child(3) { background: var(--head); }
  .root.th .aurora i { opacity: .45; }
  .root.img .page.overlay { background: var(--img) center / cover no-repeat fixed, var(--page); }
  .root.glass .section, .root.glass .kpi, .root.glass .vpn-pop { -webkit-backdrop-filter: blur(16px) saturate(1.3); backdrop-filter: blur(16px) saturate(1.3); }
  .tgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 10px; margin: 6px 4px 4px; }
  .tcard { border: 2px solid transparent; border-radius: 14px; padding: 0; background: none; cursor: pointer; text-align: left; position: relative; }
  .tcard.on { border-color: var(--primary); }
  .tprev { height: 74px; border-radius: 11px; padding: 9px; display: flex; flex-direction: column; gap: 5px; overflow: hidden; background-size: cover; background-position: center; box-shadow: inset 0 0 0 1px rgba(127,127,127,.25); }
  .tprev i { display: block; height: 9px; border-radius: 4px; }
  .tprev .tp { flex: 1; border-radius: 7px; padding: 6px; display: flex; flex-direction: column; gap: 4px; }
  .tprev .tp i { height: 5px; width: 70%; opacity: .8; } .tprev .tp i + i { width: 45%; }
  .tname { display: flex; align-items: center; gap: 6px; padding: 6px 4px 2px; font-weight: 500; font-size: 13px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .tname small { color: var(--text2); font-weight: 400; }
  .tbtns { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 4px 4px; }
  .btn.sm { height: 34px; padding: 0 14px; font-size: 13px; }
  .btn.danger { background: var(--e-bg); color: var(--e); }
  .ted { margin-top: 14px; padding: 14px; border-radius: 14px; border: 1px dashed var(--line); }
  .ted .trow { display: flex; align-items: center; gap: 10px; padding: 5px 0; flex-wrap: wrap; }
  .ted .trow > span { flex: 1 1 150px; font-size: 13px; }
  .ted .trow > span small { display: block; color: var(--text2); font-size: 11px; }
  .ted input[type=text] { flex: 1 1 200px; height: 36px; border-radius: 8px; border: 1px solid var(--line); background: var(--paper); color: var(--text); padding: 0 10px; font: inherit; min-width: 0; }
  .ted input[type=color] { width: 46px; height: 32px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); padding: 2px; cursor: pointer; }
  .ted input[type=range] { flex: 1 1 140px; accent-color: var(--primary); }
  .ted select { height: 36px; border-radius: 8px; border: 1px solid var(--line); background: var(--paper); color: var(--text); padding: 0 8px; font: inherit; }
  .tsub { font-size: 12px; color: var(--text2); margin: 14px 4px 0; text-transform: uppercase; letter-spacing: .05em; font-weight: 600; }
  .toast { position: fixed; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 2147483647; background: var(--text); color: var(--paper); padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 500; box-shadow: 0 8px 24px rgba(0,0,0,.25); animation: vpnin .3s cubic-bezier(.2,.9,.3,1.3) both; max-width: calc(100vw - 32px); }
  .tin { flex: 0 1 260px; min-width: 0; height: 36px; border-radius: 8px; border: 1px solid var(--line); background: var(--paper); color: var(--text); padding: 0 10px; font: inherit; }
  .cgrid2 { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 0 18px; }
  .seg { flex-wrap: wrap; }

  /* ---- 3D-наклон карточек ---- */
  .tilt { position: relative; transition: transform .12s ease-out; will-change: transform; transform-style: preserve-3d; }
  .tilt::before { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; z-index: 2;
    background: radial-gradient(circle at var(--gx, 50%) var(--gy, 50%), rgba(255,255,255,.28), transparent 60%); mix-blend-mode: soft-light; }
  .root.dark .tilt::before { background: radial-gradient(circle at var(--gx, 50%) var(--gy, 50%), rgba(255,255,255,.14), transparent 60%); mix-blend-mode: screen; }

  .banner h1 { font: 500 24px/1.25 var(--fonth, 'Unbounded Variable', Unbounded, 'Inter Variable', sans-serif); margin: 0; letter-spacing: -.01em; }
  .banner .who { margin-top: 6px; font-size: 15px; color: var(--text2); font-weight: 500; }
  .banner .acts { position: absolute; top: 18px; right: 18px; display: flex; gap: 8px; }
  .sq { width: 38px; height: 38px; border-radius: 8px; border: 1px solid var(--line); background: var(--paper); display: grid; place-items: center; cursor: pointer; color: var(--text); }
  .sq:hover { background: var(--cyan); }
  .sq svg { width: 18px; height: 18px; }

  .tabs { display: flex; gap: 8px; overflow-x: auto; margin-bottom: 16px; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tab { flex: none; height: 38px; padding: 0 24px; border-radius: 8px; border: 1px solid var(--line); background: var(--paper); font-weight: 500; cursor: pointer; }
  .tab:hover { background: var(--cyan); }
  .tab.on { background: var(--primary); border-color: var(--primary); color: var(--on, #fff); }

  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 16px; }
  .kpi { background: var(--paper); border-radius: 16px; padding: 16px 18px; }
  .kpi b { display: block; font: 500 28px/1.15 'Unbounded Variable', Unbounded, sans-serif; font-variant-numeric: tabular-nums; }
  .kpi span { display: block; margin-top: 4px; font-size: 13px; color: var(--text2); }
  .kpi .sub { font-size: 12px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .grid2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; margin-bottom: 16px; align-items: start; }
  .grid2 > *, .subjects > *, .kpis > * { min-width: 0; }
  .section { background: var(--paper); border-radius: 20px; padding: 16px; margin-bottom: 16px; }
  .grid2 .section { margin-bottom: 0; }
  .shead { background: var(--head); border-radius: 8px; padding: 10px 14px; text-align: center; font-weight: 600; margin-bottom: 14px; position: relative; }
  .shead button { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); border: 0; background: var(--paper); border-radius: 6px; padding: 4px 10px; font-size: 12px; font-weight: 500; color: var(--link); cursor: pointer; }

  .bars { display: grid; grid-template-columns: repeat(10, 1fr); gap: 6px; align-items: end; height: 150px; padding: 0 4px; }
  .bar { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 4px; }
  .bar i { display: block; width: 100%; max-width: 40px; border-radius: 6px 6px 3px 3px; min-height: 3px; }
  .bar small { font-size: 12px; color: var(--text2); font-variant-numeric: tabular-nums; font-weight: 500; }
  .bar em { font-style: normal; font-size: 12px; font-weight: 600; min-height: 16px; }

  .t-a { color: var(--a); } .t-b { color: var(--b); } .t-c { color: var(--c); } .t-d { color: var(--d); } .t-e { color: var(--e); } .t-n { color: var(--n); } .t-abs { color: var(--abs); }
  .bg-a { background: var(--a); } .bg-b { background: var(--b); } .bg-c { background: var(--c); } .bg-d { background: var(--d); } .bg-e { background: var(--e); }
  .pill { display: inline-grid; place-items: center; min-width: 32px; height: 28px; padding: 0 7px; border-radius: 8px; font-weight: 600; font-size: 14px; font-variant-numeric: tabular-nums; flex: none; }
  .p-a { background: var(--a-bg); color: var(--a); } .p-b { background: var(--b-bg); color: var(--b); } .p-c { background: var(--c-bg); color: var(--c); }
  .p-d { background: var(--d-bg); color: var(--d); } .p-e { background: var(--e-bg); color: var(--e); } .p-n { background: var(--n-bg); color: var(--n); } .p-abs { background: var(--abs-bg); color: var(--abs); }

  .rows .row { display: flex; align-items: center; gap: 12px; padding: 9px 4px; border-top: 1px solid var(--head-soft); }
  .rows .row:first-child { border-top: 0; padding-top: 0; }
  .row .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row .lbl { font-size: 12px; color: var(--text2); display: block; }
  .muted { color: var(--text2); font-size: 13px; }

  .subjects { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 12px; }
  .subj { border: 1px solid var(--line); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
  .subj-top { display: flex; align-items: center; gap: 10px; background: var(--head-soft); padding: 10px 14px; }
  .subj-name { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .avg { font: 500 18px/1 'Unbounded Variable', Unbounded, sans-serif; font-variant-numeric: tabular-nums; }
  .trend { font-size: 13px; width: 14px; text-align: center; }
  .subj-body { padding: 10px 14px 12px; }
  .subj-meta { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: var(--text2); }
  .subj-meta b { color: var(--text); font-weight: 600; }
  .marks { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 10px; }
  .marks .pill { min-width: 28px; height: 26px; font-size: 13px; border-radius: 7px; }
  .spark { display: block; width: 100%; height: 40px; margin-top: 8px; }

  .center { text-align: center; padding: 48px 16px; color: var(--text2); background: var(--paper); border-radius: 20px; }
  .progress { height: 6px; background: var(--head); border-radius: 3px; overflow: hidden; margin: 16px auto 0; max-width: 240px; }
  .progress i { display: block; height: 100%; background: var(--primary); transition: width .2s; }
  .note { font-size: 12px; color: var(--text2); margin: 4px 4px 0; line-height: 1.55; }

  .page.emb { padding: 16px 0 0; }
  .page.emb .section { margin-bottom: 0; }
  .views { display: flex; gap: 4px; padding: 4px; background: var(--paper); border-radius: 12px; margin-bottom: 16px; overflow-x: auto; scrollbar-width: none; }
  .views::-webkit-scrollbar { display: none; }
  .view { flex: 1 0 auto; height: 38px; padding: 0 16px; border: 0; border-radius: 8px; background: transparent; font-weight: 500; cursor: pointer; color: var(--text2); white-space: nowrap; }
  .view:hover { background: var(--cyan); color: var(--text); }
  .view.on { background: var(--primary); color: var(--on, #fff); }

  .wk { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
  .wk b { flex: 1; text-align: center; font-weight: 600; }
  .days { display: flex; gap: 6px; overflow-x: auto; margin-bottom: 16px; scrollbar-width: none; padding-bottom: 2px; }
  .days::-webkit-scrollbar { display: none; }
  .day { flex: 1 1 0; min-width: 46px; max-width: 120px; display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 8px 6px 7px; border-radius: 12px; border: 1px solid var(--line); background: var(--paper); cursor: pointer; }
  .day:hover { background: var(--cyan); }
  .day small { font-size: 12px; color: var(--text2); text-transform: capitalize; }
  .day b { font: 500 18px/1.2 'Unbounded Variable', Unbounded, sans-serif; }
  .day em { font-style: normal; font-size: 11px; color: var(--text2); min-height: 15px; }
  .day.today { border-color: var(--primary); }
  .day.on { background: var(--primary); border-color: var(--primary); color: var(--on, #fff); }
  .day.on small, .day.on em { color: var(--on, #fff); opacity: .8; }
  .hwday + .hwday { margin-top: 18px; }
  .hwday h3 { margin: 0 0 8px; font-size: 15px; font-weight: 600; }
  .hw { display: flex; gap: 12px; padding: 12px 4px; border-top: 1px solid var(--head-soft); }
  .hwday h3 + .hw, .hw:first-child { border-top: 0; padding-top: 4px; }
  .hw .n { flex: none; width: 28px; height: 28px; border-radius: 8px; background: var(--head-soft); display: grid; place-items: center; font-size: 13px; font-weight: 600; color: var(--text2); }
  .hw .grow { flex: 1; min-width: 0; }
  .hw .subj-t { font-weight: 600; display: flex; align-items: center; gap: 8px; }
  .hw .subj-t .pill { height: 22px; min-width: 26px; font-size: 12px; border-radius: 6px; }
  .hw .txt { margin-top: 3px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .hw .txt a { color: var(--link); }

  .vpn-pop { position: fixed; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 2147483647;
    width: min(440px, calc(100vw - 24px)); background: var(--paper); color: var(--text); border-radius: 18px; padding: 16px 18px;
    box-shadow: 0 16px 48px rgba(0,0,0,.28), 0 0 0 1px var(--line); animation: vpnin .4s cubic-bezier(.2,.9,.3,1.3) both; }
  @keyframes vpnin { from { opacity: 0; transform: translate(-50%, 24px) scale(.95); } }
  .vpn-top { display: flex; gap: 12px; align-items: flex-start; }
  .vpn-top > div { flex: 1; } .vpn-top b { font-weight: 600; }
  .vpn-ico { font-size: 26px; line-height: 1; }
  .vpn-x { border: 0; background: none; width: 30px; height: 30px; display: grid; place-items: center; cursor: pointer; color: var(--text2); margin: -6px -8px 0 0; }
  .vpn-x svg { width: 16px; height: 16px; }
  .vpn-pop p { margin: 10px 0 14px; font-size: 13px; color: var(--text2); }
  .vpn-btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .cd { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 10px; font-size: 14px; font-weight: 500; }
  .cd:empty { display: none; }
  .cdbar { flex: 0 1 180px; height: 8px; border-radius: 4px; background: rgba(255,255,255,.55); overflow: hidden; position: relative; }
  .root.dark .cdbar { background: rgba(255,255,255,.12); }
  .cdbar b { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #6FE3C8, #4982DD, #C59BFF); }
  .fx .cdbar b { background-size: 200% 100%; animation: cdmove 4s linear infinite; }
  @keyframes cdmove { to { background-position: -200% 0; } }

  .cgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px; }
  .cs { display: flex; align-items: center; gap: 8px; justify-content: space-between; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--paper); cursor: pointer; text-align: left; }
  .cs span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .cs:hover { background: var(--cyan); }
  .cs.on { border-color: var(--primary); box-shadow: 0 0 0 2px var(--primary) inset; }
  .crow { margin-top: 14px; } .crow .lbl { display: block; font-size: 12px; color: var(--text2); margin-bottom: 6px; }
  .cres { display: flex; align-items: center; gap: 16px; margin-top: 16px; padding: 14px; border-radius: 14px; background: var(--page); flex-wrap: wrap; }
  .cres > div:not(.arrow) { display: flex; flex-direction: column; gap: 2px; min-width: 130px; }
  .cres .lbl { font-size: 12px; color: var(--text2); }
  .cres .big { font: 500 30px/1.15 'Unbounded Variable', Unbounded, sans-serif; font-variant-numeric: tabular-nums; }
  .cres .arrow { font-size: 22px; color: var(--text2); }
  .ckeys { display: grid; grid-template-columns: repeat(10, 1fr); gap: 6px; }
  .ck { height: 42px; border-radius: 10px; border: 0; cursor: pointer; font-weight: 700; font-size: 16px; color: var(--text);
    background: hsla(var(--h), 85%, 50%, .28); transition: transform .12s; }
  .ck:hover { background: hsla(var(--h), 85%, 50%, .42); } .ck:active { transform: scale(.92); }
  .cadd-pill { border: 0; cursor: pointer; gap: 2px; } .cadd-pill small { opacity: .6; margin-left: 3px; }
  .btn.sm { height: 28px; padding: 0 10px; font-size: 12px; }
  .ctable { overflow-x: auto; }
  .ctable table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  .ctable th, .ctable td { padding: 9px 8px; border-top: 1px solid var(--head-soft); text-align: center; white-space: nowrap; }
  .ctable thead th { border-top: 0; font-size: 12px; font-weight: 500; color: var(--text2); }
  .ctable tbody th { text-align: left; display: flex; align-items: center; gap: 8px; } .ctable tbody th small { color: var(--text2); font-weight: 400; }
  .ctable td b { font-size: 16px; }
  @media (max-width: 600px) { .ckeys { grid-template-columns: repeat(5, 1fr); } .cres .big { font-size: 24px; } }

  .row.fresh { background: linear-gradient(90deg, rgba(241,67,67,.10), transparent); border-radius: 8px; }
  .newtag { display: inline-block; padding: 1px 7px; margin-left: 6px; border-radius: 6px; background: #F14343; color: #fff; font-size: 11px; font-weight: 600; vertical-align: middle; }
  .fab[data-badge]:not([data-badge=""])::after { content: attr(data-badge); position: absolute; top: -6px; right: -6px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: #F14343; color: #fff; font: 700 12px/22px Inter, sans-serif; text-align: center; }
  .btn { display: inline-flex; align-items: center; height: 38px; padding: 0 18px; border-radius: 8px; border: 0; background: var(--primary); color: var(--on, #fff); font-weight: 500; text-decoration: none; cursor: pointer; white-space: nowrap; }
  .btn.ghost { background: var(--paper); color: var(--text); border: 1px solid var(--line); }
  .btn:disabled { opacity: .5; cursor: default; }
  .view.dot::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: var(--e); vertical-align: middle; }
  .set { display: flex; align-items: center; gap: 12px 16px; flex-wrap: wrap; padding: 6px 4px; }
  .set .grow { flex: 1 1 180px; }
  .set .lbl { font-size: 12px; color: var(--text2); display: block; margin-top: 2px; }
  .seg { display: flex; gap: 4px; padding: 3px; background: var(--page); border-radius: 10px; }
  .seg button { height: 34px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; cursor: pointer; font-weight: 500; color: var(--text2); white-space: nowrap; }
  .seg button.on { background: var(--paper); color: var(--text); box-shadow: 0 1px 3px rgba(0,0,0,.12); }

  @media (max-width: 900px) {
    .kpis { grid-template-columns: repeat(2, 1fr); }
    .grid2 { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 600px) {
    .banner { padding: 18px 96px 18px 18px; border-radius: 16px; }
    .banner h1 { font-size: 18px; }
    .banner .who { font-size: 13px; }
    .banner .acts { top: 14px; right: 12px; gap: 6px; }
    .kpi { padding: 12px 14px; }
    .kpi b { font-size: 22px; }
    .section { padding: 12px; border-radius: 16px; }
    .tab { padding: 0 16px; }
    .view { padding: 0 10px; font-size: 13px; }
    .views { display: grid; grid-template-columns: 1fr 1fr; }
    .page.emb { padding: 12px 16px 0; }
    .seg button { padding: 0 10px; font-size: 13px; }
    .subjects { grid-template-columns: 1fr; }
    .bars { height: 120px; gap: 4px; }
  }
  `;

  const ICON_CHART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>';
  const ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const ICON_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
  const ICON_RT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
  const ICON_R ='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>';

  function makeHost(id) {
    const h = document.createElement('div');
    h.id = id;
    const sh = h.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>${CSS}</style><div class="root"></div>`;
    const root = sh.querySelector('.root');
    applyRoot(root);
    ROOTS.push(root);
    return { host: h, root };
  }

  let fabHost, fab, pageHost, page;
  const V = { open: false, container: null, hidden: [], activeNav: [] };

  function mount() {
    if (fabHost || !document.body) return;
    const f = makeHost('ediary-stats');
    fabHost = f.host;
    f.root.innerHTML = `<button class="fab wait" aria-label="Дневник++" title="Дневник++">${ICON_CHART}</button>`;
    fab = f.root.querySelector('.fab');
    fab.addEventListener('click', open);
    document.body.appendChild(fabHost);

    const p = makeHost('ediary-stats-page');
    pageHost = p.host;
    p.root.innerHTML = '<div class="page"></div>';
    page = p.root.querySelector('.page');
    page.addEventListener('click', onPageClick);
    page.addEventListener('input', onPageInput);
    page.addEventListener('change', onPageInput);
    tiltInit(page);
    updateFab();
  }

  function updateFab() {
    if (!fab) return;
    fab.classList.toggle('wait', !currentToken());
    const hasOther = document.getElementById('ediary-stats-inline')?.isConnected || document.querySelector('.ediary-stats-nav');
    fab.style.display = V.open || hasOther ? 'none' : '';
  }

  // ---------- Свой логотип вместо логотипа сайта (настройка «Логотип») ----------
  // Картинка встроена в скрипт (WebP, 344×80), чтобы не зависеть от внешних ссылок
  const LOGO = 'data:image/webp;base64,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';
  const LOGO_DARK = 'data:image/webp;base64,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'; // серый вариант для тёмной темы
  // Для своих тем — без фона: смайлик картинкой, а надпись — маской, которую красим в цвет текста темы
  const LOGO_EMOJI = 'data:image/webp;base64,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';
  const LOGO_TEXT = 'data:image/webp;base64,UklGRiAFAABXRUJQVlA4WAoAAAAQAAAAzwAATwAAQUxQSLMEAAARoNZse97IehjUQWAZQVsEMYKdagCkUwAjaxE4WgBH1hBIGHQJrFwE3WgAWC6BuAzeH/5Imkj7vXsiYgLwf2w/sOgDW1ptvjr3ta+/RYwCIDyWLexoGimfOurFtwcfTN3408KGN4YkH27imwO80a8SC2covAzfHmvfBJ1QOq0yterMSaSEzsij1IUS0BxVYzpdF1SN6cxTZnfMvchop3JPh0joEqETap/TfCVoXcL1ic4lKjOaV32+60RNKeG2ieGSIVl7q3XnbiL1HKzRxt32icbmrI4al+v6qKaSmhKuyRiSaxEkIhKI65QdGABwp4qE/4hkp5Gmj14i/nQTkRpPiD/d96trfVicyIdmhhfPkJR3VvLeYhpxpDsLQIQj0ua2tueRu8W5PEUbYkXXI7IXXWDeMEOP7IYkoCyym/C0LhEOWF5hOAAQhJIN8Zw659oBcxxyuCrA6hw6sxDnRgpfTpOEb7EiQRLA9l4kyOXDNeGco/0ssqDTgGsKdB+Ry4YUuWzIIJaun/L+hjW9eACorxMYymuSUl7sLIcCq4GrKjCJQWavqbvMfi4DD7LMDFiV76PGFiHISQA2zsyhC/wB6PoCqyKLrE05ZLsJuKqi1vNVtZ5HxpQZOwe40zPcci8egLyzjCC+LFv0PHIs76IylRm3iP2hjAedqlQJduE0zZqU8B8B4GJZQvgWixIkC3Q4YAVP7stpCwjl/RZAhdajDDvX10ClfFuE030/SXa2BkQbWsSb4XaqUCnfY1G1f0MBtVgDeDMQEdmWAUBN42EKeOeIyEqU4dNNTEIzEJGVyDYDEdkjFkPBORpalLxhHbEQyAuGOZnA40kCYAITBb7hE9+VPz/6/ffG3xy/7EtO/30PkCzR9pedSnWdEpmdzu4zteo6JXI6qxJPh5zapyplOr3NKB2rOiWPuRcZ7VRupxKap4Rm61LBvr52ZFJqSPkmUXVjr/WZDEuRSZxdoutzrkmcgtWvnetZwvWRcTcRaZuzOmpcRniXIJmofItVtZ4DAHd9QvdI2tT7wAGADzYjEDdzqVECAD8PKYnkpX+M8MOEc4slNaLQJARxJHmQc7SeIblxKtoQHiL8EelBlzXuMe9vTVlrsajyRNcj29rI6DJ/RFbdI/GgF4usvJcp+xAzoEx5viyJQp24HnLbe9SV1cRyggSA7YM+69yGREk9yEe0npftPMfKQnB5iqwqu6OQJIDaTQkuS5ENLk/7KDjnXAgSCXLZUPI8chQE58IRa3MHTLSHMpr0wU65yKyLPitMdE9CCLFrnE4MMnstEOGAEiXlp5tY20VPCbJoQ/tcTQyAPk/pkU2YfpJEkpOILLI2J3yLIgnADGxlzY2VCWJFuJhc1wPAZ/0YeRczwcm53t8wDZfzyjD0GRW9WJTt6JRSI4/C/jHoBpFSrEzQfiYzYI6N0yvj7naqUNV2YMB24BNwon4L1N0oAVTmDQ/anG8ngaq2npdU9bvFPOT5LOBOrQtoBiKyLQBL5Q0A8G4kGg0HUFO5mwVoLkTkWoYExePQsplGjnmwC3I58wuG2GqU2gQAxpCsHUrraGbB8O04V34x35TfH4wVMTYJogjim+jfYQEAVlA4IEYAAABwBgCdASrQAFAAPikUiUOhoSEQRAAYAoS0t3C6SAAntsReIKjntiLxBUc9sReIKjntiLxBUc9sReIKegAA/v/e7gAAAAAA';
  // На сайте логотип = ссылка data-testid="side-menu-logo" (меню) или "header-logo" (мобильная шапка):
  // внутри круглая иконка <svg>, а следом отдельный <svg> с надписью «Электронная школа». Прячем оба, ставим картинку.
  const LOGO_LINKS = 'a[data-testid="side-menu-logo"], a[data-testid="header-logo"]';
  function placeLogo() {
    const custom = SET.logo !== 'site', T = theme();
    const mode = !custom ? '' : T ? 't' + T.colors.text : isDark() ? 'd' : 'l'; // логотип меняется вместе с темой
    for (const a of document.querySelectorAll(LOGO_LINKS)) {
      const next = a.nextElementSibling;
      const mark = next && next.tagName.toLowerCase() === 'svg' ? next : null;
      const icon = a.querySelector(':scope > svg');
      let el = a.querySelector(':scope > .eds-logo');
      if (el && el.dataset.m !== mode) { el.remove(); el = null; }
      if (mode && !el) {
        if (T) {
          el = document.createElement('span');
          el.setAttribute('role', 'img');
          el.setAttribute('aria-label', 'Электронный Недодневник');
          el.style.cssText = 'display:flex;align-items:center;height:52px;max-width:100%;';
          const em = document.createElement('img');
          em.src = LOGO_EMOJI; em.alt = '';
          em.style.cssText = 'height:52px;width:auto;display:block;flex:none;';
          const tx = document.createElement('span');
          const mk = `url("${LOGO_TEXT}") center / contain no-repeat`;
          tx.style.cssText = `display:block;height:52px;width:${Math.round(208 * 52 / 80)}px;flex:none;background:${T.colors.text};-webkit-mask:${mk};mask:${mk};`;
          el.append(em, tx);
        } else {
          el = document.createElement('img');
          el.alt = 'Электронный Недодневник';
          el.src = isDark() ? LOGO_DARK : LOGO;
          el.style.cssText = 'height:52px;width:auto;max-width:100%;display:block;border-radius:8px;';
        }
        el.className = 'eds-logo';
        el.dataset.m = mode;
        a.appendChild(el);
      }
      for (const x of [icon, mark]) if (x && x.style.display !== (custom ? 'none' : '')) x.style.display = custom ? 'none' : '';
    }
  }

  // ---- Свой заголовок сайта: «Электронный дневник» в шапке и в названии вкладки ----
  const SITE_TITLE = 'Электронный дневник';
  let origDocTitle = null;
  function placeTitle() {
    const want = (SET.title || '').trim();
    for (const el of document.querySelectorAll('header *, .MuiAppBar-root *, h1, h2, h3, h4, h5, h6, .MuiTypography-root, [data-eds-title]')) {
      if (el.childElementCount || el.closest('.eds-logo')) continue;
      const orig = el.dataset.edsTitle;
      if (orig == null && el.textContent.trim() !== SITE_TITLE) continue;
      if (orig == null) el.dataset.edsTitle = el.textContent;
      const txt = want || el.dataset.edsTitle;
      if (el.textContent !== txt) el.textContent = txt;
    }
    if (want) {
      if (document.title !== want) { if (origDocTitle == null) origDocTitle = document.title; document.title = want; }
    } else if (origDocTitle != null) { document.title = origDocTitle; origDocTitle = null; }
  }

  // ---------- Кнопка «Домашние задания» рядом с «Текущие уроки» / «Итоговые отметки» ----------
  // Это две MUI-кнопки (contained = выбрана, outlined = нет). Наша — копия; при выборе меняемся с ними классами,
  // прячем содержимое под рядом кнопок и показываем домашние задания на его месте.
  const EM = { open: false, btn: null, group: null, row: null, host: null, page: null, hidden: [], saved: [] };
  const btnSpan = b => b.querySelector('.MuiTypography-root') || b.querySelector('span:not(.MuiTouchRipple-root)');
  function placeHwTab() {
    const fin = [...document.querySelectorAll('button')].find(b => !b.classList.contains('eds-hw-tab') && b.textContent.trim() === 'Итоговые отметки');
    if (!fin || !fin.parentElement || fin.parentElement.querySelector(':scope > .eds-hw-tab')) return;
    const group = fin.parentElement;
    const outl = [...group.children].find(b => b.classList.contains('MuiButton-outlined')) || fin;
    const btn = outl.cloneNode(true);
    btn.classList.add('eds-hw-tab');
    btn.type = 'button';
    btn.removeAttribute('data-testid');
    btn.removeAttribute('id');
    btn.querySelectorAll('.MuiTouchRipple-root').forEach(r => { r.innerHTML = ''; });
    const sp = btnSpan(btn);
    if (sp) sp.textContent = 'Домашние задания';
    btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); if (!EM.open) embedEnter(btn); });
    group.style.flexWrap = 'wrap';
    group.appendChild(btn);
  }

  async function embedEnter(btn) {
    if (V.open) close();
    const group = btn.parentElement;
    const row = group && group.parentElement && group.parentElement.parentElement;
    if (!row || !row.parentElement) return;
    const sibs = [...group.children].filter(b => b !== btn && b.tagName === 'BUTTON');
    const tpl = b => (b ? [b.className, btnSpan(b) ? btnSpan(b).className : ''] : null);
    const on = tpl(sibs.find(b => b.classList.contains('MuiButton-contained')));
    const off = tpl(sibs.find(b => b.classList.contains('MuiButton-outlined')));
    EM.saved = [];
    const setCls = (b, t, extra) => {
      if (!t) return;
      const sp = btnSpan(b);
      EM.saved.push([b, b.className]);
      b.className = t[0] + (extra || '');
      if (sp && t[1]) { EM.saved.push([sp, sp.className]); sp.className = t[1]; }
    };
    sibs.forEach(b => setCls(b, off));
    setCls(btn, on, ' eds-hw-tab');
    Object.assign(EM, { open: true, btn, group, row });
    if (!EM.host) {
      const h = makeHost('ediary-stats-hw');
      EM.host = h.host;
      h.root.innerHTML = '<div class="page emb"></div>';
      EM.page = h.root.querySelector('.page');
      EM.page.addEventListener('click', onPageClick);
      EM.page.addEventListener('input', onPageInput);
      EM.page.addEventListener('change', onPageInput);
      tiltInit(EM.page);
    }
    row.insertAdjacentElement('afterend', EM.host);
    embedHide();
    if (!S.base && currentToken()) { try { await resolveBase(); } catch (e) { /* ниже */ } }
    if (!EM.open) return;
    if (!(currentToken() && S.base)) { EM.page.innerHTML = '<div class="center">Дневник ещё загружается. Подождите пару секунд и нажмите снова.</div>'; return; }
    loadHw();
  }
  function embedHide() {
    const hide = el => {
      if (el === EM.host || EM.hidden.some(h => h.el === el)) return;
      EM.hidden.push({ el, display: el.style.display });
      el.style.display = 'none';
    };
    for (const el of EM.row.children) if (!el.contains(EM.group)) hide(el); // переключатель недель
    for (let el = EM.row.nextElementSibling; el; el = el.nextElementSibling) hide(el); // уроки / итоговые отметки
  }
  function embedExit() {
    if (!EM.open) return;
    EM.open = false;
    EM.saved.forEach(([el, cls]) => { el.className = cls; });
    EM.hidden.forEach(h => { h.el.style.display = h.display; });
    EM.saved = []; EM.hidden = [];
    if (EM.host) EM.host.remove();
  }
  // Нажали «Текущие уроки» / «Итоговые отметки» или ушли в меню — возвращаем страницу сайта
  document.addEventListener('click', e => {
    if (!EM.open || !e.target.closest) return;
    const b = e.target.closest(`button, ${MENU_A}`);
    if (b && b !== EM.btn && (EM.group.contains(b) || b.matches(MENU_A))) embedExit();
  }, true);

  // ---------- Цветные отметки в таблице дневника (настройка «Цветные отметки») ----------
  // 10 — зелёный, 9 — с желтизной, 5 — жёлтый, 1 — алый; прозрачность 70 %. «8/9» — по среднему.
  function markColor(txt) {
    const m = /^(\d{1,2})(?:\s*\/\s*(\d{1,2}))?$/.exec(txt);
    if (!m) return '';
    const vals = [m[1], m[2]].filter(Boolean).map(Number).filter(v => v >= 1 && v <= 10);
    if (!vals.length) return '';
    const v = vals.reduce((a, b) => a + b, 0) / vals.length;
    return `hsla(${Math.round((v - 1) / 9 * 120)}, 85%, 50%, .3)`;
  }
  // На сайте: в таблице дня колонка «Отметка»; в её ячейке по блоку на каждый урок (между ними <hr>)
  function colPos(row, cell) {
    let pos = 0;
    for (const c of row.children) { if (c === cell) return pos; pos += c.colSpan || 1; }
    return -1;
  }
  function cellAt(row, pos) {
    let p = 0;
    for (const c of row.children) { if (p === pos) return c; p += c.colSpan || 1; if (p > pos) return null; }
    return null;
  }
  const blocksOf = td => { const b = [...td.children].filter(el => el.tagName !== 'HR' && el.getAttribute('role') !== 'separator'); return b.length ? b : [td]; };
  function paintCell(el, txt, isNew) {
    const key = `${txt}|${SET.fx !== 'off' ? 'fx' : ''}|${SET.marks}|${isNew ? 'new' : ''}`;
    if (el.dataset.edsMark === key) return;
    el.dataset.edsMark = key;
    el.style.backgroundColor = SET.marks !== 'off' ? markColor(txt) : ''; // пусто — вернётся цвет сайта
    el.classList.toggle('eds-ten', SET.marks !== 'off' && SET.fx !== 'off' && txt === '10');
    el.classList.toggle('eds-new', !!isNew);
  }
  function colorMarks(force) {
    if (force) document.querySelectorAll('[data-eds-mark]').forEach(el => { delete el.dataset.edsMark; });
    for (const th of document.querySelectorAll('thead th')) {
      const head = th.textContent.trim();
      const table = th.closest('table');
      if (!table) continue;
      if (head === 'Отметка') { // таблица дня: «Четверг 10.12.2026» → день, колонка «Предмет» → предмет
        const pos = colPos(th.parentElement, th);
        const dm = /(\d{2})\.(\d{2})\.(\d{4})/.exec(table.tHead ? table.tHead.textContent : '');
        const dk = dm ? `${dm[3]}-${dm[2]}-${dm[1]}` : '';
        const subjTh = [...table.querySelectorAll('thead th')].find(x => x.textContent.trim() === 'Предмет');
        const spos = subjTh ? colPos(subjTh.parentElement, subjTh) : -1;
        for (const body of table.tBodies) for (const tr of body.rows) {
          const td = cellAt(tr, pos);
          if (!td) continue;
          const sb = spos >= 0 && cellAt(tr, spos) ? blocksOf(cellAt(tr, spos)) : [];
          blocksOf(td).forEach((el, i) => {
            const txt = el.textContent.trim();
            const subj = sb[i] ? sb[i].textContent.trim().replace(/^\d+\.\s*/, '') : '';
            paintCell(el, txt, !!(dk && subj && txt && S.newMarks.size && isNewShort(`${dk}|${subj}|${txt}`)));
          });
        }
      } else if (head === 'Предмет' && [...th.parentElement.children].some(x => /четверт|полугод|^год/i.test(x.textContent.trim()))) {
        // «Итоговые отметки»: Предмет | I четверть | … | Год
        for (const body of table.tBodies) for (const tr of body.rows) [...tr.cells].slice(1).forEach(td => paintCell(td, td.textContent.trim(), false));
      }
    }
  }

  // Кнопка «Статистика» под датой недели («7 - 11 декабря 2026»)
  const RE_WEEK = /^\d{1,2}(\s+[а-яё]+)?(\s+\d{4})?\s*[-–—]\s*\d{1,2}\s+[а-яё]+\s+\d{4}$/i;
  function placeInline() {
    const old = document.getElementById('ediary-stats-inline');
    if (old && old.isConnected) return;
    const label = [...document.querySelectorAll('span.MuiTypography-root')].find(s => RE_WEEK.test(s.textContent.trim()));
    if (!label) return;
    const btn = document.createElement('button');
    btn.id = 'ediary-stats-inline';
    btn.type = 'button';
    btn.innerHTML = `<span style="display:inline-flex;width:16px;height:16px">${ICON_CHART}</span><span>Дневник++</span>`;
    btn.style.cssText = 'display:flex;align-items:center;gap:8px;margin:12px auto 0;height:36px;padding:0 22px;border-radius:8px;border:0;'
      + 'background:var(--eds-primary,#4982DD);color:var(--eds-on,#fff);font-family:inherit;font-size:14px;font-weight:500;line-height:1;'
      + 'cursor:pointer;-webkit-tap-highlight-color:transparent;';
    btn.addEventListener('click', open);
    (label.parentElement || label).insertAdjacentElement('afterend', btn);
  }

  // На телефоне меню сайта — выезжающая панель (MUI Drawer), которая рисуется в конце <body>, а не внутри <nav>
  const MENU_A = 'nav a, .MuiDrawer-paper a';
  const MENU_ITEMS = 'nav a.MuiListItemButton-root, .MuiDrawer-paper a.MuiListItemButton-root';
  const MENU_ACTIVE = 'nav a.active, .MuiDrawer-paper a.active';
  // Закрыть выезжающее меню (как делают пункты самого сайта): клик по затемнению
  function closeDrawer() {
    for (const bd of document.querySelectorAll('.MuiDrawer-root.MuiModal-root .MuiBackdrop-root')) {
      if (getComputedStyle(bd).visibility !== 'hidden' && getComputedStyle(bd).opacity !== '0') bd.click();
    }
  }

  // Пункты «Дневник++» и «Калькулятор отметок» в боковом меню (на сайте два меню — обычное и мобильное, добавляем в оба)
  const NAV_ITEMS = [
    { cls: 'ediary-main-nav', title: 'Дневник++', view: 'stats',
      icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>' },
    { cls: 'ediary-calc-nav', title: 'Калькулятор отметок', view: 'calc',
      icon: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M8.5 6.5h7M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5v3.5M8.5 18h.01M12 18h.01"/></svg>' },
  ];
  function placeSidebar() {
    for (const ul of new Set([...document.querySelectorAll(MENU_ITEMS)].map(a => a.closest('ul')).filter(Boolean))) {
      for (const it of NAV_ITEMS) {
        if (ul.querySelector(`:scope > .${it.cls}`)) continue;
        const lis = [...ul.querySelectorAll(':scope > li:not(.ediary-stats-nav)')];
        const li = lis[lis.length - 1];
        if (!li || !li.querySelector('a')) continue;
        const item = li.cloneNode(true);
        item.classList.add('ediary-stats-nav', it.cls);
        item.removeAttribute('data-testid');
        item.removeAttribute('id');
        const a = item.querySelector('a');
        a.removeAttribute('href');
        a.removeAttribute('aria-current');
        a.removeAttribute('data-discover');
        a.classList.remove('active', 'Mui-selected');
        a.setAttribute('role', 'button');
        a.style.cursor = 'pointer';
        const title = item.querySelector('h5, .MuiListItemText-primary');
        if (title) title.textContent = it.title;
        const icon = item.querySelector('.MuiListItemIcon-root');
        if (icon) icon.innerHTML = it.icon;
        a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); closeDrawer(); open(it.view); });
        ul.appendChild(item);
        updateBadges();
      }
    }
    syncNav();
  }

  // Пока открыта статистика — подсвечиваем наш пункт меню, а не «Дневник»
  function syncNav() {
    const ours = [...document.querySelectorAll('.ediary-stats-nav > a')];
    if (V.open) {
      document.querySelectorAll(MENU_ACTIVE).forEach(a => {
        if (ours.includes(a)) return;
        a.classList.remove('active');
        if (!V.activeNav.includes(a)) V.activeNav.push(a);
      });
      ours.forEach(a => a.classList.toggle('active', a.parentElement.classList.contains(S.view === 'calc' ? 'ediary-calc-nav' : 'ediary-main-nav')));
    } else {
      ours.forEach(a => a.classList.remove('active'));
      V.activeNav.forEach(a => a.isConnected && a.classList.add('active'));
      V.activeNav = [];
    }
  }

  // Имя и класс ребёнка из шапки страницы — чтобы было видно, чья статистика
  function who() {
    const m = /обучающегося\s+(\d+\s*«[^»]+»)\s*класса,\s*([^\n]+)/.exec(document.body ? document.body.innerText : '');
    return m ? `${m[2].trim()} · ${m[1].replace(/\s+/g, ' ')} класс` : '';
  }

  // Область содержимого справа от меню; в неё встраиваемся вместо текущей страницы
  function findContainer() {
    const bar = document.querySelector('header.MuiAppBar-root');
    return (bar && bar.parentElement && bar.parentElement.querySelector(':scope > .MuiContainer-root'))
      || document.querySelector('main .MuiContainer-root, .MuiContainer-root');
  }

  function hideSiblings() {
    if (!V.container) return;
    for (const el of V.container.children) {
      if (el === pageHost || V.hidden.some(h => h.el === el)) continue;
      V.hidden.push({ el, display: el.style.display });
      el.style.display = 'none';
    }
  }

  async function open(view) {
    if (typeof view === 'string') S.view = view; // из меню: 'stats' или 'calc'
    embedExit();
    if (!pageHost) mount();
    if (!V.open) {
      V.who = who(); // запомнить до того, как спрячем шапку дневника
      V.container = findContainer();
      if (V.container) {
        page.classList.remove('overlay');
        V.container.appendChild(pageHost);
        hideSiblings();
        window.scrollTo(0, 0);
      } else {
        page.classList.add('overlay');
        document.body.appendChild(pageHost);
        document.documentElement.style.overflow = 'hidden';
      }
      V.open = true;
      updateFab();
    }
    syncNav();
    show();
    setTimeout(markAllSeen, 1500); // открыли Дневник++ — новые отметки считаются просмотренными
  }

  // Показать текущую вкладку: статистика / домашние задания / настройки
  async function show() {
    checkUpdate(false); // тихо, не чаще раза в 6 часов
    if (S.view !== 'settings' && TE.edit) endEdit(); // ушли из редактора темы — черновик не сохраняем
    if (S.view === 'settings') return renderSettings();
    const view = S.view;
    if (!S.base && currentToken()) {
      setPage(shell('<div class="center">Загружаю…</div>'));
      try { await resolveBase(); } catch (e) { /* покажем сообщение ниже */ }
      if (!V.open || S.view !== view) return;
    }
    if (!(currentToken() && S.base)) {
      setPage(shell('<div class="center">Дневник ещё загружается.<br>Подождите пару секунд и нажмите снова. Если не помогает — обновите страницу.</div>'));
      return;
    }
    getActs().then(updateCountdown).catch(() => {});
    if (view === 'hw') return loadHw();
    if (view === 'calc') {
      if (S.data && S.dataBase === S.base) return renderCalc();
      return S.loading ? statsLoading() : refresh();
    }
    if (S.data && S.dataBase === S.base) return render();
    if (S.loading) return statsLoading();
    refresh();
  }

  function setPage(html) {
    const y = page.classList.contains('overlay') ? page.scrollTop : null;
    page.innerHTML = html;
    if (y !== null) page.scrollTop = y;
  }

  function close() {
    if (!V.open) return;
    V.open = false;
    if (TE.edit) endEdit();
    pageHost.remove();
    V.hidden.forEach(h => { h.el.style.display = h.display; });
    V.hidden = [];
    V.container = null;
    document.documentElement.style.overflow = '';
    syncNav();
    updateFab();
  }

  // Переход по любому пункту меню сайта закрывает статистику
  document.addEventListener('click', e => {
    if (!V.open) return;
    const a = e.target.closest && e.target.closest(MENU_A);
    if (a && !a.closest('.ediary-stats-nav')) close();
  }, true);
  window.addEventListener('hashchange', close);

  const errMsg = e => `<div class="center">Не удалось загрузить данные (${esc(e.message)}).<br><br>Обновите страницу и попробуйте снова. Если включён VPN — сайт может его блокировать.</div>`;

  function statsLoading() {
    setPage(shell(`<div class="center">Загружаю отметки за год…<div class="progress"><i style="width:${S.prog}%"></i></div></div>`));
  }

  function refresh() {
    S.prog = 0;
    statsLoading();
    const forBase = S.base;
    const p = load((d, t) => {
      S.prog = Math.round(d / t * 100);
      const b = (S.view === 'stats' || S.view === 'calc') && page.querySelector('.progress i');
      if (b) b.style.width = `${S.prog}%`;
    })
      .then(d => {
        if (S.loading !== p) return;
        S.loading = null;
        if (S.base !== forBase) return refresh(); // ребёнка переключили во время загрузки
        S.data = d; S.dataBase = forBase;
        if (S.quarter === 'auto') S.quarter = currentQuarter(d.quarters);
        if (V.open && S.view === 'stats') render();
        if (V.open && S.view === 'calc') renderCalc();
      })
      .catch(e => {
        if (S.loading !== p) return;
        S.loading = null;
        if (V.open && (S.view === 'stats' || S.view === 'calc')) setPage(shell(errMsg(e)));
        checkVpn(true);
      });
    S.loading = p;
  }

  // Домашние задания показываются в нашем окне (вкладка) и/или встроенными в страницу дневника
  const hwVisible = () => (V.open && S.view === 'hw') || EM.open;
  function hwOut(html) {
    if (V.open && S.view === 'hw') setPage(shell(html));
    if (EM.open && EM.page) EM.page.innerHTML = html;
  }

  // Домашние задания: грузим только нужные недели, а не весь год
  async function loadHw() {
    if (!S.hw || S.hw.base !== S.base) S.hw = { base: S.base, week: null, day: null };
    const hw = S.hw;
    const c = cache();
    if (hw.week && c.dv[hw.week] && c.weeksV) return renderHw();
    hwOut('<div class="center">Загружаю домашние задания…</div>');
    try {
      await getWeeks();
      if (!hw.week) Object.assign(hw, await pickHwStart());
      if (hw.week) await weekDays(hw.week);
    } catch (e) {
      if (hwVisible()) hwOut(errMsg(e));
      checkVpn(true);
      return;
    }
    if (hwVisible() && S.hw === hw) renderHw();
  }

  async function hwMoveWeek(dir) {
    const hw = S.hw;
    let weeks;
    try { weeks = await getWeeks(); } catch (e) { return hwOut(errMsg(e)); }
    const i = weeks.findIndex(w => w.uuid === hw.week) + dir;
    if (i < 0 || i >= weeks.length) return;
    hw.week = weeks[i].uuid;
    hw.day = null; // выберем первый учебный день, когда неделя загрузится
    await loadHw();
  }

  function onPageClick(e) {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    if (act === 'close') close();
    else if (act === 'refresh') {
      if (S.view === 'hw') { S.cache = null; weeksStoreClear(); loadHw(); }
      else if (!S.loading) { S.data = null; S.cache = null; weeksStoreClear(); refresh(); }
    }
    else if (act === 'view') { S.view = t.dataset.v; syncNav(); show(); }
    else if (act === 'cq') { S.calc.q = t.dataset.q; S.calc.subj = null; S.calc.add = []; renderCalc(); }
    else if (act === 'csub') { S.calc.subj = t.dataset.s; S.calc.add = []; renderCalc(); }
    else if (act === 'cadd') { if (S.calc.add.length < 30) S.calc.add.push(Number(t.dataset.v)); renderCalc(); }
    else if (act === 'cdel') { S.calc.add.splice(Number(t.dataset.i), 1); renderCalc(); }
    else if (act === 'creset') { S.calc.add = []; renderCalc(); }
    else if (act === 'q') { S.quarter = t.dataset.q; render(); }
    else if (act === 'sort') { S.sort = S.sort === 'name' ? 'avg' : 'name'; render(); }
    else if (act === 'confetti') confetti();
    else if (act === 'checkupd') checkUpdate(true);
    else if (act === 'heat') {
      page.querySelectorAll('.heat i.on').forEach(x => x.classList.remove('on'));
      t.classList.add('on');
      const info = page.querySelector('.heatinfo');
      if (info) info.textContent = t.dataset.info;
    }
    else if (act === 'hwday') { S.hw.day = t.dataset.day; renderHw(); }
    else if (act === 'hwweek') hwMoveWeek(Number(t.dataset.dir));
    else if (/^t(heme|new|edit|base|glass|title|cancel|save|del|code|json|import)$/.test(act)) onThemeAct(act, t);
    else if (act === 'set') {
      SET[t.dataset.k] = t.dataset.v;
      saveSettings();
      applyTheme();
      updateSeason();
      if (t.dataset.k === 'tilt' && t.dataset.v === 'on') askGyro();
      placeLogo();
      colorMarks(true);
      if (t.dataset.k === 'vpn' && t.dataset.v === 'on') { vpnSave({ until: 0 }); checkVpn(true); }
      renderSettings();
    }
  }

  const VIEWS = [['stats', 'Статистика'], ['hw', 'Домашние задания'], ['calc', 'Калькулятор'], ['settings', 'Настройки']];
  const TITLES = { stats: 'Статистика успеваемости', hw: 'Домашние задания', calc: 'Калькулятор отметок', settings: 'Настройки' };

  function shell(body) {
    const views = VIEWS.map(([v, t]) => `<button class="view ${S.view === v ? 'on' : ''} ${v === 'settings' && S.upd.state === 'new' ? 'dot' : ''}" data-act="view" data-v="${v}">${t}</button>`).join('');
    return `<div class="banner"><div class="aurora"><i></i><i></i><i></i></div><h1>${TITLES[S.view]}</h1>${V.who ? `<div class="who">${esc(V.who)}</div>` : ''}
      <div class="acts">${S.view !== 'settings' ? `<button class="sq" data-act="refresh" aria-label="Обновить" title="Обновить">${ICON_R}</button>` : ''}
      <button class="sq" data-act="close" aria-label="Закрыть" title="Закрыть">${ICON_X}</button></div><div class="cd">${countdownHtml()}</div></div>
      <div class="views">${views}</div>${body}`;
  }

  const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)»"']/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

  function renderHw() {
    const hw = S.hw;
    const c = cache();
    const days = schoolDays(c.dv[hw.week] || []);
    const today = dayKey(Date.now());
    if (!hw.day || (hw.day !== 'week' && !days.some(d => d.key === hw.day))) {
      const d = days.find(x => x.key > today) || days[0]; // в текущей неделе — завтрашний день
      hw.day = d ? d.key : 'week';
    }
    const tomorrow = dayKey(Date.now() + 864e5);

    const chips = days.map(d => {
      const n = hwItems(d).length;
      const wd = new Date(d.ts).toLocaleDateString('ru-RU', { weekday: 'short' });
      const tag = d.key === today ? 'сегодня' : d.key === tomorrow ? 'завтра' : n ? `${n} зад.` : '';
      return `<button class="day ${hw.day === d.key ? 'on' : ''} ${d.key === today ? 'today' : ''}" data-act="hwday" data-day="${d.key}"><small>${wd}</small><b>${new Date(d.ts).getDate()}</b><em>${tag}</em></button>`;
    }).join('') + (days.length ? `<button class="day ${hw.day === 'week' ? 'on' : ''}" data-act="hwday" data-day="week"><small>вся</small><b>≡</b><em>неделя</em></button>` : '');

    const shown = hw.day === 'week' ? days : days.filter(d => d.key === hw.day);
    const blocks = shown.map(d => {
      const items = hwItems(d);
      if (!items.length && hw.day === 'week') return '';
      const h = new Date(d.ts).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
      const head = h.charAt(0).toUpperCase() + h.slice(1);
      const list = items.length ? items.map(x => `<div class="hw"><span class="n">${x.n}</span><div class="grow">
          <div class="subj-t">${esc(x.title)}${x.mark ? `<span class="pill p-${markTone(x.mark)}">${esc(x.mark.mark)}</span>` : ''}</div>
          <div class="txt">${linkify(x.text)}</div></div></div>`).join('')
        : '<div class="muted">На этот день домашних заданий нет.</div>';
      return `<div class="hwday"><h3>${esc(head)}</h3>${list}</div>`;
    }).join('');

    const allW = (c.weeksV || []);
    const wi = allW.findIndex(w => w.uuid === hw.week);
    const w = allW[wi];
    const wkLabel = w ? `${new Date(w.start_ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })} – ${new Date(w.end_ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}` : '';
    const body = `<div class="section">
        <div class="wk"><button class="sq" data-act="hwweek" data-dir="-1" aria-label="Предыдущая неделя" ${wi <= 0 ? 'disabled style="opacity:.35"' : ''}>${ICON_L}</button>
          <b>${esc(wkLabel)}</b>
          <button class="sq" data-act="hwweek" data-dir="1" aria-label="Следующая неделя" ${wi < 0 || wi >= allW.length - 1 ? 'disabled style="opacity:.35"' : ''}>${ICON_RT}</button></div>
        ${days.length ? `<div class="days">${chips}</div>${blocks || '<div class="muted">На этой неделе домашних заданий нет.</div>'}` : '<div class="center">На этой неделе уроков нет (каникулы?).</div>'}
      </div>`;
    hwOut(body);
  }

  // ---- Настройки: темы ----
  const TE = { edit: null, src: null, auto: new Set() }; // редактор: черновик, какую тему меняем, цвета «подбирать сами»
  const BUILTIN = {
    light: { name: 'Светлая', colors: { bg: '#f0f2f5', paper: '#ffffff', text: '#252525', accent: '#4982dd', head: '#dce5f1' } },
    dark: { name: 'Тёмная', colors: { bg: '#131313', paper: '#000000', text: '#e6e6e6', accent: '#3b3b3b', head: '#262626' } },
    auto: { name: 'Как в системе', colors: { bg: 'linear-gradient(135deg, #f0f2f5 50%, #131313 50%)', paper: '#ffffff', text: '#252525', accent: '#4982dd', head: '#dce5f1' } },
  };
  const EFFECT_NAMES = { snow: 'Снег', leaves: 'Листья', petals: 'Лепестки', fireflies: 'Светлячки', stars: 'Звёзды' };
  const EFFECT_ICON = { snow: '❄️', leaves: '🍂', petals: '🌸', fireflies: '✨', stars: '⭐' };
  function themeCard(t, val) {
    const c = t.colors;
    const bg = t.bgImage ? `background:${cssImg(t.bgImage)} center/cover, ${c.bg}` : `background:${c.bg}`;
    const fx = t.effect && EFFECT_ICON[t.effect] ? ` <small>${EFFECT_ICON[t.effect]}</small>` : '';
    return `<button class="tcard ${SET.theme === val ? 'on' : ''}" data-act="theme" data-v="${esc(val)}" title="${esc(t.name)}">
      <div class="tprev" style="${esc(bg)}"><i style="background:${c.head}"></i><div class="tp" style="background:${c.paper}"><i style="background:${c.text}"></i><i style="background:${c.accent}"></i></div></div>
      <div class="tname">${esc(t.name)}${fx}</div></button>`;
  }
  const alphaOf = hex => (hex.length === 9 ? Math.round((1 - parseInt(hex.slice(7), 16) / 255) * 100) : 0);
  function editorHtml() {
    const e = TE.edit, c = e.colors;
    const pick = (k, label, hint) => `<label class="trow"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="color" data-tk="c.${k}" value="${c[k].slice(0, 7)}"></label>`;
    const sw = (act, cur, opts) => `<div class="seg">${opts.map(([v, t]) => `<button class="${cur === v ? 'on' : ''}" data-act="${act}" data-v="${v}">${t}</button>`).join('')}</div>`;
    const fxOpts = [['', 'Как в настройках (по сезону)'], ['none', 'Без эффекта'], ...Object.entries(EFFECT_NAMES).map(([k, v]) => [k, `${EFFECT_ICON[k]} ${v}`])];
    return `<div class="ted"><div class="shead">${TE.src ? 'Изменить тему' : 'Новая тема'} — видно сразу на сайте</div>
      <label class="trow"><span>Название</span><input type="text" data-tk="name" maxlength="30" value="${esc(e.name)}"></label>
      <div class="trow"><span>Основа<small>Как перекрашивать цвета сайта, которых нет ниже</small></span>${sw('tbase', e.base, [['dark', 'Тёмная'], ['light', 'Светлая']])}</div>
      <div class="cgrid2">${pick('bg', 'Фон страницы')}${pick('paper', 'Карточки', 'Белые блоки сайта')}${pick('text', 'Текст')}${pick('accent', 'Акцент', 'Вместо синего: кнопки, меню')}
        ${pick('onAccent', 'Текст на акценте')}${pick('link', 'Ссылки и значки')}${pick('head', 'Заголовки', 'Шапки таблиц и дней')}${pick('today', 'Сегодня', 'Подсветка текущего дня')}</div>
      <label class="trow"><span>Прозрачность карточек<small>Чтобы было видно фон-картинку</small></span><input type="range" min="0" max="80" step="5" data-tk="alpha" value="${alphaOf(c.paper)}"></label>
      <div class="trow"><span>Шрифт и для заголовков<small>Заголовок сайта, меню, заголовки страниц</small></span>${sw('ttitle', e.titleFont ? 'on' : 'off', [['on', 'Вкл'], ['off', 'Выкл']])}</div>
      <div class="trow"><span>Матовое стекло<small>Размытие под карточками</small></span>${sw('tglass', e.glass ? 'on' : 'off', [['on', 'Вкл'], ['off', 'Выкл']])}</div>
      <label class="trow"><span>Эффект</span><select data-tk="effect">${fxOpts.map(([v, t]) => `<option value="${v}" ${e.effect === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="trow"><span>Шрифт<small>Название с fonts.google.com, например Nunito</small></span><input type="text" data-tk="font" maxlength="40" placeholder="как на сайте" value="${esc(e.font || '')}"></label>
      <label class="trow"><span>Фон-картинка<small>Ссылка https://… или CSS-градиент</small></span><input type="text" data-tk="bgImage" placeholder="нет" value="${esc(e.bgImage || '')}"></label>
      <div class="tbtns"><button class="btn sm" data-act="tsave">Сохранить</button><button class="btn sm ghost" data-act="tcancel">Отмена</button>
        <button class="btn sm ghost" data-act="tcode" data-draft="1">Скопировать код</button><button class="btn sm ghost" data-act="tjson">JSON для themes.json</button>
        ${TE.src ? '<button class="btn sm danger" data-act="tdel">Удалить</button>' : ''}</div></div>`;
  }
  function renderSettings() {
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, t]) => `<button class="${SET[k] === v ? 'on' : ''}" data-act="set" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div>`;
    const pre = presets(), mine = myThemes();
    const cur = /^[pm]:/.test(SET.theme) ? SET.theme[0] : '';
    const builtin = Object.entries(BUILTIN).map(([k, t]) => themeCard(t, k)).join('');
    const tc = lsGet(PRESETS_KEY, {});
    setPage(shell(`
      <div class="section"><div class="shead">Тема</div>
        <div class="tgrid">${builtin}</div>
        <div class="tsub">Темы автора</div>
        ${pre.length ? `<div class="tgrid">${pre.map(t => themeCard(t, 'p:' + t.id)).join('')}</div>` : `<div class="note">${tc.at ? 'Пока нет.' : 'Загружаются…'}</div>`}
        ${mine.length ? `<div class="tsub">Мои темы</div><div class="tgrid">${mine.map(t => themeCard(t, 'm:' + t.id)).join('')}</div>` : ''}
        ${TE.edit ? editorHtml() : `<div class="tbtns"><button class="btn sm" data-act="tnew">＋ Создать тему</button><button class="btn sm ghost" data-act="timport">Вставить код темы</button>
          ${cur ? `<button class="btn sm ghost" data-act="tedit">${cur === 'm' ? 'Изменить тему' : 'Изменить копию'}</button><button class="btn sm ghost" data-act="tcode">Скопировать код</button>` : ''}</div>`}
      </div>
      <div class="section"><div class="shead">Оформление</div>
        <div class="set"><div class="grow">Заголовок сайта<span class="lbl">Вместо «Электронный дневник» вверху страницы и в названии вкладки (окна). Пусто — как на сайте</span></div>
          <input class="tin" type="text" data-set="title" maxlength="40" placeholder="Электронный дневник" value="${esc(SET.title || '')}"></div>
        <div class="set"><div class="grow">Логотип<span class="lbl">«Электронный Недодневник» вместо логотипа сайта</span></div>
          ${seg('logo', [['custom', 'Свой'], ['site', 'Как на сайте']])}</div>
        <div class="set"><div class="grow">Цветные отметки<span class="lbl">Ячейка с отметкой в дневнике: 10 — зелёная, ниже — желтее, 1 — алая</span></div>
          ${seg('marks', [['on', 'Вкл'], ['off', 'Выкл']])}</div>
        <div class="set"><div class="grow">Эффекты<span class="lbl">Анимации, конфетти, блеск на десятках. Выключает и всё ниже</span></div>
          ${seg('fx', [['on', 'Вкл'], ['off', 'Выкл']])}</div>
        <div class="set"><div class="grow">Сезонные эффекты<span class="lbl">По сезону: зимой снег (и гирлянда на Новый год), весной лепестки, летом светлячки, осенью листья</span></div>
          ${seg('season', [['auto', 'По сезону'], ['snow', 'Снег'], ['leaves', 'Листья'], ['petals', 'Лепестки'], ['fireflies', 'Светлячки'], ['off', 'Выкл']])}</div>
        <div class="set"><div class="grow">3D-наклон карточек<span class="lbl">Карточки наклоняются за мышкой, на телефоне — когда наклоняете телефон</span></div>
          ${seg('tilt', [['on', 'Вкл'], ['off', 'Выкл']])}</div>
        <div class="set"><div class="grow">Предупреждать о VPN<span class="lbl">Окошко, если интернет идёт не из Беларуси (проверка через geojs.io)</span></div>
          ${seg('vpn', [['on', 'Вкл'], ['off', 'Выкл']])}</div>
      </div>
      <div class="section"><div class="shead">Обновления</div>${updateRow()}</div>
      <p class="note">Дневник++ ${VERSION}. Настройки и свои темы хранятся только в этом браузере — чтобы перенести тему, скопируйте её код.</p>`));
    loadPresets(false);
  }

  // Темы автора: themes.json на GitHub (не чаще раза в 10 минут)
  let presetsBusy = false;
  async function loadPresets(force) {
    const c = lsGet(PRESETS_KEY, {});
    if (presetsBusy || (!force && c.at && Date.now() - c.at < 10 * 60e3)) return;
    presetsBusy = true;
    try {
      const r = await fetch(THEMES_URL, { cache: 'no-store', credentials: 'omit' });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      const list = (Array.isArray(j) ? j : j.themes || []).slice(0, 60);
      const changed = JSON.stringify(list) !== JSON.stringify(c.list || []);
      lsSet(PRESETS_KEY, { at: Date.now(), list });
      if (changed) {
        applyTheme();
        if (V.open && S.view === 'settings') renderSettings();
      }
    } catch (e) { if (!c.at) lsSet(PRESETS_KEY, { at: Date.now() - 9 * 60e3, list: c.list || [] }); } // повторим через минуту
    presetsBusy = false;
  }

  // Код темы: «EDT1:» + base64 от JSON — чтобы перенести на телефон или поделиться
  const plainTheme = t => {
    const o = { id: t.id, name: t.name, base: t.base, colors: { ...t.colors } };
    if (t.effect) o.effect = t.effect;
    if (t.font) o.font = t.font;
    if (t.bgImage) o.bgImage = t.bgImage;
    if (t.glass) o.glass = true;
    if (t.titleFont) o.titleFont = true;
    return o;
  };
  const encodeTheme = t => { const o = plainTheme(t); delete o.id; return 'EDT1:' + btoa(unescape(encodeURIComponent(JSON.stringify(o)))); };
  function decodeTheme(s) {
    s = String(s || '').trim();
    try {
      const j = s[0] === '{' ? JSON.parse(s) : JSON.parse(decodeURIComponent(escape(atob(s.replace(/^EDT1:/, '').replace(/\s+/g, ''))))); 
      return normTheme(j, 'm' + Date.now().toString(36));
    } catch (e) { return null; }
  }
  function toast(msg) {
    if (!page) return;
    const old = page.parentNode.querySelector('.toast');
    if (old) old.remove();
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = msg;
    page.parentNode.appendChild(d);
    setTimeout(() => d.remove(), 2200);
  }
  function copyText(text, msg) {
    const fb = () => window.prompt('Скопируйте:', text);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(msg), fb);
    else fb();
  }
  const saveMine = list => lsSet(MINE_KEY, list.map(plainTheme));
  function startEdit(base, src) {
    const t = normTheme(JSON.parse(JSON.stringify(base)), src ? base.id : 'm' + Date.now().toString(36));
    TE.edit = plainTheme(t);
    TE.edit.effect = t.effect;
    TE.src = src;
    TE.auto = new Set(src ? [] : ['link', 'onAccent']);
    DRAFT = t;
    applyTheme();
    updateSeason();
    renderSettings();
  }
  function endEdit() { TE.edit = null; TE.src = null; DRAFT = null; applyTheme(); updateSeason(); }
  let pvTimer = 0;
  function previewDraft() {
    clearTimeout(pvTimer);
    pvTimer = setTimeout(() => {
      if (!TE.edit) return;
      for (const k of TE.auto) delete TE.edit.colors[k]; // ссылки и текст на акценте подбираем под акцент, пока их не трогали
      DRAFT = normTheme(TE.edit, TE.edit.id);
      for (const k of TE.auto) {
        TE.edit.colors[k] = DRAFT.colors[k];
        const inp = page && page.querySelector(`[data-tk="c.${k}"]`);
        if (inp) inp.value = DRAFT.colors[k].slice(0, 7);
      }
      applyTheme();
      updateSeason();
    }, 50);
  }
  function onPageInput(e) {
    const el = e.target;
    if (el.dataset && el.dataset.set === 'title') { SET.title = el.value.slice(0, 40); saveSettings(); placeTitle(); return; }
    const k = el.dataset && el.dataset.tk;
    if (!k || !TE.edit) return;
    const ed = TE.edit;
    if (k.startsWith('c.')) {
      const ck = k.slice(2);
      TE.auto.delete(ck);
      ed.colors[ck] = ck === 'paper' ? el.value + ed.colors.paper.slice(7) : el.value;
    } else if (k === 'alpha') {
      const a = Number(el.value);
      ed.colors.paper = ed.colors.paper.slice(0, 7) + (a ? hex2(255 * (1 - a / 100)) : '');
    } else ed[k] = el.value;
    previewDraft();
  }
  function onThemeAct(act, t) {
    if (act === 'theme') { if (TE.edit) endEdit(); SET.theme = t.dataset.v; saveSettings(); applyTheme(); updateSeason(); colorMarks(true); renderSettings(); }
    else if (act === 'tnew') startEdit(theme() ? { ...theme(), name: 'Моя тема' } : normTheme({ base: isDark() ? 'dark' : 'light', name: 'Моя тема', colors: { ...BUILTIN[isDark() ? 'dark' : 'light'].colors } }), null);
    else if (act === 'tedit') { const c = theme(); if (c) startEdit(SET.theme[0] === 'm' ? c : { ...c, name: (c.name + ' (копия)').slice(0, 30) }, SET.theme[0] === 'm' ? SET.theme : null); }
    else if (act === 'tbase') { TE.edit.base = t.dataset.v; previewDraft(); renderSettings(); }
    else if (act === 'ttitle') { TE.edit.titleFont = t.dataset.v === 'on'; previewDraft(); renderSettings(); }
    else if (act === 'tglass') { TE.edit.glass = t.dataset.v === 'on'; previewDraft(); renderSettings(); }
    else if (act === 'tcancel') { endEdit(); renderSettings(); }
    else if (act === 'tsave') {
      const nt = normTheme(TE.edit, TE.edit.id);
      const list = myThemes().filter(x => x.id !== nt.id);
      list.push(nt);
      saveMine(list);
      SET.theme = 'm:' + nt.id; saveSettings();
      endEdit(); renderSettings(); toast('Тема сохранена');
    }
    else if (act === 'tdel') {
      if (!window.confirm(`Удалить тему «${TE.edit.name}»?`)) return;
      const id = TE.edit.id, base = TE.edit.base;
      saveMine(myThemes().filter(x => x.id !== id));
      if (SET.theme === 'm:' + id) { SET.theme = base; saveSettings(); }
      endEdit(); renderSettings();
    }
    else if (act === 'tcode') { const c = t.dataset.draft ? normTheme(TE.edit, TE.edit.id) : theme(); if (c) copyText(encodeTheme(c), 'Код темы скопирован'); }
    else if (act === 'tjson') { const o = plainTheme(normTheme(TE.edit, TE.edit.id)); o.id = (o.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || o.id).slice(0, 32); copyText(JSON.stringify(o, null, 2), 'JSON скопирован — вставьте его в themes.json'); }
    else if (act === 'timport') {
      const s = window.prompt('Вставьте код темы (начинается с EDT1:)');
      if (!s) return;
      const nt = decodeTheme(s);
      if (!nt) { window.alert('Это не похоже на код темы.'); return; }
      saveMine([...myThemes(), nt]);
      SET.theme = 'm:' + nt.id; saveSettings();
      applyTheme(); updateSeason(); renderSettings(); toast(`Тема «${nt.name}» добавлена`);
    }
  }

  // ---- Сезонные эффекты: снег, листья, лепестки, светлячки, звёзды + гирлянда на Новый год ----
  // Один холст поверх страницы, клики проходят сквозь него. Выключается вместе с «Эффектами» и при «уменьшить движение».
  function seasonNow() { const m = new Date().getMonth(); return m === 11 || m <= 1 ? 'snow' : m <= 4 ? 'petals' : m <= 7 ? 'fireflies' : 'leaves'; }
  function isNewYear() { const d = new Date(), m = d.getMonth(), n = d.getDate(); return (m === 11 && n >= 15) || (m === 0 && n <= 14); }
  function effectKind() {
    if (!fxOn() || SET.season === 'off') return '';
    const T = theme();
    if (T && T.effect === 'none') return '';
    if (T && T.effect) return T.effect;
    return SET.season === 'auto' ? seasonNow() : EFFECT_NAMES[SET.season] ? SET.season : '';
  }
  const SF = { want: '', kind: '', cv: null, ctx: null, P: [], raf: 0, W: 0, H: 0, dpr: 1, last: 0, t: 0, garland: false, spr: {} };
  function glowSprite(color) {
    if (SF.spr[color]) return SF.spr[color];
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const x = c.getContext('2d'), g = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    g.addColorStop(0, color); g.addColorStop(.25, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 48, 48);
    return (SF.spr[color] = c);
  }
  const LEAF_C = ['#e8743b', '#d9481c', '#f2a516', '#c0392b', '#b5651d'];
  const PETAL_C = ['#ffc0d9', '#ffb3c8', '#ffd6e5', '#f8a5c2'];
  const BULB_C = ['#ff4d4d', '#ffd93d', '#4dd2ff', '#6bff8f', '#ff7bf2'];
  function mkP(init) {
    const r = Math.random, k = SF.kind, W = SF.W, H = SF.H;
    const p = { x: r() * W, y: init ? r() * H : -20, ph: r() * 6.28 };
    if (k === 'snow') { p.s = 1 + r() * 2.6; p.vy = 16 + p.s * 13; p.sw = 8 + r() * 18; p.a = .45 + r() * .5; }
    else if (k === 'leaves' || k === 'petals') {
      p.s = k === 'leaves' ? 6 + r() * 6 : 4 + r() * 4; p.vy = 22 + r() * 28; p.sw = 25 + r() * 40; p.rot = r() * 6.28; p.vr = (r() - .5) * 2.4;
      const C = k === 'leaves' ? LEAF_C : PETAL_C; p.c = C[Math.floor(r() * C.length)];
    } else if (k === 'fireflies') { p.y = r() * H; p.vx = (r() - .5) * 20; p.vy = (r() - .5) * 20; p.s = 9 + r() * 7; p.tw = 1 + r() * 2; }
    else { p.y = r() * H; p.s = .6 + r() * 1.4; p.tw = .6 + r() * 1.6; }
    return p;
  }
  function sizeSeason() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    SF.W = window.innerWidth; SF.H = window.innerHeight; SF.dpr = dpr;
    SF.cv.width = SF.W * dpr; SF.cv.height = SF.H * dpr;
    SF.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const area = SF.W * SF.H, k = SF.kind;
    const n = k === 'snow' ? Math.min(90, area / 15000) : k === 'leaves' ? Math.min(20, area / 50000) : k === 'petals' ? Math.min(30, area / 35000)
      : k === 'fireflies' ? Math.min(26, area / 40000) : k === 'stars' ? Math.min(120, area / 9000) : 0;
    while (SF.P.length < n) SF.P.push(mkP(true));
    SF.P.length = Math.round(n);
  }
  function drawGarland(ctx, t) {
    const W = SF.W, span = Math.max(120, Math.min(200, W / 6)), step = 30, sag = 12;
    ctx.lineWidth = 1.4; ctx.strokeStyle = isDark() ? 'rgba(150,170,150,.55)' : 'rgba(40,60,40,.6)';
    ctx.beginPath();
    for (let x = 0; x <= W; x += 4) { const f = (x % span) / span; const y = 2 + sag * Math.sin(Math.PI * f); x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.stroke();
    let i = 0;
    for (let x = step / 2; x < W; x += step, i++) {
      const f = (x % span) / span, y = 2 + sag * Math.sin(Math.PI * f) + 5;
      const c = BULB_C[i % BULB_C.length], on = .35 + .65 * Math.max(0, Math.sin(t * 1.8 + i * 1.7));
      ctx.globalAlpha = on * .9; ctx.drawImage(glowSprite(c), x - 14, y - 14, 28, 28);
      ctx.globalAlpha = .5 + on * .5; ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, 3, 4.2, 0, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function seasonFrame(now) {
    SF.raf = 0;
    if (!SF.cv || !SF.cv.isConnected) return;
    const touch = window.matchMedia && window.matchMedia('(hover: none)').matches;
    if (touch && now - SF.last < 30) { SF.raf = requestAnimationFrame(seasonFrame); return; } // на телефоне ~30 кадров, бережём батарею
    const dt = Math.min(.05, (now - (SF.last || now)) / 1000);
    SF.last = now; SF.t += dt;
    const ctx = SF.ctx, W = SF.W, H = SF.H, t = SF.t, k = SF.kind, dark = isDark();
    ctx.clearRect(0, 0, W, H);
    for (const p of SF.P) {
      if (k === 'snow') {
        p.y += p.vy * dt; p.x += Math.cos(t * .9 + p.ph) * p.sw * dt;
        ctx.globalAlpha = p.a; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill();
        if (!dark) { ctx.globalAlpha = p.a * .5; ctx.strokeStyle = '#7d9cc4'; ctx.lineWidth = .7; ctx.stroke(); }
      } else if (k === 'leaves' || k === 'petals') {
        p.y += p.vy * dt; p.x += Math.sin(t * 1.1 + p.ph) * p.sw * dt; p.rot += p.vr * dt;
        ctx.globalAlpha = .85; ctx.fillStyle = p.c;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, p.s, p.s * (k === 'leaves' ? .5 : .62) * Math.abs(Math.cos(t * 1.3 + p.ph)) + .8, p.rot, 0, 7); ctx.fill();
      } else if (k === 'fireflies') {
        p.vx += (Math.random() - .5) * 40 * dt; p.vy += (Math.random() - .5) * 40 * dt;
        p.vx = Math.max(-25, Math.min(25, p.vx)); p.vy = Math.max(-25, Math.min(25, p.vy));
        p.x = (p.x + p.vx * dt + W) % W; p.y = (p.y + p.vy * dt + H) % H;
        ctx.globalAlpha = .25 + .75 * (Math.sin(t * p.tw + p.ph) + 1) / 2;
        ctx.drawImage(glowSprite(dark ? '#d8ff6a' : '#f0a800'), p.x - p.s, p.y - p.s, p.s * 2, p.s * 2);
      } else if (k === 'stars') {
        ctx.globalAlpha = .2 + .8 * (Math.sin(t * p.tw + p.ph) + 1) / 2; ctx.fillStyle = dark ? '#fff' : '#8a9bb5';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill();
      }
      if (p.y > H + 20) Object.assign(p, mkP(false));
      if (p.x < -30) p.x = W + 20; else if (p.x > W + 30) p.x = -20;
    }
    ctx.globalAlpha = 1;
    if (SF.garland) drawGarland(ctx, t);
    SF.raf = requestAnimationFrame(seasonFrame);
  }
  function stopSeason() {
    if (SF.raf) cancelAnimationFrame(SF.raf);
    SF.raf = 0;
    if (SF.cv) SF.cv.remove();
    SF.cv = null; SF.P = [];
  }
  function updateSeason() {
    const kind = effectKind(), garland = kind === 'snow' && isNewYear(), want = kind + (garland ? '+g' : '');
    if (!document.body) return;
    if (want === SF.want && (!want || (SF.cv && SF.cv.isConnected))) {
      if (SF.cv && SF.cv.nextSibling) document.body.appendChild(SF.cv); // всегда поверх (и поверх нашего окна на телефоне)
      if (SF.cv && !SF.raf) SF.raf = requestAnimationFrame(seasonFrame);
      return;
    }
    stopSeason();
    SF.want = want; SF.kind = kind; SF.garland = garland;
    if (!want) return;
    SF.cv = document.createElement('canvas');
    SF.cv.id = 'ediary-stats-season';
    SF.cv.setAttribute('aria-hidden', 'true');
    SF.cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;';
    SF.ctx = SF.cv.getContext('2d');
    document.body.appendChild(SF.cv);
    sizeSeason();
    SF.last = 0;
    SF.raf = requestAnimationFrame(seasonFrame);
  }
  window.addEventListener('resize', () => { if (SF.cv) sizeSeason(); });

  // ---- 3D-наклон карточек: за мышкой, на телефоне — по наклону телефона ----
  const tiltOn = () => fxOn() && SET.tilt !== 'off';
  const TILT_SEL = '.kpi, .subj, .tcard';
  let tiltEl = null;
  function tiltReset(el) { if (el) { el.style.transform = ''; el.classList.remove('tilt'); } }
  function tiltSet(el, rx, ry, sc) {
    el.classList.add('tilt');
    el.style.animation = 'none';
    el.style.transform = `perspective(800px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)${sc ? ' scale(1.02)' : ''}`;
    el.style.setProperty('--gx', (50 + ry * 6).toFixed(1) + '%');
    el.style.setProperty('--gy', (50 - rx * 6).toFixed(1) + '%');
  }
  function tiltMove(e) {
    if (e.pointerType === 'touch' || !tiltOn()) return;
    const el = e.target.closest ? e.target.closest(TILT_SEL) : null;
    if (el !== tiltEl) { tiltReset(tiltEl); tiltEl = el; }
    if (!el) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const k = r.width > 320 ? 5 : 9; // большие карточки — меньше
    tiltSet(el, (.5 - y) * k, (x - .5) * k * 1.2, true);
  }
  function tiltInit(root) {
    root.addEventListener('pointermove', tiltMove);
    root.addEventListener('pointerleave', () => { tiltReset(tiltEl); tiltEl = null; });
  }
  const GY = { on: false, b0: null, g0: null, b: 0, g: 0, raf: 0 };
  function gyroStart() {
    if (GY.on || !('DeviceOrientationEvent' in window) || !(window.matchMedia && window.matchMedia('(hover: none)').matches)) return;
    GY.on = true;
    window.addEventListener('deviceorientation', e => {
      if (e.beta == null || e.gamma == null) return;
      if (GY.b0 == null) { GY.b0 = e.beta; GY.g0 = e.gamma; }
      GY.b0 += (e.beta - GY.b0) * .03; GY.g0 += (e.gamma - GY.g0) * .03; // «ровно» — как телефон обычно держат
      GY.b = e.beta - GY.b0; GY.g = e.gamma - GY.g0;
      if (!GY.raf) GY.raf = requestAnimationFrame(gyroApply);
    }, { passive: true });
  }
  function gyroApply() {
    GY.raf = 0;
    if (!V.open || !page || !tiltOn()) return;
    const cl = v => Math.max(-8, Math.min(8, v));
    const rx = cl(-GY.b * .5), ry = cl(GY.g * .5);
    for (const el of page.querySelectorAll('.kpi, .subj')) tiltSet(el, rx, ry, false);
  }
  function askGyro() { // iPhone спрашивает разрешение — только по нажатию
    const D = window.DeviceOrientationEvent;
    if (D && typeof D.requestPermission === 'function') D.requestPermission().then(r => { if (r === 'granted') gyroStart(); }).catch(() => {});
    else gyroStart();
  }

  function spark(series) {
    if (series.length < 2) return '';
    const W = 300, H = 40, p = 5;
    const x = i => p + (i * (W - 2 * p)) / (series.length - 1);
    const y = v => H - p - ((v - 1) * (H - 2 * p)) / 9;
    // накопленный средний балл — показывает направление, а не шум отдельных отметок
    const run = []; let s = 0;
    series.forEach((pt, i) => { s += pt.v; run.push(s / (i + 1)); });
    const line = run.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const dots = series.map((pt, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(pt.v).toFixed(1)}" r="3" fill="var(--${tone(pt.v)})" opacity=".6"/>`).join('');
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y(8.5)}" y2="${y(8.5)}" stroke="var(--head)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>${dots}<path d="${line}" fill="none" stroke="var(--link)" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function distBars(dist) {
    const max = Math.max(1, ...dist.slice(1));
    return `<div class="bars">${dist.slice(1).map((c, i) => {
      const v = i + 1;
      return `<div class="bar"><em class="t-${tone(v)}">${c || ''}</em><i class="bg-${tone(v)}" style="--i:${i};height:${(c / max) * 100}%;max-height:calc(100% - 40px);opacity:${c ? 1 : .18}"></i><small>${v}</small></div>`;
    }).join('')}</div>`;
  }

  // ---- Предупреждение о VPN ----
  // Сайт пускает только из Беларуси. Спрашиваем у geojs.io (запасной — country.is), из какой страны идёт интернет;
  // если не BY — показываем окошко. Результат помним 30 минут, «Понятно» прячет окошко до завтра.
  // Скрипт не может сам выключить VPN или пустить сайт мимо него: это делается в приложении VPN (исключения / split tunneling).
  const VPN_KEY = 'ediary-stats-vpn';
  const vpnStore = () => { try { return JSON.parse(localStorage.getItem(VPN_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const vpnSave = o => { try { localStorage.setItem(VPN_KEY, JSON.stringify({ ...vpnStore(), ...o })); } catch (e) { /* ок */ } };
  async function myCountry() {
    const c = vpnStore();
    if (c.country && Date.now() - c.at < 30 * 60e3) return c.country;
    for (const [url, key] of [['https://get.geojs.io/v1/ip/country.json', 'country'], ['https://api.country.is/', 'country']]) {
      try {
        const r = await fetch(url, { cache: 'no-store', credentials: 'omit' });
        if (!r.ok) continue;
        const code = String((await r.json())[key] || '').toUpperCase();
        if (/^[A-Z]{2}$/.test(code)) { vpnSave({ country: code, at: Date.now() }); return code; }
      } catch (e) { /* следующий сервис */ }
    }
    return null;
  }
  const countryName = code => { try { return new Intl.DisplayNames(['ru'], { type: 'region' }).of(code); } catch (e) { return code; } };
  let vpnHost = null;
  // force — показать даже если сегодня уже закрывали (когда загрузка данных сломалась)
  async function checkVpn(force) {
    if (SET.vpn === 'off' || (vpnHost && vpnHost.isConnected)) return;
    if (!force && vpnStore().until > Date.now()) return;
    const code = await myCountry();
    if (!code || code === 'BY' || SET.vpn === 'off' || (vpnHost && vpnHost.isConnected) || !document.body) return;
    const h = makeHost('ediary-stats-vpn');
    vpnHost = h.host;
    h.root.innerHTML = `<div class="vpn-pop" role="alertdialog" aria-label="Похоже, включён VPN">
      <div class="vpn-top"><span class="vpn-ico">🛡️</span><div><b>Похоже, включён VPN</b>
      <div class="muted">Интернет сейчас идёт через: <b>${esc(countryName(code))}</b></div></div>
      <button class="vpn-x" data-vpn="later" aria-label="Закрыть">${ICON_X}</button></div>
      <p>Электронный дневник открывается только из Беларуси. Если что-то не загружается — выключите VPN или добавьте сайт в исключения VPN («раздельное туннелирование» / split tunneling).</p>
      <div class="vpn-btns"><button class="btn" data-vpn="later">Понятно</button><button class="btn ghost" data-vpn="never">Не показывать</button></div></div>`;
    h.root.addEventListener('click', e => {
      const b = e.target.closest('[data-vpn]');
      if (!b) return;
      if (b.dataset.vpn === 'never') { SET.vpn = 'off'; saveSettings(); }
      else { const t = new Date(); t.setHours(24, 0, 0, 0); vpnSave({ until: t.getTime() }); } // до завтра
      vpnHost.remove();
    });
    document.body.appendChild(vpnHost);
  }

  // ---- Проверка обновлений: читаем @version из файла на GitHub ----
  // Установить новую версию может только менеджер скриптов: открываем ссылку на .user.js — он предложит «Обновить».
  const UPD_KEY = 'ediary-stats-update';
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  S.upd = (() => { try { return JSON.parse(localStorage.getItem(UPD_KEY) || 'null'); } catch (e) { return null; } })() || { state: 'idle' };
  if (S.upd.ver && !newer(S.upd.ver, VERSION)) S.upd = { state: 'idle' }; // уже обновились
  async function checkUpdate(manual) {
    if (!manual && S.upd.at && Date.now() - S.upd.at < 6 * 3600e3) return; // сами — не чаще раза в 6 часов
    S.upd = { ...S.upd, state: 'checking' };
    if (manual && S.view === 'settings' && V.open) renderSettings();
    try {
      const r = await fetch(`${UPDATE_URL}?t=${Date.now()}`, { cache: 'no-store', credentials: 'omit' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const m = /@version\s+([\d.]+)/.exec(await r.text());
      if (!m) throw new Error('нет версии в файле');
      S.upd = { state: newer(m[1], VERSION) ? 'new' : 'latest', ver: m[1], at: Date.now() };
    } catch (e) {
      S.upd = { state: 'error', err: e.message, at: manual ? 0 : Date.now() };
    }
    try { localStorage.setItem(UPD_KEY, JSON.stringify({ ...S.upd, state: S.upd.state === 'new' ? 'new' : 'idle' })); } catch (e) { /* не страшно */ }
    if (V.open) { if (S.view === 'settings') renderSettings(); else markSettingsTab(); }
  }
  function markSettingsTab() {
    const b = page && page.querySelector('.view[data-v="settings"]');
    if (b) b.classList.toggle('dot', S.upd.state === 'new');
  }
  function updateRow() {
    const u = S.upd;
    const status = u.state === 'checking' ? 'Проверяю…'
      : u.state === 'new' ? `<b class="t-a">Доступна версия ${esc(u.ver)}</b>`
      : u.state === 'latest' ? 'У вас последняя версия ✓'
      : u.state === 'error' ? `<span class="t-e">Не удалось проверить (${esc(u.err)})</span>`
      : 'Обновления ставятся сами раз в день; можно проверить сейчас';
    const btn = u.state === 'new'
      ? `<a class="btn" href="${UPDATE_URL}" target="_blank" rel="noopener">Обновить до ${esc(u.ver)}</a>`
      : `<button class="btn ghost" data-act="checkupd" ${u.state === 'checking' ? 'disabled' : ''}>Проверить обновления</button>`;
    return `<div class="set"><div class="grow">Версия ${VERSION}<span class="lbl">${status}</span></div>${btn}</div>`;
  }

  // ---- Эффекты: паутина предметов, тепловая карта, счётчики, конфетти ----
  const hue = v => Math.round((Math.max(1, Math.min(10, v)) - 1) / 9 * 120);
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const fxOn = () => SET.fx !== 'off' && !reducedMotion();

  function radar(subjects) {
    const g = subjects.filter(s => s.cnt).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    if (g.length < 3) return '<div class="muted" style="text-align:center;padding:40px 0">Нужно хотя бы 3 предмета с отметками.</div>';
    const cx = 180, cy = 160, R = 112, n = g.length;
    const pt = (i, r) => { const a = (-90 + 360 * i / n) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
    const poly = r => g.map((_, i) => pt(i, r).map(v => v.toFixed(1)).join(',')).join(' ');
    const rings = [2, 4, 6, 8, 10].map(v => `<polygon points="${poly(R * v / 10)}" fill="none" stroke="var(--line)" stroke-width="${v === 10 ? 1.4 : 1}"/>`).join('');
    const axes = g.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)"/>`; }).join('');
    const avg = mean(g.map(s => s.avg));
    const data = g.map((s, i) => pt(i, R * s.avg / 10).map(v => v.toFixed(1)).join(',')).join(' ');
    const dots = g.map((s, i) => { const [x, y] = pt(i, R * s.avg / 10); return `<circle class="rdot" style="--i:${i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="hsl(${hue(s.avg)},80%,48%)"><title>${esc(s.name)}: ${fmt(s.avg)}</title></circle>`; }).join('');
    const labels = g.map((s, i) => {
      const [x, y] = pt(i, R + 16), c = x - cx;
      const anchor = Math.abs(c) < 8 ? 'middle' : c > 0 ? 'start' : 'end';
      const short = s.name.length > 13 ? `${s.name.slice(0, 12)}…` : s.name;
      return `<text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="${anchor}">${esc(short)}</text>`;
    }).join('');
    return `<svg class="radar" viewBox="0 0 360 320">${rings}${axes}
      <g class="rpoly"><polygon points="${data}" fill="hsla(${hue(avg)},85%,50%,.22)" stroke="hsl(${hue(avg)},75%,45%)" stroke-width="2.2" stroke-linejoin="round"/></g>
      ${dots}${labels}</svg>`;
  }

  function heatmap(d, qId) {
    const qObj = d.quarters.find(q => q.uuid === qId);
    const list = qId === 'all' ? d.marks : d.marks.filter(m => m.q === qId);
    const first = qObj ? qObj.start_date : (d.quarters[0] ? d.quarters[0].start_date : (list[0] && list[0].date));
    if (!first) return '';
    const last = Math.min(Date.now(), qObj ? qObj.end_date + 864e5 : Date.now());
    const by = {};
    for (const m of list) {
      const k = dayKey(m.date), e = by[k] || (by[k] = { vals: [], abs: 0, txt: [] });
      if (m.kind === 'ABSENT') e.abs++; else e.vals.push(...nums(m));
      e.txt.push(`${m.title}: ${m.mark}`);
    }
    const start = new Date(first); start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (start.getDay() + 6) % 7); // к понедельнику
    let cells = '', col = 0;
    for (const day = new Date(start); day.getTime() <= last; col++) {
      for (let r = 0; r < 7; r++, day.setDate(day.getDate() + 1)) {
        if (r === 6) continue; // воскресенье не показываем
        const ts = day.getTime(), k = dayKey(ts), e = by[k];
        if (ts < first - 864e5 || ts > last) { cells += '<i class="e"></i>'; continue; }
        let bg = '';
        if (e && e.vals.length) bg = `background:hsla(${hue(mean(e.vals))},85%,50%,.75)`;
        else if (e && e.abs) bg = 'background:var(--abs-bg)';
        const info = `${dateStr(ts)}${e ? ` — ${e.txt.join(', ')}` : ''}`;
        cells += `<i style="--d:${col};--r:${r};${bg}" title="${esc(info)}" data-act="heat" data-info="${esc(info)}"></i>`;
      }
    }
    const c = col <= 10 ? 26 : col <= 16 ? 20 : 14; // мало недель (четверть) — клетки крупнее
    return `<div class="heatwrap" style="--c:${c}px;--g:${c > 14 ? 4 : 3}px"><div class="heatdays"><span>Пн</span><span></span><span>Ср</span><span></span><span>Пт</span><span></span></div><div class="heat">${cells}</div></div>
      <div class="heatlegend"><span>1</span><b></b><span>10</span><span style="margin-left:auto">нажмите на день</span></div><div class="heatinfo muted"></div>`;
  }

  function countUp() {
    for (const el of page.querySelectorAll('[data-count]')) {
      const to = parseFloat(el.dataset.count), dec = Number(el.dataset.dec || 0), suf = el.dataset.suf || '';
      if (Number.isNaN(to)) continue;
      const t0 = performance.now(), dur = 1000;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = (to * e).toFixed(dec).replace('.', ',') + suf;
        if (k < 1 && el.isConnected) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }

  function confetti() {
    if (!fxOn() || !page) return;
    const host = page.parentNode;
    const cv = document.createElement('canvas');
    cv.className = 'confetti';
    host.appendChild(cv);
    const dpr = window.devicePixelRatio || 1, W = window.innerWidth, H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr);
    const colors = ['#2A9D90', '#4982DD', '#C9940F', '#F14343', '#BF31CC', '#6FE3C8', '#FFD166'];
    const P = Array.from({ length: 160 }, (_, i) => ({
      x: W / 2 + (Math.random() - .5) * 80, y: H * .35, vx: (Math.random() - .5) * 14, vy: -Math.random() * 14 - 4,
      s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: colors[i % colors.length], round: Math.random() < .3,
    }));
    const t0 = performance.now();
    const frame = now => {
      const t = now - t0;
      ctx.clearRect(0, 0, W, H);
      for (const p of P) {
        p.vy += .38; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - t / 2800); ctx.fillStyle = p.c;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, 7); ctx.fill(); } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      if (t < 2800) requestAnimationFrame(frame); else cv.remove();
    };
    requestAnimationFrame(frame);
  }

  // ---- Отсчёт до каникул ----
  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; };
  const CD = { party: false }, FX_KEY = 'ediary-stats-fx';
  function countdownHtml() {
    CD.party = false;
    const acts = S.actsV;
    if (!acts || !acts.length) return '';
    const now = Date.now(), sod = new Date(); sod.setHours(0, 0, 0, 0);
    const days = ts => Math.max(0, Math.ceil((ts - sod.getTime()) / 864e5));
    const hol = acts.filter(a => a.type === 'HOLIDAYS' && a.title !== 'ADDITIONAL_HOLIDAYS').sort((a, b) => a.start_date - b.start_date);
    const qs = acts.filter(a => a.type === 'QUARTER').sort((a, b) => a.start_date - b.start_date);
    const inHol = hol.find(h => h.start_date <= now && now < h.end_date + 864e5);
    const m = new Date().getMonth();
    const emo = m === 11 || m === 0 || m === 1 ? '🎄' : m >= 8 && m <= 10 ? '🍂' : m >= 2 && m <= 4 ? '🌷' : '☀️';
    if (inHol) {
      const back = qs.find(q => q.start_date > now);
      const n = back ? days(back.start_date) : 0;
      return `<span>🎉 Каникулы!${n ? ` До учёбы ${n} ${plural(n, 'день', 'дня', 'дней')}` : ''}</span>`;
    }
    const next = hol.find(h => h.start_date > now) || null;
    const q = qs.find(x => x.start_date <= now && now <= x.end_date + 864e5);
    if (!next && !q) return '';
    const target = next ? next.start_date : q.end_date + 864e5;
    const n = days(target);
    const pct = q ? Math.min(100, Math.max(0, (now - q.start_date) / (q.end_date + 864e5 - q.start_date) * 100)) : 0;
    CD.party = !!next && n <= 1;
    if (CD.party) return `<span>🥳 ${n ? 'Завтра каникулы!' : 'Каникулы начинаются!'}</span>`;
    return `<span>${emo} До ${next ? 'каникул' : 'конца четверти'} ${n} ${plural(n, 'день', 'дня', 'дней')}</span>${q ? `<i class="cdbar" title="${Math.round(pct)}% четверти позади"><b style="width:${pct.toFixed(1)}%"></b></i>` : ''}`;
  }
  function updateCountdown() {
    const el = page && page.querySelector('.banner .cd');
    if (el) el.innerHTML = countdownHtml();
    const today = new Date().toDateString();
    if (CD.party && el && lsGet(FX_KEY, {}).party !== today) { lsSet(FX_KEY, { party: today }); setTimeout(confetti, 700); } // последний день перед каникулами — конфетти (раз в день)
  }

  // ---- Калькулятор отметок ----
  S.calc = { q: null, subj: null, add: [] };
  const roundMark = avg => Math.floor(avg + 0.5); // 8,5 → 9 (как в школе)
  function needFor(sum, cnt, target, mark) {
    const thr = target - 0.5;
    if (cnt && sum / cnt >= thr) return 0;
    if (mark <= thr) return null; // такой отметкой не дотянуть
    return Math.max(1, Math.ceil((cnt * thr - sum) / (mark - thr)));
  }
  function renderCalc() {
    const d = S.data, c = S.calc;
    if (!c.q || !d.quarters.some(q => q.uuid === c.q)) c.q = currentQuarter(d.quarters) === 'all' ? (d.quarters[0] || {}).uuid : currentQuarter(d.quarters);
    const st = compute(d, c.q);
    const qtabs = d.quarters.filter(q => q.start_date <= Date.now())
      .map(q => `<button class="tab ${c.q === q.uuid ? 'on' : ''}" data-act="cq" data-q="${esc(q.uuid)}">${esc(qName(q.title))}</button>`).join('');
    const subs = st.subjects.filter(s => s.cnt).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const chips = subs.map(s => `<button class="cs ${c.subj === s.id ? 'on' : ''}" data-act="csub" data-s="${esc(s.id)}"><span>${esc(s.name)}</span><b class="pill p-${tone(s.avg)}">${fmt(s.avg)}</b></button>`).join('');
    let body = `<div class="tabs">${qtabs}</div>
      <div class="section"><div class="shead">Выберите предмет</div>${subs.length ? `<div class="cgrid">${chips}</div>` : '<div class="muted">В этой четверти отметок пока нет.</div>'}</div>`;
    const s = subs.find(x => x.id === c.subj);
    if (s) {
      const sum0 = s.sum, cnt0 = s.cnt, avg0 = s.avg, r0 = roundMark(avg0);
      const sum = sum0 + c.add.reduce((a, b) => a + b, 0), cnt = cnt0 + c.add.length, avg = sum / cnt, r = roundMark(avg);
      const delta = r - r0;
      const cur = s.vals.map(v => `<span class="pill p-${tone(v)}">${v}</span>`).join('');
      const added = c.add.map((v, i) => `<button class="pill p-${tone(v)} cadd-pill" data-act="cdel" data-i="${i}" title="Убрать">${v}<small>×</small></button>`).join('');
      const keys = Array.from({ length: 10 }, (_, i) => 10 - i).map(v => `<button class="ck" data-act="cadd" data-v="${v}" style="--h:${hue(v)}">${v}</button>`).join('');
      const targets = [];
      for (let T = Math.min(10, r + 1); T <= 10 && targets.length < 4; T++) if (T > r) targets.push(T);
      const rows = targets.map(T => {
        const cells = [10, 9, 8, 7].map(m => { const n = needFor(sum, cnt, T, m); return `<td>${n === null ? '<span class="muted">—</span>' : `<b>${n}</b>×${m}`}</td>`; }).join('');
        return `<tr><th><span class="pill p-${tone(T)}">${T}</span><small>от ${String(T - 0.5).replace('.', ',')}</small></th>${cells}</tr>`;
      }).join('');
      // ниже какой отметки нельзя опускаться, чтобы не потерять текущую
      const keep = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find(m => roundMark((sum + m) / (cnt + 1)) >= r);
      body += `<div class="section"><div class="shead">${esc(s.name)}</div>
        <div class="crow"><span class="lbl">Сейчас (${cnt0} отм.)</span><div class="marks">${cur}</div></div>
        <div class="cres">
          <div><span class="lbl">Средний сейчас</span><b class="big t-${tone(avg0)}">${fmt(avg0)}</b><span class="muted">в четверти: ${r0}</span></div>
          <div class="arrow">→</div>
          <div><span class="lbl">${c.add.length ? 'С новыми отметками' : 'Добавьте отметки ниже'}</span><b class="big t-${tone(avg)}">${fmt(avg)}</b><span class="${delta > 0 ? 't-a' : delta < 0 ? 't-e' : 'muted'}">в четверти: ${r}${delta > 0 ? ` ▲ +${delta}` : delta < 0 ? ` ▼ ${delta}` : ''}</span></div>
        </div>
        <div class="crow"><span class="lbl">Что если получу…</span><div class="ckeys">${keys}</div></div>
        ${c.add.length ? `<div class="crow"><span class="lbl">Добавлено (нажмите, чтобы убрать)</span><div class="marks">${added}<button class="btn ghost sm" data-act="creset">Сбросить</button></div></div>` : ''}
      </div>
      <div class="section"><div class="shead">Как поднять отметку</div>
        ${targets.length ? `<div class="ctable"><table><thead><tr><th>Цель</th><th>десятками</th><th>девятками</th><th>восьмёрками</th><th>семёрками</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="note">Сколько отметок подряд нужно, чтобы средний дошёл до цели (школа округляет: 8,5 → 9). «—» — такой отметкой не дотянуть.${keep ? ` Чтобы не потерять ${r}, следующая отметка должна быть не ниже <b>${keep}</b>.` : ''}</p>`
        : `<div class="muted" style="text-align:center;padding:12px">Уже 10 — выше некуда 🎉${keep ? ` Чтобы не потерять 10, следующая отметка — не ниже ${keep}.` : ''}</div>`}
      </div>`;
    }
    setPage(shell(body));
  }

  function render() {
    const d = S.data;
    const st = compute(d, S.quarter);
    const tabs = [{ uuid: 'all', title: 'Весь год' }, ...d.quarters.filter(q => q.start_date <= Date.now())]
      .map(q => `<button class="tab ${S.quarter === q.uuid ? 'on' : ''}" data-act="q" data-q="${esc(q.uuid)}">${esc(q.uuid === 'all' ? q.title : qName(q.title))}</button>`).join('');

    const subs = [...st.subjects].sort(S.sort === 'avg'
      ? (a, b) => (Number.isNaN(a.avg) ? 99 : a.avg) - (Number.isNaN(b.avg) ? 99 : b.avg)
      : (a, b) => a.name.localeCompare(b.name, 'ru'));

    const subjHtml = subs.map((s, i) => {
      const meta = [`<span><b>${s.cnt}</b> отм.</span>`];
      if (s.absent) meta.push(`<span class="t-abs"><b class="t-abs">${s.absent}</b> пропуск.</span>`);
      if (s.final) meta.push(`<span>За четверть: <b>${esc(s.final)}</b></span>`);
      if (s.target && s.need) meta.push(`<span>До ${s.target}: <b>${s.need}×10</b></span>`);
      const last = s.series.slice(-16).map(p => `<span class="pill p-${tone(p.v)}">${p.v}</span>`).join('');
      const tr = s.trend > 0 ? '<span class="trend t-a" title="Растёт">▲</span>' : s.trend < 0 ? '<span class="trend t-e" title="Падает">▼</span>' : '';
      return `<div class="subj" style="--i:${Math.min(i, 14) + 9}"><div class="subj-top"><div class="subj-name" title="${esc(s.name)}">${esc(s.name)}</div>${tr}<div class="avg t-${tone(s.avg)}">${fmt(s.avg)}</div></div>
        <div class="subj-body"><div class="subj-meta">${meta.join('')}</div>${spark(s.series)}${last ? `<div class="marks">${last}</div>` : ''}</div></div>`;
    }).join('');

    const freshSet = new Set([...S.newMarks, ...(S.shownNew || [])].map(k => k.split('|').slice(0, 3).join('|')));
    const recent = st.recent.map(m => {
      const isNew = freshSet.has(`${dayKey(m.date)}|${m.title}|${m.mark}`);
      return `<div class="row ${isNew ? 'fresh' : ''}"><span class="pill p-${markTone(m)}">${esc(m.mark)}</span><span class="grow">${esc(m.name)}${isNew ? ' <span class="newtag">новая</span>' : ''}</span><span class="muted">${dateStr(m.date)}</span></div>`;
    }).join('');
    const high = st.count ? Math.round((st.dist[9] + st.dist[10]) / st.count * 100) : 0;

    const body = !st.subjects.length
      ? `<div class="tabs">${tabs}</div><div class="center">За этот период отметок пока нет.</div>`
      : `<div class="tabs">${tabs}</div>
      <div class="kpis">
        <div class="kpi" style="--i:0" data-act="confetti" title="Нажмите 🎉"><b class="t-${tone(st.avg)}" data-count="${st.avg}" data-dec="2">${fmt(st.avg)}</b><span>Средний балл</span></div>
        <div class="kpi" style="--i:1"><b data-count="${st.count}">${st.count}</b><span>Отметок</span></div>
        <div class="kpi" style="--i:2"><b class="t-a" data-count="${high}" data-suf="%">${high}%</b><span>Отметок 9–10</span></div>
        <div class="kpi" style="--i:3"><b class="${st.absent ? 't-abs' : ''}" data-count="${st.absent}">${st.absent}</b><span>Пропусков</span></div>
      </div>
      <div class="grid2">
        <div class="section" style="--i:4"><div class="shead">Распределение отметок</div>${distBars(st.dist)}</div>
        <div class="section" style="--i:5"><div class="shead">Итоги</div><div class="rows">
          ${st.best ? `<div class="row"><span class="pill p-${tone(st.best.avg)}">${fmt(st.best.avg)}</span><span class="grow"><span class="lbl">Лучший предмет</span>${esc(st.best.name)}</span></div>` : ''}
          ${st.worst && st.worst !== st.best ? `<div class="row"><span class="pill p-${tone(st.worst.avg)}">${fmt(st.worst.avg)}</span><span class="grow"><span class="lbl">Слабее всего</span>${esc(st.worst.name)}</span></div>` : ''}
          ${subs.filter(s => s.trend < 0).map(s => `<div class="row"><span class="pill p-e">▼</span><span class="grow"><span class="lbl">Снижается</span>${esc(s.name)}</span></div>`).join('')}
          ${subs.filter(s => s.trend > 0).map(s => `<div class="row"><span class="pill p-a">▲</span><span class="grow"><span class="lbl">Растёт</span>${esc(s.name)}</span></div>`).join('')}
        </div></div>
      </div>
      <div class="grid2">
        <div class="section" style="--i:6"><div class="shead">Паутина предметов</div>${radar(st.subjects)}</div>
        <div class="section" style="--i:7"><div class="shead">Карта отметок по дням</div>${heatmap(d, S.quarter)}</div>
      </div>
      <div class="section" style="--i:8"><div class="shead">По предметам<button data-act="sort">${S.sort === 'name' ? 'По баллу' : 'По алфавиту'}</button></div><div class="subjects">${subjHtml}</div></div>
      <div class="section"><div class="shead">Последние отметки</div><div class="rows">${recent}</div></div>
      <p class="note">▲▼ — последние отметки заметно выше/ниже прежних. «До 9: 3×10» — сколько десяток подряд нужно, чтобы средний дошёл до 8,5. Синяя линия — средний балл по ходу периода, точки — отдельные отметки, пунктир — уровень 8,5.<br>Обновлено ${new Date(d.loadedAt).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>`;

    const fxKey = `${S.quarter}|${d.loadedAt}`;
    const fresh = S.fxKey !== fxKey;
    S.fxKey = fxKey;
    setPage(shell(body));
    if (S.newMarks.size) setTimeout(markAllSeen, 1500); // показали — значит просмотрены
    page.classList.toggle('fx-in', fresh && fxOn());
    if (fresh && fxOn()) {
      countUp();
      const weekAgo = Date.now() - 7 * 864e5;
      if (!S.confettiDone && d.marks.some(m => m.date >= weekAgo && m.mark === '10')) { S.confettiDone = true; setTimeout(confetti, 500); }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  setTimeout(() => checkVpn(false), 2500); // после загрузки страницы
  setTimeout(() => loadPresets(false), 3000); // темы автора
  if (SET.tilt !== 'off') gyroStart();

  // Сайт — SPA: страница перерисовывается без перезагрузки. Следим, чтобы кнопки не пропадали.
  let queued = false;
  function tick() {
    queued = false;
    if (!document.body) return;
    applyTheme(); // на случай, если сайт перезаписал <head>
    if (!fabHost) mount();
    else if (!fabHost.isConnected) document.body.appendChild(fabHost);
    if (V.open) {
      if (V.container && !pageHost.isConnected) close(); // сайт перерисовал область — выходим
      else hideSiblings();
    }
    placeInline();
    placeSidebar();
    placeLogo();
    placeTitle();
    placeHwTab();
    colorMarks();
    seedSeen();
    updateSeason();
    if (EM.open) {
      if (!EM.btn.isConnected || !EM.row.isConnected) embedExit(); // сайт перерисовал страницу
      else embedHide(); // новые элементы под кнопками — тоже прячем
    }
    updateFab();
  }
  new MutationObserver(() => { if (!queued) { queued = true; setTimeout(tick, 250); } })
    .observe(document.documentElement, { childList: true, subtree: true });
  setInterval(tick, 3000);
})();
