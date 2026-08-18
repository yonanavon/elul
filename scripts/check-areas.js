#!/usr/bin/env node
'use strict';

/** בדיקת תקינות לקובץ config/areas.json – להרצה: npm run check-areas */

const { loadAreas, CONFIG_PATH } = require('../src/config');

try {
  const cfg = loadAreas({ force: true });
  console.log(`✔ הקובץ תקין: ${CONFIG_PATH}`);
  console.log(`  קטגוריות: ${cfg.categories.length}`);
  console.log(`  תחומים:   ${cfg.areaCount}`);
  console.log(`  סף לחיזוק: ${cfg.improveThreshold} ומטה מתוך ${Math.max(...cfg.scale.levels.map((l) => l.value))}`);
  console.log(`  משימות לבחירה בכל חודש: ${cfg.settings.focusCount}`);
  cfg.categories.forEach((cat) => {
    console.log(`  · ${cat.title} (${cat.areas.length})`);
  });
  process.exit(0);
} catch (err) {
  console.error('✖ נמצאה בעיה בקובץ התחומים:\n');
  console.error('  ' + err.message.split('\n').join('\n  '));
  process.exit(1);
}
