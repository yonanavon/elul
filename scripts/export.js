#!/usr/bin/env node
'use strict';

/**
 * ייצוא כל נתוני התלמידים לקובץ JSON אחד – לגיבוי או להעברה בין שרתים.
 * הרצה:  npm run export              (מדפיס למסך)
 *        npm run export -- backup.json
 * בשרת:  railway ssh -- npm run export
 */

const fs = require('fs');
const store = require('../src/store');

const students = store.listStudents();
const payload = {
  exportedAt: new Date().toISOString(),
  source: store.DATA_DIR,
  count: students.length,
  students,
};

const target = process.argv[2];
const json = JSON.stringify(payload, null, 2);

if (target) {
  fs.writeFileSync(target, json, 'utf8');
  console.error(`נשמרו ${students.length} תלמידים אל ${target}`);
} else {
  process.stdout.write(json + '\n');
}
