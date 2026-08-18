'use strict';

const path = require('path');
const express = require('express');

const { loadAreas, ConfigError } = require('./src/config');
const store = require('./src/store');
const logic = require('./src/logic');
const { normalizeCode } = require('./src/code');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: false, limit: '256kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

/** טוען את קובץ התחומים לכל בקשה (כך שעריכה של המורה נכנסת לתוקף מיד). */
app.use((req, res, next) => {
  try {
    res.locals.cfg = loadAreas();
    res.locals.meta = res.locals.cfg.meta;
    res.locals.path = req.path;
    next();
  } catch (err) {
    next(err);
  }
});

/* ---------------------------------- עזרים --------------------------------- */

function codeOptions(cfg) {
  return { prefixLength: cfg.settings.codePrefixLength, suffixLength: cfg.settings.codeSuffixLength };
}

/** מאתר תלמיד לפי קוד מהכתובת, או מציג שגיאה ידידותית. */
function withStudent(req, res) {
  const cfg = res.locals.cfg;
  const code = normalizeCode(req.params.code, codeOptions(cfg));
  const student = code ? store.read(code) : null;
  if (!student) {
    res.status(404).render('message', {
      title: 'לא מצאנו את הקוד',
      body: 'הקוד שהוזן אינו קיים במערכת. בדקו שוב את הדף המודפס, או התחילו חשבון נפש חדש.',
      links: [
        { href: '/login', text: 'לניסיון נוסף' },
        { href: '/', text: 'לדף הבית' },
      ],
    });
    return null;
  }
  return student;
}

/** קורא את תשובות השאלון מתוך גוף הבקשה ומחזיר { ratings, missing }. */
function parseRatings(body, cfg) {
  const ratings = {};
  const missing = [];
  const allowed = new Set(cfg.scale.levels.map((l) => l.value));

  for (const areaId of cfg.areaOrder) {
    const raw = body[`area_${areaId}`];
    const value = Number(raw);
    if (!Number.isFinite(value) || !allowed.has(value)) {
      missing.push(areaId);
    } else {
      ratings[areaId] = value;
    }
  }
  return { ratings, missing };
}

/** קורא את בחירת המשימות ומוודא שנבחר המספר הנדרש ושכל המזהים קיימים. */
function parseFocus(body, cfg) {
  const raw = body.focus;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const unique = [...new Set(list)].filter((id) => cfg.areaById.has(id));
  return unique;
}

/* --------------------------------- מסלולים -------------------------------- */

app.get('/', (req, res) => {
  res.render('home');
});

/** בדיקת בריאות עבור סביבת הפריסה (Railway healthcheck). */
app.get('/healthz', (req, res) => {
  res.type('text/plain').send('ok');
});

app.get('/login', (req, res) => {
  res.render('login', { error: null, value: '' });
});

app.post('/login', (req, res) => {
  const cfg = res.locals.cfg;
  const code = normalizeCode(req.body.code || '', codeOptions(cfg));
  if (!code || !store.exists(code)) {
    return res.status(400).render('login', {
      error: 'הקוד לא נמצא. בדקו את הדף המודפס – הקוד בנוי משתי קבוצות של שלושה תווים, למשל FR5-D4G.',
      value: String(req.body.code || '').slice(0, 20),
    });
  }
  res.redirect(`/checkin/${code}`);
});

/* --- שאלון ראשון: יצירת תלמיד חדש --- */

app.get('/survey', (req, res) => {
  res.render('survey', { student: null, existing: {}, error: null, missing: [] });
});

app.post('/survey', (req, res) => {
  const cfg = res.locals.cfg;
  const { ratings, missing } = parseRatings(req.body, cfg);

  if (missing.length) {
    return res.status(400).render('survey', {
      student: null,
      existing: ratings,
      missing,
      error: `נשארו ${missing.length} משפטים ללא סימון. סמנו את כולם כדי לקבל תמונה מדויקת.`,
    });
  }

  const student = store.createStudent({ name: req.body.name }, codeOptions(cfg));
  student.cycles.push(logic.newCycle(student, cfg, { ratings }));
  store.write(student);

  res.redirect(`/focus/${student.code}`);
});

/* --- מילוי שאלון מחדש עבור תלמיד קיים --- */

app.get('/survey/:code', (req, res) => {
  const student = withStudent(req, res);
  if (!student) return;
  const cfg = res.locals.cfg;

  if (!logic.openCycle(student)) {
    student.cycles.push(logic.newCycle(student, cfg));
    store.write(student);
  }

  res.render('survey', {
    student,
    existing: logic.latestRatings(student) || {},
    error: null,
    missing: [],
  });
});

app.post('/survey/:code', (req, res) => {
  const student = withStudent(req, res);
  if (!student) return;
  const cfg = res.locals.cfg;
  const { ratings, missing } = parseRatings(req.body, cfg);

  if (missing.length) {
    return res.status(400).render('survey', {
      student,
      existing: ratings,
      missing,
      error: `נשארו ${missing.length} משפטים ללא סימון. סמנו את כולם כדי לקבל תמונה מדויקת.`,
    });
  }

  const cycle = logic.openCycle(student) || logic.newCycle(student, cfg);
  if (!student.cycles.includes(cycle)) student.cycles.push(cycle);
  cycle.ratings = ratings;
  store.write(student);

  res.redirect(`/focus/${student.code}`);
});

/* --- התמונה שלי + בחירת משימות --- */

app.get('/focus/:code', (req, res) => {
  const student = withStudent(req, res);
  if (!student) return;
  const cfg = res.locals.cfg;

  const cycle = logic.openCycle(student);
  if (!cycle) {
    return res.redirect(`/card/${student.code}`);
  }

  renderFocus(res, student, cfg, { selected: [], error: null });
});

app.post('/focus/:code', (req, res) => {
  const student = withStudent(req, res);
  if (!student) return;
  const cfg = res.locals.cfg;

  const cycle = logic.openCycle(student);
  if (!cycle) return res.redirect(`/card/${student.code}`);

  const selected = parseFocus(req.body, cfg);
  const needed = cfg.settings.focusCount;

  if (selected.length !== needed) {
    return res.status(400).render(
      'focus',
      focusViewModel(student, cfg, {
        selected,
        error: `יש לבחור בדיוק ${needed} משימות – כרגע נבחרו ${selected.length}.`,
      })
    );
  }

  cycle.focus = selected;
  cycle.closedAt = new Date().toISOString();
  store.write(student);

  res.redirect(`/card/${student.code}`);
});

function focusViewModel(student, cfg, { selected, error }) {
  const hist = logic.areaHistory(student);
  const previouslyChosen = new Set(hist.keys());
  const suggestions = logic.needsImprovement(student, cfg, { excludeIds: previouslyChosen });
  const hasRatings = Boolean(logic.latestRatings(student));

  return {
    student,
    cycle: logic.openCycle(student),
    isFirst: student.cycles.length <= 1,
    hasRatings,
    suggestions,
    byCategory: logic.ratingsByCategory(student, cfg),
    strengths: logic.strengths(student, cfg),
    previouslyChosen,
    history: hist,
    selected,
    error,
  };
}

function renderFocus(res, student, cfg, opts) {
  res.render('focus', focusViewModel(student, cfg, opts));
}

/* --- כניסה חודשית: דיווח התקדמות --- */

app.get('/checkin/:code', (req, res) => {
  const student = withStudent(req, res);
  if (!student) return;
  const cfg = res.locals.cfg;

  // אם כבר נפתח מחזור חדש שממתין לבחירת משימות – ממשיכים משם.
  if (logic.openCycle(student)) return res.redirect(`/focus/${student.code}`);

  const tasks = logic.tasksToReview(student, cfg);
  if (!tasks.length) {
    // תלמיד ללא משימות קודמות (למשל אם התחומים שונו) – מתחילים משאלון.
    return res.redirect(`/survey/${student.code}`);
  }

  res.render('checkin', {
    student,
    tasks,
    lastCycle: logic.lastClosedCycle(student),
    plan: logic.buildPlan(student, cfg),
    existing: {},
    error: null,
  });
});

app.post('/checkin/:code', (req, res) => {
  const student = withStudent(req, res);
  if (!student) return;
  const cfg = res.locals.cfg;

  if (logic.openCycle(student)) return res.redirect(`/focus/${student.code}`);

  const tasks = logic.tasksToReview(student, cfg);
  const allowed = new Set(cfg.improvementScale.levels.map((l) => l.value));
  const review = [];
  const existing = {};
  const missing = [];

  tasks.forEach((area) => {
    const value = Number(req.body[`progress_${area.id}`]);
    if (!Number.isFinite(value) || !allowed.has(value)) {
      missing.push(area.id);
    } else {
      existing[area.id] = value;
      review.push({ areaId: area.id, score: value, note: '' });
    }
  });

  if (missing.length) {
    return res.status(400).render('checkin', {
      student,
      tasks,
      lastCycle: logic.lastClosedCycle(student),
      plan: logic.buildPlan(student, cfg),
      existing,
      error: 'יש לדווח על כל אחת מהמשימות של החודש שעבר.',
    });
  }

  student.cycles.push(logic.newCycle(student, cfg, { review }));
  store.write(student);

  res.redirect(`/focus/${student.code}`);
});

/* --- הדף האישי להדפסה / שמירה כ-PDF --- */

app.get('/card/:code', (req, res) => {
  const student = withStudent(req, res);
  if (!student) return;
  const cfg = res.locals.cfg;

  if (logic.openCycle(student)) return res.redirect(`/focus/${student.code}`);

  const plan = logic.buildPlan(student, cfg);
  if (!plan.cycle) return res.redirect(`/survey/${student.code}`);

  // תחומים שכבר הפכו למשימה (חדשה, לשימור או לשיפור) לא חוזרים ברשימת "לחיזוק",
  // כדי שהדף המודפס לא יציג את אותו תחום פעמיים.
  const alreadyListed = new Set([
    ...plan.newTasks.map((t) => t.area.id),
    ...plan.maintain.map((t) => t.area.id),
    ...plan.keepImproving.map((t) => t.area.id),
  ]);

  res.render('card', {
    student,
    plan,
    needsImprovement: logic.needsImprovement(student, cfg, { excludeIds: alreadyListed }),
    strengths: logic.strengths(student, cfg),
    autoPrint: req.query.print === '1',
  });
});

/* -------------------------------- שגיאות -------------------------------- */

app.use((req, res) => {
  res.status(404).render('message', {
    title: 'הדף לא נמצא',
    body: 'הכתובת שביקשתם אינה קיימת.',
    links: [{ href: '/', text: 'לדף הבית' }],
  });
});

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof ConfigError) {
    console.error('[שגיאת תצורה]', err.message);
    return res.status(500).render('config-error', { message: err.message, cfg: null, meta: {} });
  }
  console.error(err);
  res.status(500).render('message', {
    title: 'אירעה שגיאה',
    body: 'משהו השתבש. נסו שוב, ואם התקלה חוזרת פנו למורה.',
    links: [{ href: '/', text: 'לדף הבית' }],
  });
});

if (require.main === module) {
  try {
    const cfg = loadAreas();
    console.log(`נטענו ${cfg.areaCount} תחומים מתוך ${cfg.categories.length} קטגוריות.`);
  } catch (err) {
    console.error('\n⚠️  בעיה בקובץ config/areas.json:\n' + err.message + '\n');
  }

  console.log(`נתוני התלמידים נשמרים ב: ${store.DATA_DIR}`);

  // בענן מערכת הקבצים של המכולה נמחקת בכל דיפלוי. אם לא הוגדר DATA_DIR
  // שמצביע על דיסק קבוע, כל נתוני התלמידים יימחקו בעדכון הבא.
  const inCloud = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_ID);
  if (inCloud && !store.isExplicitDataDir()) {
    console.error(
      '\n⚠️  אזהרה: לא הוגדר DATA_DIR.\n' +
      '   בפריסה בענן הנתונים נשמרים כרגע על אחסון זמני וימחקו בדיפלוי הבא.\n' +
      '   יש לחבר Volume לשירות ולהגדיר DATA_DIR לנתיב שאליו הוא מחובר (למשל /data/students).\n'
    );
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`מערכת חשבון נפש פועלת על פורט ${PORT}`);
  });
}

module.exports = app;
