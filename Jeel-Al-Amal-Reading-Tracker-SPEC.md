# Build brief: "Jeel Al-Amal" home-curriculum tracker (Arabic, RTL)

You are building a small production web app end to end: code, backend script, README, and a data template. Read the whole brief first, then build it, then check your work against the acceptance criteria at the end. Ask no questions unless something is truly contradictory; where the brief is silent, choose the simplest option and note it in the README.

## 1. What this is

"Jeel Al-Amal" (جيل الأمل) is a Muslim educational center for boys. Each semester the children get a **home curriculum**: books and video/audio series to finish at home. Today parents report progress through WhatsApp polls, which is impractical. This app replaces that.

- **Parents** open one public link, identify their son once by typing his full name, then record what he has read or watched. Most parents are not tech-savvy, so the parent side must be extremely simple.
- **Supervisors and the head educator** (one shared role, called "supervisor") open an admin page to manage students, semesters, and curriculum items, and to see each student's progress with **dates**, because the goal is to build a **reading habit**, not just to finish books.

Language: **Arabic only, right-to-left**. Under 100 students. Free hosting. Data must stay private.

## 2. Hard constraints

- **Frontend:** static site deployable on **GitHub Pages**. Vanilla HTML/CSS/JS (ES modules are fine). No build step required. No frameworks unless there is a very good reason. No tracking, no analytics, no third-party scripts other than a font.
- **Backend:** **Google Apps Script** web app (`Code.gs`) using a **Google Sheet** as the database. Deployed as "Execute as: me, Who has access: anyone". JSON in and out. Use `Content-Type: text/plain;charset=utf-8` for POSTs to avoid CORS preflight, and `ContentService` JSON output.
- **No user accounts, no emails, no OAuth.** Authentication is described in section 4.
- The public GitHub repo must contain **no student data**. Only the Apps Script URL lives in `config.js`.
- **Mobile first.** Most parents use a phone. Must also look good on desktop.
- Timezone for all dates: a `TimeZone` setting in the Settings sheet, default `Asia/Riyadh`. Dates are stored as `YYYY-MM-DD` plus an ISO timestamp.

## 3. Domain model

**Groups** (fixed list, stored in Settings, editable): `أشبال` (Cubs), `فتيان 1` (Teens 1), `فتيان 2` (Teens 2).

**Semesters** are numbered/named ("الفصل الرابع 1448"). Exactly one is **current**. Past semesters stay readable forever.

**Curriculum items** belong to one semester and one group (an item may target several groups: store a comma-separated list or duplicate rows, your choice, but the admin UI must make this easy). Two item types only:

1. **Book** (`book`): has a title and `total` pages.
2. **Series** (`series`): has a title and `total` episodes. Shown as numbered chips 1..total.

The app shows **items, not weeks.** A child may finish late or read more than required, so we record **how much was done and when**, never "due this week".

**Students** are added by the center. Each has a full name (usually 3 or 4 parts), a family id (siblings share it), an active flag, and a group **per semester** (a student can move from Cubs to Teens between semesters, and the roster changes every semester).

## 4. Authentication (read carefully, this is a deliberate design)

### 4.1 Parent identification: type the full name

1. First visit: a single large text field, label "اكتب اسم ابنك الثلاثي". **The field never shows suggestions, autocomplete, or a list of names.** Disable browser autocomplete (`autocomplete="off"`, `autocorrect="off"`, `spellcheck="false"`).
2. When the parent presses Enter, taps a "تم" button, or the keyboard is dismissed (blur) with a non-empty value, run the match: the field shows a short **"checking" animation** (for example a border sweep or a progress ring inside the field; at least ~600 ms so it feels deliberate).
3. The **name is matched on the server only.** The client sends the typed string; the server returns only the matched student(s). **The full name list must never be sent to any client**, and the API must not allow listing or prefix-searching names.
4. On success show a confirmation screen: "تم التسجيل كولي أمر الطالب {name}" and then continue. For a family with several sons: "تم التسجيل كولي أمر الطالب {A} والطالب {B}". Then enter the app. This happens **once per device**.
5. On failure show a gentle, generic message: "لم نتعرف على هذا الاسم. تأكد من كتابة الاسم الثلاثي كما هو مسجل في المعهد أو تواصل مع المشرف." Never reveal near matches, counts, or which part of the name failed.

### 4.2 Name matching rules (server side)

Normalize **both** the typed name and stored names with the same function before comparing:

- Remove Arabic diacritics (tashkeel) and tatweel.
- Unify alef forms: `أ إ آ ٱ` → `ا`.
- `ى` → `ي`, `ة` → `ه`, `ؤ` → `و`, `ئ` → `ي`.
- Convert Arabic-Indic digits to ASCII; lowercase Latin letters.
- Strip punctuation, collapse all whitespace (including zero-width and non-breaking spaces) to single spaces, trim.
- Optionally treat "عبد ال..." / "عبدال..." the same by comparing with spaces removed as a second pass.

Matching: a student matches when the **first three name parts** of the stored full name equal the typed name (so typing a 3-part name matches a 4-part stored name; typing the full 4-part name also matches). Spaces-removed comparison is allowed as a fallback. If **more than one** student matches the typed name, do not guess: respond "يوجد أكثر من طالب بهذا الاسم، أضف الاسم الرابع أو تواصل مع المشرف" and let the parent retry with a longer name.

Siblings: when one student matches, also return every active student with the same `FamilyId`.

### 4.3 Device persistence

On success the server returns a **signed device token** (HMAC-SHA256 with a secret in Script Properties) that encodes the family id and a `TokenVersion`. The client stores it in `localStorage`. Every later request sends the token; the server verifies the signature and that `TokenVersion` matches the family's current version (the admin can revoke a family's devices by incrementing the version in the Sheet, or revoke everyone by rotating the secret). No token table needed. Provide a small "هذا ليس جهازي / تسجيل الخروج" link in the parent UI that forgets the token.

### 4.4 Abuse protection

- Rate limit failed name attempts per device id (random id the client generates) **and** globally, using `CacheService`: for example 8 failures per device per 15 minutes, 60 failures globally per 15 minutes, then respond "حاول لاحقًا".
- Constant-ish response time and identical messages for "not found" and "ambiguous".
- Validate and length-limit all inputs. Never trust client-provided student ids: always check that the student belongs to the token's family.
- The parent API never returns other families' data, student lists, or admin settings.

### 4.5 Supervisor access

Route `admin.html` (or `#/admin`). One shared supervisor password. Store only a salted SHA-256 (or better, PBKDF2-style iterated HMAC) hash in Settings; the password can be changed from the admin UI. Login returns a signed admin token (expiry 30 days) kept in `localStorage`. Rate limit login attempts. All admin endpoints verify the admin token.

## 5. Parent experience (keep it tiny)

Only two screens after registration. **Big touch targets (≥ 56 px), large text (≥ 18 px), one primary action per screen, no menus.**

**A. Children list** (only if the family has more than one active son; with exactly one son skip straight to B): one large card per son (name, group badge). Tap a card to open B. B has a back button to return here.

**B. Child page.** Header: son's first name + group badge + current semester name. Then the list of the current semester's items for his group:

- **Book card:** title, progress bar "٣٠ من ٢٤٠ صفحة", the date of the last update, a big **"+" stepper** or numeric input "وصل إلى صفحة …" with a **"حفظ"** button, and a **"أنهاه ✓"** button. Each save is stored as a new log entry (page reached + today's date). A collapsed "السجل" shows the log (date, page). Allow correcting to a lower page (adds a log entry; history is never rewritten). Cap at `total`. Reaching `total` or pressing "أنهاه" marks it finished with a celebration state.
- **Series card:** title and a wrapping grid of numbered chips `1 … total`. Tap a chip to mark that episode done (it fills with color and a check; the date today is recorded). Tapping a done chip asks "إلغاء تسجيل الحلقة ٥؟" and, if confirmed, records an undo event. Chips also show a tiny date on long-press/tap-and-hold or in the card's "السجل".
- The **recording date is always today** (server time in the configured timezone). Do **not** build date editing for parents now.
- Optimistic UI with a small "جارٍ الحفظ…/تم" indicator; if the network fails, queue the action locally and retry, and show a clear message. Never lose a tap silently.

**C. Previous semesters** (a section/link at the bottom of B): read-only, encouraging summary per past semester for that child: items finished, pages/episodes completed with the dates. Warm wording ("ما شاء الله، أنجز ٥ مقررات"). **No ranking, no comparison with other children, no "behind schedule" language, no streak-shaming.**

Items of the current semester can be edited by parents; past semesters are read-only for parents.

## 6. Supervisor experience

Desktop-friendly but works on phones. After login, a top app bar with: **Overview · Students · Curriculum · Semesters · Settings**, and a semester selector (defaults to current).

1. **Overview:** group tabs (all/أشبال/فتيان 1/فتيان 2). A table of students: name, number of items finished / total for the semester, **date of last activity**, and a colored dot: green = activity within 14 days, yellow = 15 to 30 days, red = more than 30 days or never. Default sort: alphabetical (offer a sort by "last activity, oldest first" to find who needs attention). **No leaderboard.** Click a row to open the student page.
2. **Student page:** name, group per semester, family. A semester switcher. For each item: a **timeline of dates**: for books the log of (date, page reached) with a small sparkline or step list, plus first and last date and days between; for series the episodes with the date each was marked, plus a compact calendar-style or list view. A summary line: "آخر نشاط قبل ١٢ يومًا". Supervisors can **add, edit, or delete a progress entry** (with a date picker) and every such change is audited (source = admin).
3. **Students:** CRUD with search; fields: full name, family id (with a helper that suggests existing family ids and a "group as siblings" action), active, notes. Bulk add by pasting rows (one name per line, optional group and family id columns), and CSV export.
4. **Curriculum:** per semester, add/edit/reorder/archive items (type, title, total, target groups). **"Copy items from another semester"** action. Archiving hides an item but keeps its history.
5. **Semesters:** create a new semester with a wizard: name, start and end dates, **copy student roster from the previous semester** with a screen to adjust each student's group (and to drop graduates), optionally **copy curriculum items**, then "make this the current semester". Closing a semester never deletes anything.
6. **Settings:** groups list, timezone, change supervisor password, "revoke all parent devices" (rotate secret), a row to revoke one family.

Everything editable in the admin UI must also be editable directly in the Google Sheet. Keep the sheet schema stable, documented, human-readable (header row, no merged cells), and robust to stray whitespace.

## 7. Data model (Google Sheet tabs)

All ids are short random strings (e.g. 8 chars) unless noted. Header row in row 1. Never store computed state that can be derived.

- **Settings:** `Key | Value` rows: `GroupList` (JSON or comma list), `TimeZone`, `AdminHash`, `AdminSalt`, `CurrentSemesterId`. (The token secret lives in Script Properties, not in the Sheet.)
- **Students:** `StudentId | FullName | FamilyId | TokenVersion | Active | Notes`
- **Semesters:** `SemesterId | Name | StartDate | EndDate | IsCurrent`
- **StudentSemesters:** `StudentId | SemesterId | Group`
- **Items:** `ItemId | SemesterId | Groups | Type(book/series) | Title | Total | Order | Archived`
- **Progress (append-only event log):** `Timestamp | Date | StudentId | SemesterId | ItemId | Kind(page/episode/finish) | Value | Action(add/remove) | Source(parent/admin)`
  - Book state = the latest `page` value by timestamp; finished if a `finish` event exists or value = total.
  - Series state = for each episode number, the latest add/remove event decides.
- **Audit (optional):** admin changes (who = "supervisor", what, when).

Use `LockService` around writes. Keep reads efficient (read ranges once per request; fine for under 100 students and a few thousand events).

## 8. API (Apps Script)

Single `doPost(e)` with a JSON body `{action, ...}` and a `doGet` health check. Return `{ok:true, data}` or `{ok:false, error:"code"}`. Suggested actions:

- Parent: `register {name, deviceId}`, `home {token}` (children + current semester + items + that family's progress), `logProgress {token, studentId, itemId, kind, value, action}`, `history {token, studentId, semesterId}`, `logout`.
- Admin: `adminLogin {password}`, `adminOverview {adminToken, semesterId}`, `adminStudent {adminToken, studentId, semesterId}`, CRUD for students, items, semesters, roster, progress entries, `copyItems`, `startSemester`, `changePassword`, `revokeFamily`, `revokeAll`, `exportCsv`.

Include a `setup()` function that creates all tabs with headers, generates the secret, and sets an initial admin password supplied in the function body (the README tells the owner to change it right away). Write clear comments and a short security note.

## 9. Visual design: Material meets Brutalism

Blend **Google Material 3 structure** (top app bar, cards, tonal buttons, chips, state layers, clear elevation logic, accessible focus states, familiar patterns) with **neo-brutalist styling** (thick 2 to 3 px near-black outlines, **hard offset shadows with no blur**, for example `4px 4px 0 #1b1b1b`, flat saturated color blocks, big bold type, slightly rounded corners 10 to 14 px, press effect that moves the shadow). Keep it **playful but calm and readable**: lots of whitespace, never chaotic, never harsh. Colors must feel comfortable, not neon.

**Brand and palette** (taken from the Jeel Al-Amal logo and its artwork; use what you need, not everything):

- Primary teal `#47B9C2`, deep teal `#0C909A` (headers, primary actions, text on light surfaces must use a dark enough shade, verify contrast).
- Gold `#E0B432`, dark gold `#BA8C05`, light gold `#F0CE6A` (highlights, finished states, badges).
- Soft tints: `#84E2E9`, `#A5CFCB`, `#BDDCD9` (backgrounds, progress tracks).
- Accents: purple `#7A608C`/`#927F9F`/`#AE9DBA`, pink `#E06986`/`#E29FAF`/`#ECC0CA`, orange `#EF9971`, peach `#F0BBA2`/`#F5D3C3` (use sparingly, for example group badges).
- Neutrals: ink `#1B1B1B`, warm off-white background around `#FBF7EA` or `#F6F6F6`, grey `#6C6C6C`.
- Suggested group badge colors: Cubs = gold, Teens 1 = teal, Teens 2 = purple.
- Add a dark theme via `prefers-color-scheme` only if it costs little; otherwise ship light only.

**Logo:** use the provided `logo.svg` (Arabic calligraphy "جيل الأمل", two colors: teal and gold, `viewBox` already tight). Show it large on the registration screen and as a small mark in the app bar. Do not distort or recolor it. If you want decoration, you may reuse simple shapes (circles, a star outline) in the same palette, sparingly.

**Typography:** a clear Arabic UI font via Google Fonts (e.g. Cairo, Tajawal, IBM Plex Sans Arabic, or Readex Pro). Bold weights for headings. Minimum 16 px body, 18 px on the parent side.

**Motion:** the name-check animation, a small pop on a chip when tapped, a progress bar fill, a gentle celebration when a book is finished (no confetti storms). Respect `prefers-reduced-motion`.

**Accessibility:** WCAG AA contrast, visible focus rings, ARIA labels in Arabic, touch targets ≥ 48 px (≥ 56 px for primary parent actions), `lang="ar" dir="rtl"`, correct number formatting (Arabic-Indic or Latin digits: keep Latin digits for data and make the choice consistent).

## 10. Copy (Arabic, warm and short)

Use gentle Islamic-friendly wording (بارك الله فيكم, ما شاء الله). Keep all strings in one `strings.js` so they are easy to edit. Examples: "اكتب اسم ابنك الثلاثي" · "تم التسجيل كولي أمر الطالب …" · "وصل إلى صفحة" · "حفظ" · "أنهاه" · "تم الحفظ" · "جارٍ الحفظ…" · "لا يوجد مقررات لهذا الفصل بعد" · "ما شاء الله، أنجز …".

## 11. Edge cases to handle

- Two students with the same normalized 3-part name (ambiguous flow, section 4.2).
- Inactive student or family with no active students: show the generic failure.
- A semester with no items, a student with no group in the current semester (show a friendly "لم يُسجَّل في هذا الفصل بعد، تواصل مع المشرف").
- The current semester changes while a parent's device is open: refresh state, keep the same token.
- An item archived after progress exists: history stays visible to supervisors; parents no longer see it.
- A book total changed after progress was logged: clamp displayed progress to the new total.
- Offline taps, duplicate taps, slow Apps Script cold starts (show a skeleton loader; cold starts can take seconds).
- Very long names, RTL/LTR mixing, Arabic and Latin digits in the input.

## 12. Deliverables

1. Repository layout, for example:
   - `index.html` (parent app), `admin.html` (supervisor app), `css/`, `js/`, `config.js` (only `API_URL`), `assets/logo.svg`, `strings.js`, `manifest.webmanifest` + icons (installable PWA, optional but welcome).
   - `apps-script/Code.gs` (and `appsscript.json`).
   - `template/` with **empty** CSV files (headers only) for every tab, plus an `examples/` folder with a small **sample dataset in separate CSVs that is never loaded by default** (so the owner can download and look at the format, then delete it). The deployed app must start with **no sample data**.
2. `README.md` in Arabic and English: create the Sheet, paste the script, run `setup()`, deploy as a web app, put the URL in `config.js`, publish on GitHub Pages, first login, adding students, creating a semester, revoking devices, backups (suggest a weekly copy of the Sheet), and a short privacy note for the owner.
3. A manual **test checklist** and, where feasible, small unit tests for the Arabic name normalization and matching function (include tricky cases: `أحمد/احمد`, `عبدالله/عبد الله`, `هبة/هبه`, `يحيى/يحيي`, double spaces, tatweel, diacritics, Arabic-Indic digits).

## 13. Acceptance criteria

- A parent with one son: opens the link, types the three-part name with typos in alef/ta marbuta/spaces, sees the checking animation, sees "تم التسجيل كولي أمر الطالب …", lands on the child page, logs pages for a book and taps episode chips for a series, and the same device never asks again.
- A parent with two sons: typing either name registers the family and shows both names, a children list, and per-child pages with a back button.
- No endpoint ever returns the full list of students to a parent device; name attempts are rate limited.
- A supervisor logs in, sees all groups, opens a student page, and sees **dated** history for each book and series.
- A supervisor can create a new semester, copy and adjust the roster and curriculum, make it current, and the previous semester remains visible (read-only) to parents and fully visible to supervisors.
- All data can also be edited directly in the Google Sheet without breaking the app.
- The UI is Arabic RTL, mobile first, matches the Material-meets-brutalist direction with the Jeel Al-Amal palette and logo, and passes contrast checks.
- The repository contains no real or default sample data, no secrets, and the README lets a non-developer deploy it.

## 14. Things not to build

Accounts, emails, push notifications, rankings or leaderboards, comparisons between children, "late/overdue" indicators, parent-editable dates, a name autocomplete of any kind, payment, chat, or any analytics.
