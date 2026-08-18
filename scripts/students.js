#!/usr/bin/env node
'use strict';

/**
 * כלי למורה: רשימת התלמידים, הקודים שלהם והמשימות הנוכחיות.
 * הרצה:  npm run students
 * חיפוש: npm run students -- יוסי
 */

const { loadAreas } = require('../src/config');
const store = require('../src/store');
const logic = require('../src/logic');

const cfg = loadAreas();
const query = process.argv.slice(2).join(' ').trim();

const students = store.listStudents().filter((s) => {
  if (!query) return true;
  const q = query.toLowerCase();
  return s.code.toLowerCase().includes(q) || (s.name || '').toLowerCase().includes(q);
});

if (!students.length) {
  console.log(query ? `לא נמצאו תלמידים התואמים ל"${query}".` : 'עדיין לא נרשמו תלמידים.');
  process.exit(0);
}

console.log(`\nנמצאו ${students.length} תלמידים:\n`);

students.forEach((s) => {
  const last = logic.lastClosedCycle(s);
  const open = logic.openCycle(s);
  const title = s.name ? `${s.name}` : '(ללא שם)';
  console.log(`  ${s.code}  ${title}`);
  console.log(`    מחזורים שהושלמו: ${s.cycles.filter((c) => c.focus).length}` +
    (open ? '  (מחזור פתוח – טרם נבחרו משימות)' : ''));

  if (last) {
    console.log(`    משימות ${last.label}: ` +
      last.focus.map((id) => (cfg.areaById.get(id) || { title: id }).title).join(' · '));

    if ((last.review || []).length) {
      console.log('    הדיווח שמסר על משימות החודש הקודם: ' + last.review
        .map((r) => `${(cfg.areaById.get(r.areaId) || { title: r.areaId }).title} – ${logic.reviewLabel(cfg, r.score)}`)
        .join(' · '));
    }
  }
  console.log('');
});
