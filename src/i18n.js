export const MASTERY_LABELS = {
  strong: { ar: 'قوي', en: 'Strong', badge: 'badge-success' },
  good: { ar: 'جيد', en: 'Good', badge: 'badge-primary' },
  needs_review: { ar: 'يحتاج مراجعة', en: 'Needs Review', badge: 'badge-warning' },
  weak: { ar: 'ضعيف', en: 'Weak', badge: 'badge-danger' },
  not_studied: { ar: 'لم تتم دراسته', en: 'Not Studied', badge: 'badge-neutral' }
};

export const DOC_CATEGORIES = [
  { id: 'lecture', ar: 'محاضرة', en: 'Lecture' },
  { id: 'past_exam', ar: 'امتحان سابق', en: 'Past Exam' },
  { id: 'book', ar: 'كتاب / مرجع', en: 'Book / Reference' },
  { id: 'worksheet', ar: 'ورقة عمل / شيت', en: 'Worksheet' },
  { id: 'notes', ar: 'ملخص / صورة', en: 'Summary / Image' }
];

export const NAV_LABELS = {
  dashboard: { ar: 'لوحة التحكم', en: 'Dashboard' },
  courses: { ar: 'المواد والملفات', en: 'My Courses' },
  tutor: { ar: 'المدرس الذكي', en: 'AI Tutor' },
  professor: { ar: 'تحليل الدكتور والامتحانات', en: 'Professor Analysis' },
  strategy: { ar: 'التحليل الأكاديمي', en: 'Academic Strategy' },
  plan: { ar: 'خطة المذاكرة الذكية', en: 'Smart Study Plan' },
  daily: { ar: 'الرفيق اليومي', en: 'Daily Companion' },
  memory: { ar: 'الذاكرة الأكاديمية', en: 'Academic Memory' },
  exams: { ar: 'محاكي الامتحانات', en: 'Exam Simulator' },
  revision: { ar: 'المراجعة الذكية', en: 'Smart Revision' },
  mistakes: { ar: 'دفتر الأخطاء', en: 'Mistake Notebook' },
  emergency: { ar: 'وضع الطوارئ', en: 'Emergency Mode' },
  tools: { ar: 'أدوات المذاكرة', en: 'Study Tools' },
  analytics: { ar: 'تتبع الأداء والاستعداد', en: 'Analytics' },
  settings: { ar: 'الإعدادات والربط الذكي', en: 'Settings & AI' }
};

export function label(obj, lang = 'ar') {
  return lang === 'en' ? (obj?.en || obj?.ar || '') : (obj?.ar || obj?.en || '');
}
