# Дневник++ (Статистика дневника) — e-diary userscript

Adds a statistics page to **diary.e-schools.by** (Belarus "Электронная школа"):
averages per subject, mark distribution, trends, absences, quarter marks and
"how many 10s to reach the next mark", plus a **homework** tab and a **settings** tab
(dark theme). Everything runs in the browser. No server
is involved and no password is entered: the script reuses the site's own login.

- Script: `ediary-stats.user.js` (single file, no dependencies)
- Current version: **1.14.1** (1.5.0: homework tab, settings, dark theme · 1.5.1: dark theme = black + gray, no blue · 1.5.2: custom logo "Электронный Недодневник" · 1.6.0: "Домашние задания" button on the diary page, logo fixed for the real site · 1.6.1: gray logo in dark theme (`LOGO_DARK`), logo 52px · 1.6.2: dark theme: yellow highlights and light-blue borders → gray · 1.7.0: colored mark cells, green 10 → scarlet 1 · 1.8.0: visual effects — aurora banner, count-up, subject radar, day heatmap, confetti, shine on 10s · 1.9.0: "Проверить обновления" in settings · 1.10.0: VPN warning popup · 1.10.1: entry buttons renamed «Дневник++»; `@name` kept so managers keep updating the same script) · 1.11.0: week cache, new-mark badges, holiday countdown, colored final marks, «Калькулятор отметок» · 1.11.1: menu items also in the phone slide-out menu · 1.12.0: themes (author presets from `themes.json`, own themes with an editor, theme codes), seasonal effects + New Year garland, 3D card tilt · 1.12.1: theme font only replaces the site's Inter (headings and icon fonts kept); transparent logo in themes (`LOGO_EMOJI` + `LOGO_TEXT` mask tinted with the theme's text color) · 1.13.0: «Заголовок сайта» setting (own title in the header + tab/window title, `placeTitle()`), theme option `titleFont` = theme font also for headings (Unbounded) · 1.13.1: logo text is real text in the theme's font (no more Montserrat picture), original transparent smiley (`LOGO_EMOJI`), old `LOGO`/`LOGO_DARK` images removed · 1.14.0: «Верхняя панель» setting hides the site's top title bar on desktop (`placeTopBar()`; kept on phones, where it holds the menu button) · 1.14.1: in themes the phone header (`header.MuiAppBar-root`) and slide-out menu (`.MuiModal-root .MuiDrawer-paper`), which the site fills with its blue, use the theme's card color + text color like on desktop)
- Built: Dec 2026

---

## 1. Installing

**Easiest (auto-updates):** with Tampermonkey/Violentmonkey installed, open
<https://raw.githubusercontent.com/aalexmeup/ediary-stats/main/ediary-stats.user.js> and press **Install**. The manager then checks that link and updates the script by itself
(Tampermonkey: once a day by default. Settings → General → "Check interval" changes it; "Check for userscript updates" in the menu forces it).

**Releasing an update:** change the code, raise `// @version` **and** `const VERSION` (the manager only updates when `@version` goes up), commit, `git push`.

| Platform | Manager | How |
|---|---|---|
| PC (Chromium) | Tampermonkey or Violentmonkey | New script → paste the file → Ctrl+S. In `chrome://extensions` → manager → Details, turn on **Allow user scripts** (or Developer mode). |
| Android (Firefox, Iceraven) | Tampermonkey or Violentmonkey | **Don't paste.** The Android clipboard cuts it at 20,000 chars and the script breaks with `SyntaxError`. Install from a URL instead (see below). |
| iPhone / iPad (Safari) | **Userscripts** app (free, App Store) or Tampermonkey for Safari (paid) | Install the app → Settings → Apps → Safari → Extensions → Userscripts: **On**, allow on `diary.e-schools.by` (or "All websites"). Then open the install link in Safari → tap the puzzle icon (ᴀA) → Userscripts → **Install**. Updates: the app checks `@updateURL` (Userscripts → "Check for updates"), or use "Проверить обновления" in the script's settings. Not tested on a real iPhone yet. |

**Installing on Android from this PC over USB:**
```fish
adb reverse tcp:8765 tcp:8765
cd /path/with/only/the/script; python3 -m http.server 8765 --bind 127.0.0.1
# on the phone, open: http://localhost:8765/ediary-stats.user.js → Install / Reinstall
```
Use only **one** manager per browser. The script won't run twice anyway, because of the `window.__ediaryStats` guard.

**VPN:** the site blocks foreign IPs. On the PC, NordVPN's allowlist has
`195.50.22.197/32` (diary) and `195.50.22.17/32` (login, oauth.rios.unibel.by).
On the phone, exclude the browser from the VPN (split tunneling).

---

## 2. How it works

```
page loads ─► script starts at document-start (@inject-into page)
           ├─ hooks XMLHttpRequest → captures school/class/student IDs from the site's own API calls
           ├─ token: localStorage["e-school-auth-diary"].authToken (the site refreshes it every minute)
           │          fallback: Authorization header captured from the site's XHR
           ├─ if no IDs captured yet → resolveBase(): POST …/students/{id}/classes to find the class
           └─ adds UI: sidebar item "Статистика", button under the week date, floating button
click ─► show() picks the tab (S.view): stats | hw | settings
stats ─► load(): week list → lessons for every past week (4 in parallel) + final marks + subjects
      ─► compute(): stats per quarter → render() into a Shadow DOM inside the content area
hw    ─► (from our tab, or the «Домашние задания» button on the diary page) pickHwStart(): first school day after today (Fri → Mon) → loads only that week → renderHw()
         (‹ › loads other weeks on demand; weeks/lessons are cached in S.cache, shared with stats)
```

### Code map (`ediary-stats.user.js`)
| Part | What it does |
|---|---|
| 0. `SET`, `applyTheme()` | Settings in localStorage `ediary-stats-settings` (`{theme: light\|dark\|auto}`). Dark theme recolors the site's own CSS rules (`recolorAll()`, plus a hook on `CSSStyleSheet.insertRule`, which MUI/emotion uses): white → black, light grays/blue-grays → dark gray, blue accent → gray, text → light, colored marks kept. Original values are saved, so switching back to light restores them. Mapping rules: `darkColor()`. Our Shadow DOM pages use `.root.dark` CSS variables. Inline `style="…"` colors and SVG `fill` attributes are not recolored |
| 1. XHR hooks, `currentToken()`, `api()`, `resolveBase()` | Getting the auth token and IDs, making API calls |
| 2. `cache()`, `getWeeks()`, `weekDays()`, `load()` | Cached week list / lessons per week; `load()` downloads the whole year of marks |
| 3. `compute()`, `tensNeeded()`, `currentQuarter()` | All the math: averages, distribution, trends, "До 9: N×10" |
| 3б. `hwText()`, `schoolDays()`, `hwItems()`, `pickHwStart()` | Homework: normalizes the `homework` field (string / object / list / HTML), picks the start day |
| 4. `CSS`, `shell()`, `render()`, `renderHw()`, `renderSettings()` | Interface, styled with the site's own theme. `shell()` = banner + tab bar. To add a setting: add a default to `SET` and a row in `renderSettings()` using `seg(key, options)` |
| `LOGO`, `placeLogo()` | Replaces the site's logo (setting `logo: custom\|site`). On the site the logo is `a[data-testid="side-menu-logo"]` (sidebar) / `a[data-testid="header-logo"]` (mobile header) with a 40×40 icon `<svg>` inside, followed by a sibling `<svg>` wordmark. We hide both and put our `<span class="eds-logo">` into the link: the smiley (`LOGO_EMOJI`, transparent WebP) + «Электронный Недодневник» as real text in the theme font (or the site's Inter). Light = blue plate, dark = gray plate, own theme = no plate, theme text color. To change the smiley: `magick in.png -trim -resize x104 -quality 90 out.webp`, replace the base64 in `LOGO_EMOJI` |
| `weekDays()`, `weeksStore*()`, `gotWeek()` | Week cache in `localStorage` `ediary-stats-weeks` (trimmed slots, per child). Weeks that ended >14 days ago are reused for 7 days; recent weeks are always refetched; 2 parallel requests + 150 ms pause. The site's own `/lessons` XHR responses are captured in the XHR hook (`gotWeek`) — free cache + new-mark source. «Обновить» clears it |
| `seedSeen()`, `noteMarks()`, `markAllSeen()`, `updateBadges()` | New marks: `localStorage` `ediary-stats-seen` keeps keys `day\|subject\|mark\|n`. First run seeds the last 3 weeks; marks older than 21 days before that are never "new". New marks → red `+N` badge on «Дневник++» (menu, button, round button), glowing cell (`.eds-new`) in the diary (matched by the table's date + «Предмет» column), «новая» tag in «Последние отметки». Seen when Дневник++ shows them |
| `countdownHtml()` | Banner: «🎄 До каникул N дней» (next `HOLIDAYS` from `time_activities`) + quarter progress bar; during holidays «Каникулы! До учёбы N дней» |
| `renderCalc()`, `needFor()` | «Калькулятор отметок» (sidebar item + tab): pick quarter + subject, add what-if marks, see new average and rounded quarter mark (8,5 → 9); table: how many 10/9/8/7 in a row reach each higher mark; the lowest next mark that keeps the current one |
| `checkVpn()`, `myCountry()` | VPN warning (setting `vpn: on\|off`): asks geojs.io (fallback api.country.is) for the country of the current internet route (cached 30 min). Not `BY` → popup «Похоже, включён VPN». «Понятно» hides it until tomorrow, «Не показывать» turns the setting off. Shown again (forced) when loading data fails. A userscript **cannot** bypass or switch off a VPN — that is the VPN app's split tunneling / allowlist. Note: with split tunneling (like the PC's NordVPN allowlist) the popup still appears, because the check goes through the VPN while the diary doesn't — press «Не показывать» there |
| `checkUpdate()`, `updateRow()` | Settings → Обновления: fetches `UPDATE_URL` (raw GitHub, CORS allowed, site has no CSP), compares `@version` with `VERSION`. Newer → "Обновить до X" link to the `.user.js` (the manager then offers the update) and a red dot on the Настройки tab. Also checks quietly when the page opens, at most every 6 h (`localStorage` `ediary-stats-update`) |
| `radar()`, `heatmap()`, `countUp()`, `confetti()`, `fxOn()` | Effects (setting `fx: on\|off`, off automatically with *reduce motion*): aurora blobs in the banner, staggered pop-in (`.page.fx-in`, only when the period/data changes — not on sort clicks), count-up KPIs, subject radar (SVG), GitHub-style day heatmap (click a day for its marks), confetti on tapping the average or once per session after a 10 in the last 7 days, shine (`.eds-ten`) on 10s in the site's table |
| `markColor()`, `colorMarks()` | Tints the mark cells in the site's day tables (setting `marks: on\|off`): hue = (mark−1)/9·120 (10 green → 1 scarlet), 30 % opacity; `8/9` uses the average, `н` stays uncolored. Finds the column by its header text `Отметка` (also the «Итоговые отметки» table: header `Предмет` + quarter/year columns); each lesson in the cell is a separate block (separated by `<hr>`) |
| `EM`, `placeHwTab()`, `embedEnter()`, `embedExit()` | Third button "Домашние задания" next to the site's "Текущие уроки" / "Итоговые отметки" (MUI Buttons; selected = `MuiButton-contained`, else `-outlined`). Clicking it swaps classes with the site's buttons, hides the row's week switcher and everything below the row, and inserts the homework view (`#ediary-stats-hw`). Clicking a site button or a menu item restores the page. Structure (from the site's `DiaryPage` bundle): `row > stack > group > [buttons]`, then content siblings |
| `placeSidebar()`, `placeInline()`, `findContainer()` (menu: `MENU_ITEMS` — desktop `nav`, phone `.MuiDrawer-paper`, which MUI renders at the end of `<body>`; `closeDrawer()` clicks its backdrop) | Where the script plugs into the site's React page |
| `normTheme()`, `themeFn()`, `curTheme()`, `rootVars()` | Themes. `SET.theme` = `light\|dark\|auto\|p:<id>` (preset from `themes.json`) `\|m:<id>` (own theme, `localStorage` `ediary-stats-mythemes`). `themes.json` is fetched from raw GitHub at most every 10 min, cached in `ediary-stats-themes`, so new presets appear without a script update. `normTheme()` validates everything (hex colors only, Google Fonts name `[A-Za-z0-9 ]`, background = https URL or CSS gradient) — theme codes and JSON can't inject CSS. `themeFn()` maps the site's colors like `darkColor()`, but to the theme's colors; `rootVars()` gives our Shadow DOM the same palette |
| `renderSettings()`, `editorHtml()`, `onThemeAct()`, `onPageInput()` | Settings → Тема: theme cards, «Создать тему» editor with live preview (`DRAFT`), «Скопировать код» (`EDT1:` + base64 JSON), «Вставить код темы», «JSON для themes.json» |
| `updateSeason()`, `effectKind()`, `seasonFrame()` | Seasonal effects (setting `season: auto\|snow\|leaves\|petals\|fireflies\|off`; a theme's `effect` overrides it, `none` = no effect): one click-through canvas `#ediary-stats-season` on top. Auto: Dec–Feb snow, Mar–May petals, Jun–Aug fireflies, Sep–Nov leaves. Snow from 15 Dec to 14 Jan adds a blinking garland at the top. ~30 fps on phones. Off with «Эффекты» or *reduce motion* |
| `tiltInit()`, `gyroStart()`, `askGyro()` | 3D tilt (setting `tilt`): `.kpi`, `.subj`, `.tcard` follow the mouse with a glare; on phones they follow the phone's tilt (`deviceorientation`; iPhone asks permission when the setting is switched on) |
| `tick()` + MutationObserver | Re-adds the buttons when the SPA redraws the page |

### Making themes (`themes.json`)
Easiest: Настройки → «Создать тему», pick colors (the site changes live), then «JSON для themes.json» and paste the result into the `themes` list in `themes.json`, commit, push. Every device gets it within ~10 minutes, no script update needed. Fields:

| Field | Meaning |
|---|---|
| `id` | Unique, `a-z 0-9 _ -`. Don't change it later, or people using the theme fall back to light |
| `name` | Shown on the card (max 30 chars) |
| `base` | `dark` or `light`: how to recolor site colors the theme doesn't name |
| `colors.bg` / `paper` / `text` | Page background / white cards / text. `paper` may have alpha (`#12263acc`) for see-through cards |
| `colors.accent` / `onAccent` / `link` | Replaces the site's blue / text on it / links and icons (last two optional, picked automatically) |
| `colors.head` / `today` | Light-blue table and day headers / the yellow "today" highlight |
| `effect` | `snow`, `leaves`, `petals`, `fireflies`, `stars`, `none`, or omit = user's seasonal setting |
| `font` | Google Fonts family with Cyrillic (e.g. `Nunito`, `Comfortaa`, `Rubik`) |
| `bgImage` | `https://…` image or a CSS gradient; makes the gray page background transparent |
| `glass` | `true` = frosted-glass blur under cards |
| `titleFont` | `true` = the `font` is also used for headings, the site title and the menu (the site's Unbounded). Default: only body text (Inter) |

### Site theme (taken from the site's bundle)
Fonts: `Inter Variable` for text, `Unbounded Variable` for headings. Colors: primary `#4982DD`, light-blue
headers `#DCE5F1`, page `#F0F2F5`, text `#252525` / `#5E5E5E`. Radii: 8 / 16 / 20px.

---

## 3. API reference

Base: `https://diary.e-schools.by/api/v1/education/diary`, header `Authorization: <authToken>` (raw, no "Bearer").
`S = /schools/{school}/classes/{class}/students/{student}`

| Endpoint | Returns |
|---|---|
| `GET /time_activities` | Quarters and holidays: `{uuid, type: QUARTER\|HOLIDAYS, title: FIRST_QUARTER…, start_date, end_date}` |
| `GET /time_activities/week_activities` | All weeks of the year: `{uuid, summary, time_activity_id (→ quarter), start_ts, end_ts}` |
| `GET S/lessons?week_activity_uuid=…` | Days → `slots[]` with `subject_id`, `subject_title`, `homework`, **`lesson_mark`** |
| `GET S/final/whole` | `{marks: {subject_id: {FIRST_QUARTER: {mark, kind}}}}` |
| `GET S/educational_subjects` | `[{uuid, name}]` |
| `POST /schools/{school}/students/{student}/classes` body `{"from":"dd.MM.yyyy","to":"dd.MM.yyyy"}` | `{classes_by_date, classes:[{uuid, class_number}]}` |

`lesson_mark` = `{mark: "9", kind: "SINGLE"}`, `{mark: "8/9", kind: "DOUBLE"}` or `{mark: "н", kind: "ABSENT"}`.

localStorage `e-school-auth-diary` = `{school:{org_id}, person:{profile_id, person_kind, activeChild?…}, authToken, refreshToken, issuedAt}`.
For a parent account, `person_kind` is `PARENT` and the student is `person.activeChild`.

---

## 4. When something breaks

| Symptom | Likely cause | What to give the AI |
|---|---|---|
| No buttons at all | Script not running: manager permissions, or a truncated install (`SyntaxError` in the console) | Console errors (F12), the manager's script list |
| Buttons missing, but the stats open from the floating button | Site redesign: `placeSidebar` / `placeInline` / `placeHwTab` / `placeLogo` selectors | Saved page (Ctrl+S, "Webpage, Complete") |
| Stats empty, or "HTTP 4xx" | API changed | New HAR: F12 → Network → filter `api/v1` → click around → **Save all as HAR (sanitized)** |
| "Дневник ещё загружается" never goes away | Login storage key or format changed | Names of the `localStorage` keys (not their values) |

**Prompt for any AI (Claude, OpenCode/Qwen…):**
> Read README.md and ediary-stats.user.js in this folder. The script stopped working: <symptom>.
> Here is <the console error / HAR / saved page>. Find the cause and fix it, keeping the code style.

---

## 5. Testing tools (`tools/`)

| File | Use |
|---|---|
| `har-to-fixtures.py` | `python3 -I tools/har-to-fixtures.py file.har` → `tools/fixtures.js` (contains real marks, gitignored) |
| `test-page.html` | Offline page (opens the stats; to test other tabs, click them via a small script — see `.view[data-v=hw]`) that replays fixtures into the script. Open it in Chromium with `--allow-file-access-from-files`. For the real fonts, download the two `.woff2` files from `/assets/` on the site into `tools/`. |
| `rdp.py` | Firefox remote-debugging client for Android over USB: `adb forward tcp:6111 localabstract:org.mozilla.firefox/firefox-debugger-socket`, then `python3 -I tools/rdp.py eval '<js>'` (runs in the diary tab) or `addons`. Turn on Firefox → Settings → Remote debugging via USB first. |

**Reading the site's code:** the JS bundles are public, but the server refuses curl's default user agent (502). Use a browser one:
`curl -A 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' https://diary.e-schools.by/` → `/assets/index-*.js` → chunks (`App-*.js` = layout/menu/logo, `DiaryPage-*.js` = diary page).

Headless screenshot at phone size:
```fish
chromium --headless=new --allow-file-access-from-files --window-size=390,2400 \
  --virtual-time-budget=5000 --screenshot=out.png file://$PWD/tools/test-page.html
```

---

## 6. Ideas for later
- Chrome Web Store / Firefox add-on version (one-click install, no copy-paste problems)
- Compare quarters side by side; predicted quarter mark
- Notification / badge when a new mark appears
- Dark theme: check every site page on the real site; fix leftovers (inline styles, SVG fills) with targeted rules in `THEME_CSS`
