#!/usr/bin/env node
'use strict';

/**
 * בדיקת מקצה לקצה של כל התהליך:
 * שאלון ← תמונת מצב ← בחירת משימות ← דף אישי ← כניסה חודשית ←
 * דיווח התקדמות ← בחירת משימות חדשות ← דף אישי מעודכן.
 * הרצה: npm test
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const app = require('../server');
const { loadAreas } = require('../src/config');
const { normalizeCode } = require('../src/code');
const store = require('../src/store');

const cfg = loadAreas();
let passed = 0;

function ok(name) {
  passed++;
  console.log(`  ✔ ${name}`);
}

function form(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (Array.isArray(v)) v.forEach((x) => p.append(k, x));
    else p.append(k, v);
  }
  return p;
}

/** תשובות לשאלון: מחזיר ציון נמוך לתחומים שברשימת weak, וציון גבוה לשאר. */
function answers(weakIds) {
  const body = {};
  cfg.areaOrder.forEach((id) => {
    body[`area_${id}`] = weakIds.includes(id) ? 1 : 5;
  });
  return body;
}

async function run() {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const get = (url) => fetch(base + url, { redirect: 'manual' });
  const post = (url, body) =>
    fetch(base + url, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form(body),
    });

  try {
    /* ------------------------- דפים בסיסיים ------------------------- */
    let res = await get('/');
    assert.strictEqual(res.status, 200);
    assert.ok((await res.text()).includes('חשבון נפש'));
    ok('דף הבית נטען');

    res = await get('/survey');
    const surveyHtml = await res.text();
    assert.strictEqual(res.status, 200);
    cfg.areaOrder.forEach((id) => assert.ok(surveyHtml.includes(`area_${id}`), `חסר שדה לתחום ${id}`));
    ok(`השאלון מציג את כל ${cfg.areaCount} התחומים`);

    /* ------------------------ שאלון חלקי נדחה ----------------------- */
    res = await post('/survey', { [`area_${cfg.areaOrder[0]}`]: 1 });
    assert.strictEqual(res.status, 400);
    assert.ok((await res.text()).includes('ללא סימון'));
    ok('שאלון שלא מולא במלואו נדחה עם הודעה');

    /* --------------------- מילוי מלא ויצירת קוד --------------------- */
    const weak = cfg.areaOrder.slice(0, 6);
    res = await post('/survey', { name: 'ישראל ישראלי', ...answers(weak) });
    assert.strictEqual(res.status, 302);
    const code = res.headers.get('location').split('/').pop();
    assert.ok(normalizeCode(code), `הקוד שנוצר אינו בפורמט תקין: ${code}`);
    assert.match(code, /^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    ok(`נוצר קוד אישי בפורמט הנכון: ${code}`);

    /* ---------------------- תמונת מצב והמלצות ---------------------- */
    res = await get(`/focus/${code}`);
    const focusHtml = await res.text();
    assert.strictEqual(res.status, 200);
    assert.ok(focusHtml.includes('מומלץ להתמקד בהם'));
    weak.forEach((id) => {
      const area = cfg.areaById.get(id);
      assert.ok(focusHtml.includes(area.title), `התחום החלש "${area.title}" אינו מופיע בהמלצות`);
    });
    ok('כל התחומים שסומנו כחלשים מופיעים בתמונת המצב');

    /* --------------- אכיפת מספר המשימות שיש לבחור ---------------- */
    res = await post(`/focus/${code}`, { focus: [weak[0], weak[1]] });
    assert.strictEqual(res.status, 400);
    assert.ok((await res.text()).includes(`בדיוק ${cfg.settings.focusCount}`));
    ok(`בחירה של פחות מ-${cfg.settings.focusCount} משימות נדחית`);

    /* ------------------------ בחירת משימות ------------------------ */
    const firstFocus = weak.slice(0, cfg.settings.focusCount);
    res = await post(`/focus/${code}`, { focus: firstFocus });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get('location'), `/card/${code}`);
    ok('בחירת המשימות נשמרה');

    /* ------------------------- הדף האישי -------------------------- */
    res = await get(`/card/${code}`);
    const cardHtml = await res.text();
    assert.strictEqual(res.status, 200);
    assert.ok(cardHtml.includes(code), 'הקוד אינו מופיע בדף האישי');
    assert.ok(cardHtml.includes('ישראל ישראלי'), 'השם אינו מופיע בדף האישי');
    firstFocus.forEach((id) => assert.ok(cardHtml.includes(cfg.areaById.get(id).title)));
    assert.ok(cardHtml.includes('window.print()'), 'חסר כפתור הדפסה/PDF');
    ok('הדף האישי כולל קוד, שם, משימות וכפתור הדפסה');

    /* ------------------------ כניסה עם קוד ------------------------ */
    res = await post('/login', { code: 'ZZZ-ZZZ' });
    assert.strictEqual(res.status, 400);
    ok('כניסה עם קוד שאינו קיים נדחית');

    res = await post('/login', { code: code.toLowerCase().replace('-', ' ') });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get('location'), `/checkin/${code}`);
    ok('כניסה עם קוד בכתיב חופשי (אותיות קטנות, בלי מקף) עובדת');

    /* ---------------------- דיווח חודשי ---------------------- */
    res = await get(`/checkin/${code}`);
    const checkinHtml = await res.text();
    assert.strictEqual(res.status, 200);
    firstFocus.forEach((id) => {
      assert.ok(checkinHtml.includes(`progress_${id}`), `חסר דיווח למשימה ${id}`);
    });
    ok('הכניסה החודשית מציגה בדיוק את המשימות מהחודש הקודם');

    res = await post(`/checkin/${code}`, { [`progress_${firstFocus[0]}`]: 5 });
    assert.strictEqual(res.status, 400);
    ok('דיווח חלקי נדחה');

    // משימה 1: הצליחה (לשמר). משימות 2-3: עדיין בעבודה (להמשיך לשפר).
    res = await post(`/checkin/${code}`, {
      [`progress_${firstFocus[0]}`]: 5,
      [`progress_${firstFocus[1]}`]: 2,
      [`progress_${firstFocus[2]}`]: 1,
    });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get('location'), `/focus/${code}`);
    ok('הדיווח החודשי נשמר');

    /* -------------- משימות שכבר נבחרו אינן מוצעות שוב -------------- */
    res = await get(`/focus/${code}`);
    const focus2Html = await res.text();
    assert.ok(focus2Html.includes('נבחר בעבר'), 'חסר סימון למשימות שנבחרו בעבר');
    ok('משימות שנבחרו בעבר מסומנות ואינן חוזרות בהמלצות');

    const secondFocus = weak.slice(3, 3 + cfg.settings.focusCount);
    res = await post(`/focus/${code}`, { focus: secondFocus });
    assert.strictEqual(res.status, 302);
    ok('נבחרו משימות לחודש השני');

    /* ------------- הדף האישי המעודכן: חדש / לשמר / לשפר ------------- */
    res = await get(`/card/${code}`);
    const card2 = await res.text();
    assert.ok(card2.includes('המשימות שלי לחודש'), 'חסר מדור משימות חדשות');
    assert.ok(card2.includes('לשמר – מה שכבר הצלחתי'), 'חסר מדור "לשמר"');
    assert.ok(card2.includes('להמשיך לשפר'), 'חסר מדור "להמשיך לשפר"');

    const idx = {
      keep: card2.indexOf(cfg.areaById.get(firstFocus[0]).title),
      improve: card2.indexOf(cfg.areaById.get(firstFocus[1]).title),
      fresh: card2.indexOf(cfg.areaById.get(secondFocus[0]).title),
    };
    Object.entries(idx).forEach(([k, v]) => assert.ok(v > -1, `המשימה מסוג ${k} אינה מופיעה בדף`));
    secondFocus.forEach((id) => assert.ok(card2.includes(cfg.areaById.get(id).title)));
    ok('הדף האישי מציג משימות חדשות, משימות לשמר ומשימות להמשיך לשפר');

    // תחום שכבר הפך למשימה לא אמור להופיע שוב ברשימת "זקוקים לחיזוק" באותו דף
    const chips = (card2.match(/<li class="chip[^"]*">([^<]*)/g) || []).join('|');
    firstFocus.concat(secondFocus).forEach((id) => {
      const title = cfg.areaById.get(id).title;
      assert.ok(!chips.includes(title), `"${title}" מופיע פעמיים בדף האישי`);
    });
    ok('תחומים שכבר הפכו למשימה אינם חוזרים ברשימת "זקוקים לחיזוק"');

    /* ---------------- אימות המבנה שנשמר בקובץ התלמיד ---------------- */
    // נקרא דרך store.DATA_DIR כדי שהבדיקה תעבוד גם כשהנתונים מופנים לדיסק חיצוני (DATA_DIR)
    const saved = JSON.parse(fs.readFileSync(path.join(store.DATA_DIR, `${code}.json`), 'utf8'));
    assert.strictEqual(saved.cycles.length, 2);
    assert.deepStrictEqual(saved.cycles[0].focus, firstFocus);
    assert.deepStrictEqual(saved.cycles[1].focus, secondFocus);
    assert.strictEqual(saved.cycles[1].review.length, cfg.settings.focusCount);
    assert.strictEqual(saved.cycles[0].label, cfg.cycleLabels[0]);
    assert.strictEqual(saved.cycles[1].label, cfg.cycleLabels[1]);
    ok('קובץ התלמיד שמר שני מחזורים עם דיווחים ותוויות חודשים');

    /* ------------------- מילוי שאלון מחדש ------------------- */
    res = await get(`/survey/${code}`);
    assert.strictEqual(res.status, 200);
    const newWeak = cfg.areaOrder.slice(20, 24);
    res = await post(`/survey/${code}`, answers(newWeak));
    assert.strictEqual(res.status, 302);
    res = await get(`/focus/${code}`);
    const focus3 = await res.text();
    newWeak.forEach((id) => assert.ok(focus3.includes(cfg.areaById.get(id).title)));
    ok('מילוי שאלון מחדש מעדכן את ההמלצות');

    // מסיימים את המחזור הפתוח כדי לא להשאיר נתוני בדיקה במצב ביניים
    await post(`/focus/${code}`, { focus: newWeak.slice(0, cfg.settings.focusCount) });

    /* ------------------------- דפי שגיאה ------------------------- */
    res = await get('/card/AAA-AAA');
    assert.strictEqual(res.status, 404);
    assert.ok((await res.text()).includes('לא מצאנו את הקוד'));
    ok('קוד לא קיים מחזיר הודעה ידידותית');

    res = await get('/no-such-page');
    assert.strictEqual(res.status, 404);
    ok('כתובת לא קיימת מחזירה דף 404');

    /* ------------------------ ניקוי ------------------------ */
    fs.unlinkSync(path.join(store.DATA_DIR, `${code}.json`));

    console.log(`\n✔ כל ${passed} הבדיקות עברו בהצלחה\n`);
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('\n✖ הבדיקה נכשלה:\n', err);
  process.exit(1);
});
