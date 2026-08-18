'use strict';

const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', 'config', 'areas.json');

/**
 * שגיאת תצורה – מוצגת למורה בעברית ברורה כדי שיוכל לתקן את areas.json בעצמו.
 */
class ConfigError extends Error {}

function fail(msg) {
  throw new ConfigError(msg);
}

function validate(cfg) {
  if (!cfg || typeof cfg !== 'object') fail('קובץ התחומים ריק או אינו אובייקט JSON תקין.');

  for (const key of ['scale', 'improvementScale', 'categories']) {
    if (!cfg[key]) fail(`חסר השדה "${key}" בקובץ config/areas.json`);
  }

  for (const [key, scale] of [['scale', cfg.scale], ['improvementScale', cfg.improvementScale]]) {
    if (!Array.isArray(scale.levels) || scale.levels.length < 2) {
      fail(`ב-"${key}" חייבים להיות לפחות שני ערכים ברשימת "levels".`);
    }
    scale.levels.forEach((lvl, i) => {
      if (typeof lvl.value !== 'number') fail(`ב-"${key}", לרמה מספר ${i + 1} חסר שדה "value" מספרי.`);
      if (!lvl.label) fail(`ב-"${key}", לרמה מספר ${i + 1} חסר שדה "label".`);
    });
  }

  if (!Array.isArray(cfg.categories) || cfg.categories.length === 0) {
    fail('רשימת "categories" ריקה – יש להגדיר לפחות קטגוריה אחת עם תחומים.');
  }

  const seen = new Map();
  let areaCount = 0;

  cfg.categories.forEach((cat, ci) => {
    if (!cat.id) fail(`לקטגוריה מספר ${ci + 1} חסר שדה "id".`);
    if (!cat.title) fail(`לקטגוריה "${cat.id}" חסר שדה "title".`);
    if (!Array.isArray(cat.areas) || cat.areas.length === 0) {
      fail(`לקטגוריה "${cat.title}" אין תחומים ברשימת "areas".`);
    }
    cat.areas.forEach((area, ai) => {
      if (!area.id) fail(`בקטגוריה "${cat.title}", לתחום מספר ${ai + 1} חסר שדה "id".`);
      if (!area.title) fail(`בקטגוריה "${cat.title}", לתחום "${area.id}" חסר שדה "title".`);
      if (seen.has(area.id)) {
        fail(`המזהה "${area.id}" מופיע פעמיים (בקטגוריות "${seen.get(area.id)}" ו-"${cat.title}"). כל תחום חייב מזהה ייחודי.`);
      }
      seen.set(area.id, cat.title);
      areaCount++;
    });
  });

  const focusCount = cfg.settings?.focusCount ?? 3;
  if (areaCount < focusCount) {
    fail(`יש רק ${areaCount} תחומים, אך המערכת מבקשת לבחור ${focusCount}. הוסיפו תחומים או שנו את "settings.focusCount".`);
  }
}

/**
 * בונה מפתחות עזר: חיפוש תחום לפי מזהה, וסדר הופעה קבוע.
 */
function decorate(cfg) {
  const byId = new Map();
  const order = [];

  cfg.categories.forEach((cat) => {
    cat.areas.forEach((area) => {
      const entry = {
        ...area,
        statement: area.statement || area.title,
        categoryId: cat.id,
        categoryTitle: cat.title,
        categoryIcon: cat.icon || '',
      };
      byId.set(area.id, entry);
      order.push(area.id);
    });
  });

  const settings = {
    focusCount: 3,
    codePrefixLength: 3,
    codeSuffixLength: 3,
    ...(cfg.settings || {}),
  };

  return {
    ...cfg,
    meta: cfg.meta || {},
    settings,
    cycleLabels: Array.isArray(cfg.cycleLabels) ? cfg.cycleLabels : [],
    areaById: byId,
    areaOrder: order,
    areaCount: order.length,
    improveThreshold: cfg.scale.improveThreshold ?? 3,
    keepThreshold: cfg.improvementScale.keepThreshold ?? 4,
  };
}

let cached = null;
let cachedMtime = 0;

/**
 * טוען את קובץ התחומים. בסביבת פיתוח הקובץ נטען מחדש אוטומטית לאחר עריכה,
 * כדי שהמורה יראה את השינויים מיד ברענון הדף.
 */
function loadAreas({ force = false } = {}) {
  let mtime = 0;
  try {
    mtime = fs.statSync(CONFIG_PATH).mtimeMs;
  } catch (err) {
    throw new ConfigError(`לא נמצא הקובץ config/areas.json (${CONFIG_PATH}).`);
  }

  if (!force && cached && mtime === cachedMtime) return cached;

  let raw;
  try {
    raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  } catch (err) {
    throw new ConfigError(`לא ניתן לקרוא את config/areas.json: ${err.message}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new ConfigError(
      `שגיאת תחביר ב-config/areas.json: ${err.message}\n` +
        'בדקו פסיקים מיותרים/חסרים ומרכאות לא סגורות. אפשר לבדוק את הקובץ בפקודה: npm run check-areas'
    );
  }

  validate(parsed);
  cached = decorate(parsed);
  cachedMtime = mtime;
  return cached;
}

module.exports = { loadAreas, ConfigError, CONFIG_PATH };
