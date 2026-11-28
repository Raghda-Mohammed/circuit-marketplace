export const reportReasons = ["counterfeit", "fraud", "misleading", "image_mismatch", "not_owned", "other"] as const;
export type ReportReason = (typeof reportReasons)[number];
export const reportReasonLabel: Record<ReportReason, readonly [string, string]> = {
  counterfeit: ["Counterfeit — fake or counterfeit product", "مقلّد — منتج مزيّف أو مقلّد"],
  fraud: ["Fraud — suspected scam or fraudulent listing", "احتيال — اشتباه بعملية نصب أو إعلان احتيالي"],
  misleading: ["Misleading price or description", "سعر أو وصف مضلّل"],
  image_mismatch: ["Product does not match its photos", "المنتج لا يطابق صوره"],
  not_owned: ["Seller does not own the advertised product", "البائع لا يملك المنتج المعلن عنه"],
  other: ["Other reason", "سبب آخر"],
};
export const reportStatuses = ["new", "under_review", "resolved", "rejected"] as const;
export type ReportStatus = (typeof reportStatuses)[number];
export const reportStatusLabel: Record<ReportStatus, readonly [string, string]> = {
  new: ["New", "جديد"], under_review: ["Under review", "قيد المراجعة"], resolved: ["Resolved", "تم الحل"], rejected: ["Rejected", "مرفوض"],
};
