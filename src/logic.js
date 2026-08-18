'use strict';

/**
 * מבנה מחזור (cycle) – חודש אחד של עבודה:
 * {
 *   index: 1,                       // מספר המחזור אצל התלמיד
 *   label: "אלול",                  // שם החודש (מתוך cycleLabels)
 *   createdAt: "...",
 *   ratings: { areaId: 1..5 },      // שאלון (במחזור הראשון, ובכל פעם שממלאים מחדש)
 *   review: [ { areaId, score } ],  // דיווח ההתקדמות על משימות המחזור הקודם
 *   focus:  [ areaId, ... ],        // המשימות שנבחרו למחזור הזה
 *   closedAt: "..."                 // נסגר ברגע שנבחרו המשימות
 * }
 */

function newCycle(student, cfg, { ratings = null, review = [] } = {}) {
  const index = student.cycles.length + 1;
  const labels = cfg.cycleLabels || [];
  return {
    index,
    label: labels.length ? labels[(index - 1) % labels.length] : `חודש ${index}`,
    createdAt: new Date().toISOString(),
    ratings,
    review,
    focus: null,
    closedAt: null,
  };
}

/** המחזור הפתוח – זה שעדיין לא נבחרו בו משימות. */
function openCycle(student) {
  const last = student.cycles[student.cycles.length - 1];
  return last && !last.focus ? last : null;
}

/** המחזור האחרון שנסגר (כלומר שיש בו משימות). */
function lastClosedCycle(student) {
  for (let i = student.cycles.length - 1; i >= 0; i--) {
    if (student.cycles[i].focus) return student.cycles[i];
  }
  return null;
}

/** הדירוגים העדכניים ביותר מהשאלון (מחזור אחרון שבו מולא שאלון). */
function latestRatings(student) {
  for (let i = student.cycles.length - 1; i >= 0; i--) {
    const r = student.cycles[i].ratings;
    if (r && Object.keys(r).length) return r;
  }
  return null;
}

/**
 * התחומים שהתלמיד סימן כטעונים שיפור, מהחלש ביותר ומעלה.
 * excludeIds – תחומים שכבר נבחרו בעבר ואין טעם להציע שוב באותה רשימה.
 */
function needsImprovement(student, cfg, { excludeIds = new Set() } = {}) {
  const ratings = latestRatings(student) || {};
  return cfg.areaOrder
    .filter((id) => ratings[id] !== undefined && ratings[id] <= cfg.improveThreshold)
    .filter((id) => !excludeIds.has(id))
    .map((id) => ({ area: cfg.areaById.get(id), score: ratings[id] }))
    .sort((a, b) => a.score - b.score || cfg.areaOrder.indexOf(a.area.id) - cfg.areaOrder.indexOf(b.area.id));
}

/** תחומים שהתלמיד חזק בהם – מוצג כחיזוק חיובי. */
function strengths(student, cfg) {
  const ratings = latestRatings(student) || {};
  const max = Math.max(...cfg.scale.levels.map((l) => l.value));
  return cfg.areaOrder
    .filter((id) => ratings[id] !== undefined && ratings[id] >= max)
    .map((id) => cfg.areaById.get(id));
}

/**
 * היסטוריית כל תחום שנבחר אי פעם:
 * areaId -> { focusedIn: [מספרי מחזורים], lastReviewScore, lastReviewedIn, timesChosen }
 */
function areaHistory(student) {
  const hist = new Map();
  const get = (id) => {
    if (!hist.has(id)) hist.set(id, { areaId: id, focusedIn: [], lastReviewScore: null, lastReviewedIn: null });
    return hist.get(id);
  };

  student.cycles.forEach((cycle) => {
    (cycle.review || []).forEach((entry) => {
      const h = get(entry.areaId);
      h.lastReviewScore = entry.score;
      h.lastReviewedIn = cycle.index;
    });
    (cycle.focus || []).forEach((areaId) => {
      get(areaId).focusedIn.push(cycle.index);
    });
  });

  return hist;
}

/**
 * התמונה המלאה שמופיעה בדף להדפסה של המחזור האחרון:
 * משימות חדשות, משימות לשמר, ומשימות שצריך להמשיך לשפר בהן.
 */
function buildPlan(student, cfg) {
  const current = lastClosedCycle(student);
  const hist = areaHistory(student);
  const newIds = new Set(current ? current.focus : []);

  const maintain = [];
  const keepImproving = [];

  for (const h of hist.values()) {
    if (newIds.has(h.areaId)) continue;
    if (h.lastReviewScore === null) continue;
    const area = cfg.areaById.get(h.areaId);
    if (!area) continue; // תחום שנמחק מקובץ ההגדרות
    const item = {
      area,
      score: h.lastReviewScore,
      label: reviewLabel(cfg, h.lastReviewScore),
      focusedIn: h.focusedIn,
    };
    if (h.lastReviewScore >= cfg.keepThreshold) maintain.push(item);
    else keepImproving.push(item);
  }

  keepImproving.sort((a, b) => a.score - b.score);
  maintain.sort((a, b) => b.score - a.score);

  const newTasks = (current ? current.focus : [])
    .map((id) => cfg.areaById.get(id))
    .filter(Boolean)
    .map((area) => ({
      area,
      repeated: (hist.get(area.id)?.focusedIn || []).length > 1,
      lastScore: hist.get(area.id)?.lastReviewScore ?? null,
    }));

  return { cycle: current, newTasks, maintain, keepImproving };
}

/** המשימות שצריך לדווח עליהן בכניסה החודשית – אלו של המחזור האחרון שנסגר. */
function tasksToReview(student, cfg) {
  const last = lastClosedCycle(student);
  if (!last) return [];
  return last.focus.map((id) => cfg.areaById.get(id)).filter(Boolean);
}

function reviewLabel(cfg, score) {
  const lvl = cfg.improvementScale.levels.find((l) => l.value === score);
  return lvl ? lvl.label : String(score);
}

function scaleLabel(cfg, score) {
  const lvl = cfg.scale.levels.find((l) => l.value === score);
  return lvl ? lvl.label : String(score);
}

/** קיבוץ הדירוגים לפי קטגוריה, לתצוגת "התמונה שלי". */
function ratingsByCategory(student, cfg) {
  const ratings = latestRatings(student) || {};
  return cfg.categories
    .map((cat) => {
      const areas = cat.areas
        .filter((a) => ratings[a.id] !== undefined)
        .map((a) => ({
          area: cfg.areaById.get(a.id),
          score: ratings[a.id],
          label: scaleLabel(cfg, ratings[a.id]),
          needsWork: ratings[a.id] <= cfg.improveThreshold,
        }));
      const avg = areas.length ? areas.reduce((s, x) => s + x.score, 0) / areas.length : null;
      return { category: cat, areas, average: avg };
    })
    .filter((c) => c.areas.length);
}

module.exports = {
  newCycle,
  openCycle,
  lastClosedCycle,
  latestRatings,
  needsImprovement,
  strengths,
  areaHistory,
  buildPlan,
  tasksToReview,
  reviewLabel,
  scaleLabel,
  ratingsByCategory,
};
