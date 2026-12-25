import { db } from './db.js';
import { tokenize } from './textProcessor.js';

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(dateStr, days) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysUntil(dateStr) {
  if (!dateStr) return 30;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  const diff = Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  return Math.max(0, diff);
}

/**
 * Academic Strategy Engine: scores every course based on real database data.
 */
export function buildAcademicStrategy(user) {
  const courses = db.prepare(`SELECT * FROM courses WHERE user_id = ?`).all(user.id);
  const topics = db.prepare(`SELECT * FROM topics WHERE user_id = ?`).all(user.id);
  const docs = db.prepare(`SELECT id, course_id, doc_category, word_count FROM documents WHERE user_id = ?`).all(user.id);
  const mistakes = db.prepare(`SELECT course_id, status FROM mistakes WHERE user_id = ?`).all(user.id);
  const exams = db.prepare(`SELECT course_id, score, total_points FROM exams WHERE user_id = ? AND status = 'graded'`).all(user.id);

  const ranked = courses.map(c => {
    const cTopics = topics.filter(t => t.course_id === c.id);
    const cDocs = docs.filter(d => d.course_id === c.id);
    const cMistakes = mistakes.filter(m => m.course_id === c.id && m.status === 'open');
    const cExams = exams.filter(e => e.course_id === c.id && e.total_points > 0);
    const daysLeft = daysUntil(c.exam_date);
    const totalWords = cDocs.reduce((s, d) => s + (d.word_count || 0), 0);
    const weakTopics = cTopics.filter(t => t.mastery_status === 'weak' || t.mastery_status === 'needs_review').length;
    const unstudiedTopics = cTopics.filter(t => t.mastery_status === 'not_studied').length;
    const avgExamScore = cExams.length > 0
      ? Math.round(cExams.reduce((s, e) => s + (e.score / e.total_points) * 100, 0) / cExams.length)
      : null;

    // Urgency score (0-40): closer exam = higher urgency
    const urgencyScore = daysLeft <= 2 ? 40 : daysLeft <= 5 ? 34 : daysLeft <= 10 ? 27 : daysLeft <= 20 ? 18 : 10;
    // Readiness gap (0-30): lower readiness = higher priority
    const gapScore = Math.round(((100 - (c.readiness_score || 0)) / 100) * 30);
    // Difficulty & volume (0-20)
    const difficultyScore = Math.min(20, (c.difficulty || 3) * 3 + Math.min(5, Math.floor(cDocs.length / 2) + Math.floor(totalWords / 5000)));
    // Weakness & mistakes (0-15)
    const weaknessScore = Math.min(15, weakTopics * 2 + cMistakes.length * 2 + unstudiedTopics);

    const priorityScore = Math.min(100, urgencyScore + gapScore + difficultyScore + weaknessScore);

    const reasons = [];
    if (c.exam_date) {
      if (daysLeft === 0) reasons.push('الامتحان اليوم — أولوية قصوى.');
      else if (daysLeft <= 3) reasons.push(`الامتحان قريب جدًا (متبقي ${daysLeft} أيام).`);
      else if (daysLeft <= 10) reasons.push(`موعد الامتحان يقترب (متبقي ${daysLeft} أيام).`);
      else reasons.push(`متبقي ${daysLeft} يومًا على الامتحان.`);
    } else {
      reasons.push('لم يُحدد موعد الامتحان بعد.');
    }

    if ((c.readiness_score || 0) < 40) reasons.push(`نسبة الاستعداد الحالية منخفضة (${c.readiness_score || 0}%).`);
    else if ((c.readiness_score || 0) < 70) reasons.push(`نسبة الاستعداد متوسطة (${c.readiness_score || 0}%) وتحتاج تعزيزًا.`);

    if (weakTopics > 0) reasons.push(`يوجد ${weakTopics} موضوعات ضعيفة أو تحتاج مراجعة.`);
    if (cMistakes.length > 0) reasons.push(`لديك ${cMistakes.length} أخطاء مفتوحة في دفتر الأخطاء لهذه المادة.`);
    if (avgExamScore !== null && avgExamScore < 65) reasons.push(`متوسط درجات الاختبارات التدريبية منخفض (${avgExamScore}%).`);
    if (c.difficulty >= 4) reasons.push(`مستوى صعوبة المادة مرتفع (${c.difficulty}/5).`);

    return {
      course_id: c.id,
      course_name: c.name,
      course_code: c.code,
      color: c.color,
      exam_date: c.exam_date,
      days_left: daysLeft,
      difficulty: c.difficulty,
      readiness_score: c.readiness_score || 0,
      doc_count: cDocs.length,
      topic_count: cTopics.length,
      weak_topics: weakTopics,
      open_mistakes: cMistakes.length,
      avg_exam_score: avgExamScore,
      priority_score: priorityScore,
      priority_level: priorityScore >= 70 ? 'critical' : priorityScore >= 48 ? 'high' : 'normal',
      reasons
    };
  }).sort((a, b) => b.priority_score - a.priority_score);

  const dailyHours = Number(user.daily_hours) || 4;
  const totalWeight = ranked.reduce((s, r) => s + Math.max(10, r.priority_score), 0) || 1;
  const recommendedSplit = ranked.map(r => ({
    course_id: r.course_id,
    course_name: r.course_name,
    daily_minutes: Math.max(25, Math.round((Math.max(10, r.priority_score) / totalWeight) * dailyHours * 60)),
    share_percent: Math.round((Math.max(10, r.priority_score) / totalWeight) * 100)
  }));

  const strategy = {
    generated_at: new Date().toISOString(),
    daily_hours: dailyHours,
    sleep_hours: Number(user.sleep_hours) || 7.5,
    total_courses: courses.length,
    total_topics: topics.length,
    ranked_courses: ranked,
    recommended_split: recommendedSplit,
    summary: ranked.length === 0
      ? 'أضف موادك الدراسية ومواعيد امتحاناتك لبناء الاستراتيجية الأكاديمية.'
      : `تتصدر مادة «${ranked[0].course_name}» قائمة الأولويات بدرجة ${ranked[0].priority_score}/100 بناءً على موعد الامتحان ومستوى الاستعداد ونقاط الضعف.`
  };

  db.prepare(`INSERT INTO study_plans (user_id, strategy_json) VALUES (?, ?)`).run(user.id, JSON.stringify(strategy));
  return strategy;
}

/**
 * Smart Study Plan generator (7 days ahead), respecting daily available hours & rest buffers.
 */
export function generateSmartStudyPlan(user, { days = 7, preserveCompleted = true } = {}) {
  const strategy = buildAcademicStrategy(user);
  const startDate = todayISO();

  if (preserveCompleted) {
    db.prepare(`DELETE FROM study_tasks WHERE user_id = ? AND status = 'pending' AND is_emergency = 0 AND scheduled_date >= ?`).run(user.id, startDate);
  } else {
    db.prepare(`DELETE FROM study_tasks WHERE user_id = ? AND is_emergency = 0 AND scheduled_date >= ?`).run(user.id, startDate);
  }

  const ranked = strategy.ranked_courses;
  if (ranked.length === 0) return { strategy, tasks_created: 0 };

  const allTopics = db.prepare(`SELECT * FROM topics WHERE user_id = ? ORDER BY CASE mastery_status WHEN 'weak' THEN 1 WHEN 'needs_review' THEN 2 WHEN 'not_studied' THEN 3 WHEN 'good' THEN 4 ELSE 5 END, importance DESC`).all(user.id);
  const dailyMinutesCap = Math.max(60, Math.round((Number(user.daily_hours) || 4) * 60 * 0.9)); // Keep 10% buffer for rest/breaks

  const insertTask = db.prepare(`
    INSERT INTO study_tasks (user_id, course_id, topic_id, title, task_type, scheduled_date, estimated_minutes, priority, status, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
  `);

  let created = 0;
  const topicCursor = new Map();

  for (let d = 0; d < days; d++) {
    const dateStr = addDaysISO(startDate, d);
    let minutesLeft = dailyMinutesCap;

    // Order courses for this day prioritizing urgent exams & high score
    const activeCourses = ranked.filter(c => !c.exam_date || daysUntil(c.exam_date) >= d);
    const pool = activeCourses.length > 0 ? activeCourses : ranked;

    for (const c of pool) {
      if (minutesLeft < 25) break;
      const cTopics = allTopics.filter(t => t.course_id === c.course_id);
      const cursor = topicCursor.get(c.course_id) || 0;
      const topic = cTopics.length > 0 ? cTopics[cursor % cTopics.length] : null;
      topicCursor.set(c.course_id, cursor + 1);

      const est = Math.min(minutesLeft, c.priority_level === 'critical' ? 60 : c.priority_level === 'high' ? 45 : 35);
      let taskType = 'study';
      let title = topic ? `مذاكرة: ${topic.title}` : `مذاكرة مركزة في ${c.course_name}`;
      let notes = c.reasons[0] || '';

      if (topic?.mastery_status === 'weak') {
        taskType = 'review';
        title = `علاج نقطة ضعف: ${topic.title}`;
        notes = 'موضوع ضعيف يحتاج شرحًا متدرجًا وحل تدريبات.';
      } else if (topic?.mastery_status === 'needs_review') {
        taskType = 'review';
        title = `مراجعة: ${topic.title}`;
      } else if (d % 3 === 2) {
        taskType = 'practice';
        title = `تدريب واختبار قصير: ${c.course_name}`;
        notes = 'تثبيت الفهم عبر محاكي الامتحانات.';
      }

      insertTask.run(
        user.id,
        c.course_id,
        topic ? topic.id : null,
        title,
        taskType,
        dateStr,
        est,
        c.priority_level === 'critical' ? 1 : c.priority_level === 'high' ? 2 : 3,
        notes
      );
      minutesLeft -= est;
      created++;
    }
  }

  return { strategy, tasks_created: created };
}

/**
 * Emergency Mode: realistic hour-by-hour rescue plan for a specific close exam.
 */
export function generateEmergencyPlan(user, courseId, hoursAvailable) {
  const course = db.prepare(`SELECT * FROM courses WHERE id = ? AND user_id = ?`).get(courseId, user.id);
  if (!course) throw new Error('المادة غير موجودة');

  const topics = db.prepare(`
    SELECT * FROM topics WHERE user_id = ? AND course_id = ?
    ORDER BY
      CASE mastery_status WHEN 'weak' THEN 1 WHEN 'needs_review' THEN 2 WHEN 'not_studied' THEN 3 WHEN 'good' THEN 4 ELSE 5 END,
      importance DESC,
      mistake_count DESC
  `).all(user.id, courseId);

  const openMistakes = db.prepare(`SELECT COUNT(*) as cnt FROM mistakes WHERE user_id = ? AND course_id = ? AND status = 'open'`).get(user.id, courseId)?.cnt || 0;

  const totalMinutes = Math.max(60, Math.round(Number(hoursAvailable || 6) * 60));
  const reservedPractice = Math.min(90, Math.round(totalMinutes * 0.25));
  const reservedBreaks = Math.min(60, Math.floor(totalMinutes / 120) * 15);
  let studyMinutes = Math.max(45, totalMinutes - reservedPractice - reservedBreaks);

  const blocks = [];
  let blockNum = 1;
  const highPriority = topics.filter(t => t.mastery_status !== 'strong').slice(0, Math.max(1, Math.floor(studyMinutes / 35)));

  for (const t of highPriority) {
    if (studyMinutes < 25) break;
    const dur = Math.min(50, Math.max(25, Math.round(studyMinutes / Math.max(1, highPriority.length - blocks.length))));
    blocks.push({
      step: blockNum++,
      title: `تركيز عالٍ: ${t.title}`,
      task_type: t.mastery_status === 'weak' ? 'review' : 'study',
      duration_minutes: dur,
      topic_id: t.id,
      reason: t.mastery_status === 'weak' ? 'نقطة ضعف عالية التأثير' : t.mastery_status === 'not_studied' ? 'موضوع غير مدروس بعد' : 'مراجعة سريعة للتثبيت'
    });
    studyMinutes -= dur;
  }

  if (blocks.length === 0) {
    blocks.push({
      step: blockNum++,
      title: `مراجعة سريعة لأهم قوانين وأفكار ${course.name}`,
      task_type: 'review',
      duration_minutes: Math.min(60, totalMinutes - reservedPractice),
      topic_id: null,
      reason: 'تلخيص الأفكار الأساسية عالية التكرار'
    });
  }

  if (openMistakes > 0) {
    blocks.push({
      step: blockNum++,
      title: `مراجعة دفتر الأخطاء (${openMistakes} أخطاء مفتوحة)`,
      task_type: 'mistake_review',
      duration_minutes: Math.min(35, Math.max(20, Math.round(reservedPractice * 0.4))),
      topic_id: null,
      reason: 'منع تكرار الأخطاء السابقة في الامتحان'
    });
  }

  blocks.push({
    step: blockNum++,
    title: `اختبار إنقاذ محاكي — ${course.name}`,
    task_type: 'practice',
    duration_minutes: Math.min(55, Math.max(25, reservedPractice)),
    topic_id: null,
    reason: 'قياس الجاهزية تحت ضغط الوقت قبل الامتحان'
  });

  // Save emergency tasks into today's schedule
  const today = todayISO();
  db.prepare(`DELETE FROM study_tasks WHERE user_id = ? AND course_id = ? AND is_emergency = 1 AND status = 'pending'`).run(user.id, courseId);
  const insert = db.prepare(`
    INSERT INTO study_tasks (user_id, course_id, topic_id, title, task_type, scheduled_date, estimated_minutes, priority, status, is_emergency, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'pending', 1, ?)
  `);
  for (const b of blocks) {
    insert.run(user.id, courseId, b.topic_id, b.title, b.task_type, today, b.duration_minutes, b.reason);
  }

  const trimmedTopics = topics.filter(t => t.mastery_status === 'strong' || !highPriority.some(h => h.id === t.id)).slice(0, 6);

  return {
    course_name: course.name,
    hours_available: Number(hoursAvailable || 6),
    reserved_breaks_minutes: reservedBreaks,
    blocks,
    trimmed_topics: trimmedTopics.map(t => t.title),
    saved_to_today: true
  };
}

/**
 * Real SM-2 Spaced Repetition scheduler.
 * rating: 'again' | 'hard' | 'good' | 'easy'
 */
export function applySM2(card, rating) {
  let ease = Number(card.ease_factor) || 2.5;
  let interval = Number(card.interval_days) || 0;
  let reps = Number(card.repetitions) || 0;

  const qualityMap = { again: 1, hard: 3, good: 4, easy: 5 };
  const q = qualityMap[rating] ?? 4;

  if (q < 3) {
    reps = 0;
    interval = 1;
  } else {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 3;
    else interval = Math.max(1, Math.round(interval * ease));
    reps += 1;
  }

  ease = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (ease < 1.3) ease = 1.3;
  if (rating === 'easy') interval = Math.max(interval + 2, Math.round(interval * 1.25));
  if (rating === 'hard') interval = Math.max(1, Math.round(interval * 0.8));

  const nextDate = addDaysISO(todayISO(), interval);
  return {
    ease_factor: Number(ease.toFixed(2)),
    interval_days: interval,
    repetitions: reps,
    next_review_date: nextDate,
    last_rating: rating
  };
}

/**
 * Heuristic Professor Analysis from uploaded past exam documents (works even without AI key).
 */
export function analyzePastExamsHeuristic(pastExamDocs, courseTopics) {
  const combined = pastExamDocs.map(d => d.extracted_text || '').join('\n\n');
  const tokens = tokenize(combined);
  const freq = new Map();
  for (const t of tokens) {
    if (t.length >= 3) freq.set(t, (freq.get(t) || 0) + 1);
  }

  const questionTypes = {
    mcq: (combined.match(/\b(a\)|b\)|c\)|d\)|choose|select|اختر|اختيار)\b/gi) || []).length,
    true_false: (combined.match(/(true\s*\/?\s*false|صح\s*(و|أم|\/)\s*خطأ)/gi) || []).length,
    define: (combined.match(/(define|what is|عرّف|عرف|ما المقصود|تعريف)/gi) || []).length,
    explain: (combined.match(/(explain|discuss|compare|اشرح|ناقش|قارن|وضّح)/gi) || []).length,
    problem: (combined.match(/(calculate|solve|find|prove|احسب|أوجد|حل|أثبت)/gi) || []).length
  };

  const recurringTopics = courseTopics.map(t => {
    const tTokens = tokenize(t.title);
    const hits = tTokens.reduce((sum, tk) => sum + (freq.get(tk) || 0), 0);
    return {
      topic: t.title,
      hits,
      source: t.source_ref || 'منهج المادة',
      likelihood: hits >= 5 ? 'مرتفع' : hits >= 2 ? 'متوسط' : 'منخفض'
    };
  }).filter(x => x.hits > 0).sort((a, b) => b.hits - a.hits).slice(0, 10);

  const topTerms = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([term, count]) => ({ term, count }));

  const patterns = [];
  if (questionTypes.mcq > 0) patterns.push({ type: 'اختيار من متعدد (MCQ)', count: questionTypes.mcq });
  if (questionTypes.true_false > 0) patterns.push({ type: 'صح وخطأ', count: questionTypes.true_false });
  if (questionTypes.define > 0) patterns.push({ type: 'تعريفات ومصطلحات', count: questionTypes.define });
  if (questionTypes.explain > 0) patterns.push({ type: 'أسئلة مقالية وشرح', count: questionTypes.explain });
  if (questionTypes.problem > 0) patterns.push({ type: 'مسائل وتطبيقات حسابية', count: questionTypes.problem });

  return {
    exams_analyzed: pastExamDocs.length,
    exam_names: pastExamDocs.map(d => d.original_name),
    recurring_topics: recurringTopics,
    top_terms: topTerms,
    question_patterns: patterns.sort((a, b) => b.count - a.count),
    difficulty_estimate: (questionTypes.problem + questionTypes.explain) > (questionTypes.mcq + questionTypes.true_false) ? 'متوسط إلى مرتفع' : 'متوسط',
    phrasing_style: questionTypes.problem > 2 ? 'يركز على الفهم التطبيقي وحل المسائل مع خطوات واضحة.' : 'مزيج من الأسئلة المفاهيمية والمباشرة من المحاضرات.',
    predictions: recurringTopics.slice(0, 5).map(r => ({
      topic: r.topic,
      evidence: `وردت مصطلحات هذا الموضوع ${r.hits} مرة في الامتحانات السابقة المرفوعة.`,
      confidence: r.likelihood
    })),
    disclaimer: 'هذا التحليل إحصائي استرشادي مبني على الامتحانات السابقة المرفوعة فقط، ولا يضمن أسئلة الامتحان القادم.'
  };
}
