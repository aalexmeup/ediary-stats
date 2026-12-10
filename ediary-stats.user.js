// ==UserScript==
// @name         Статистика дневника
// @namespace    ediary-stats
// @version      1.14.1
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

  const VERSION = '1.14.1';
  const UPDATE_URL = 'https://raw.githubusercontent.com/aalexmeup/ediary-stats/main/ediary-stats.user.js';

  // ---------- 0. Настройки и тёмная тема (применяется сразу, чтобы не мигало белым) ----------
  const SET_KEY = 'ediary-stats-settings';
  // theme: light | dark | auto | p:<id> (тема автора из themes.json) | m:<id> (своя тема)
  // logo: custom | site; marks/fx/vpn/tilt: on | off; season: auto | snow | leaves | petals | fireflies | off
  const SET = { theme: 'light', logo: 'custom', marks: 'on', fx: 'on', vpn: 'on', season: 'auto', tilt: 'on', title: '', topbar: 'on' }; // title: свой заголовок сайта ('' — как на сайте)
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
    /* Телефон: шапка и выезжающее меню у сайта залиты синим (= акцент темы) — делаем как на компьютере: цвет карточек и текст темы */
    html.eds-theme header.MuiAppBar-root, html.eds-theme .MuiModal-root .MuiDrawer-paper { background: var(--eds-paper) !important; color: var(--eds-text) !important; box-shadow: 0 1px 0 var(--eds-line), 0 8px 24px rgba(0,0,0,.25) !important; }
    html.eds-theme header.MuiAppBar-root *:not(.MuiChip-root, .MuiChip-root *), html.eds-theme .MuiModal-root .MuiDrawer-paper *:not(.MuiChip-root, .MuiChip-root *, a.active, a.active *) { color: var(--eds-text) !important; }
    html.eds-theme .MuiModal-root .MuiDrawer-paper hr, html.eds-theme .MuiModal-root .MuiDrawer-paper .MuiDivider-root { border-color: var(--eds-line) !important; }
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
    prop('--eds-paper', T && T.colors.paper);
    prop('--eds-text', T && T.colors.text);
    prop('--eds-line', T && toCss(mixC(parseColor(T.colors.paper.slice(0, 7)), parseColor(T.colors.text), .18)));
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
  // Смайлик для логотипа (без фона); надпись рядом — обычным текстом, см. placeLogo()
  const LOGO_EMOJI = 'data:image/webp;base64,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';
  // На сайте логотип = ссылка data-testid="side-menu-logo" (меню) или "header-logo" (мобильная шапка):
  // внутри круглая иконка <svg>, а следом отдельный <svg> с надписью «Электронная школа». Прячем оба, ставим картинку.
  const LOGO_LINKS = 'a[data-testid="side-menu-logo"], a[data-testid="header-logo"]';
  // Логотип: смайлик картинкой + надпись настоящим текстом — шрифтом темы (или сайта), цветом под тему.
  // Светлая — синяя плашка, тёмная — серая, своя тема — без фона.
  function placeLogo() {
    const custom = SET.logo !== 'site', T = theme();
    const font = T && T.font ? `'${T.font}', 'Inter Variable', Inter, sans-serif` : `'Inter Variable', Inter, sans-serif`;
    const look = T ? { bg: 'transparent', fg: T.colors.text } : isDark() ? { bg: '#3a3a3a', fg: '#fff' } : { bg: '#4882de', fg: '#fff' };
    const mode = custom ? [look.bg, look.fg, font].join('|') : '';
    for (const a of document.querySelectorAll(LOGO_LINKS)) {
      const next = a.nextElementSibling;
      const mark = next && next.tagName.toLowerCase() === 'svg' ? next : null;
      const icon = a.querySelector(':scope > svg');
      let el = a.querySelector(':scope > .eds-logo');
      if (el && el.dataset.m !== mode) { el.remove(); el = null; }
      if (mode && !el) {
        el = document.createElement('span');
        el.className = 'eds-logo';
        el.dataset.m = mode;
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', 'Электронный Недодневник');
        el.style.cssText = `display:flex;align-items:center;gap:6px;height:52px;padding:0 ${T ? 0 : 12}px 0 ${T ? 0 : 4}px;border-radius:8px;background:${look.bg};box-sizing:border-box;max-width:100%;text-decoration:none;`;
        const em = document.createElement('img');
        em.src = LOGO_EMOJI; em.alt = '';
        em.style.cssText = 'height:46px;width:auto;display:block;flex:none;margin:0 2px;';
        const tx = document.createElement('span');
        tx.innerHTML = 'Электронный<br>Недодневник';
        tx.style.cssText = `display:block;color:${look.fg};font-family:${font};font-size:15px;font-weight:400;line-height:1.25;letter-spacing:.01em;white-space:nowrap;text-align:left;`;
        el.append(em, tx);
        a.appendChild(el);
      }
      if (a.style.textDecoration !== (custom ? 'none' : '')) a.style.textDecoration = custom ? 'none' : ''; // без подчёркивания ссылки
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

  // ---- Верхняя панель с заголовком: можно скрыть (только на компьютере — на телефоне в ней кнопка меню) ----
  const TB = { el: null };
  function placeTopBar() {
    const side = document.querySelector('a[data-testid="side-menu-logo"]');
    const desktop = !!(side && side.getClientRects().length);
    let bar = TB.el && TB.el.isConnected ? TB.el : null;
    if (!bar) {
      const t = document.querySelector('[data-eds-title]');
      bar = (t && t.closest('header, .MuiAppBar-root')) || document.querySelector('header.MuiAppBar-root');
      if (!bar || bar.contains(side)) return;
      TB.el = bar;
    }
    const v = SET.topbar === 'off' && desktop ? 'none' : '';
    if (bar.style.display !== v) bar.style.display = v;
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
      placeTopBar();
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
        <div class="set"><div class="grow">Верхняя панель<span class="lbl">Полоса с заголовком над страницей. Скрывается только на компьютере — на телефоне в ней кнопка меню</span></div>
          ${seg('topbar', [['on', 'Показывать'], ['off', 'Скрыть']])}</div>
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
    placeTopBar();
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
