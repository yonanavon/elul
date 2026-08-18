'use strict';

const fs = require('fs');
const path = require('path');
const { generateCode } = require('./code');

/**
 * מיקום קבצי התלמידים.
 * בפריסה בענן (למשל Railway) מערכת הקבצים של המכולה נמחקת בכל דיפלוי,
 * ולכן יש להצביע כאן על נתיב של דיסק קבוע (Volume) דרך משתנה הסביבה DATA_DIR.
 * בפיתוח מקומי ברירת המחדל היא data/students בתוך הפרויקט.
 */
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data', 'students');

function ensureDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

/** האם הנתונים נשמרים בנתיב קבוע שהוגדר במפורש (ולא בברירת המחדל המקומית). */
function isExplicitDataDir() {
  return Boolean(process.env.DATA_DIR);
}

function fileFor(code) {
  // הקוד מנורמל מראש (אותיות גדולות + מקף), ולכן בטוח לשימוש כשם קובץ.
  if (!/^[A-Z0-9]+-[A-Z0-9]+$/.test(code)) throw new Error(`קוד לא תקין: ${code}`);
  return path.join(DATA_DIR, `${code}.json`);
}

function exists(code) {
  try {
    return fs.existsSync(fileFor(code));
  } catch {
    return false;
  }
}

function read(code) {
  try {
    const raw = fs.readFileSync(fileFor(code), 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

/** כתיבה אטומית: כותבים לקובץ זמני ומחליפים, כדי שלא יישאר קובץ חצי-כתוב. */
function write(student) {
  ensureDir();
  const target = fileFor(student.code);
  const tmp = `${target}.${process.pid}.tmp`;
  student.updatedAt = new Date().toISOString();
  fs.writeFileSync(tmp, JSON.stringify(student, null, 2), 'utf8');
  fs.renameSync(tmp, target);
  return student;
}

function createStudent({ name = '' } = {}, codeOptions = {}) {
  ensureDir();
  let code;
  let attempts = 0;
  do {
    code = generateCode(codeOptions);
    attempts++;
    if (attempts > 200) throw new Error('לא הצלחנו לייצר קוד פנוי – כדאי להאריך את הקוד בהגדרות.');
  } while (exists(code));

  const student = {
    code,
    name: String(name || '').trim().slice(0, 60),
    createdAt: new Date().toISOString(),
    cycles: [],
  };
  return write(student);
}

function listStudents() {
  ensureDir();
  return fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => read(path.basename(f, '.json')))
    .filter(Boolean)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

module.exports = { read, write, exists, createStudent, listStudents, DATA_DIR, isExplicitDataDir };
