/** Bulgarian labels for values stored in English in the database. */

export const STATUS_LABELS: Record<string, string> = {
  New: "Ново",
  "Auto-answered": "Автоматичен отговор",
  "Waiting for approval": "Чака одобрение",
  "Approved & sent": "Одобрено и изпратено",
  Rejected: "Отказано",
  "Manual review": "Ръчен преглед",
  Closed: "Затворено",
};

export const DEPARTMENT_LABELS: Record<string, string> = {
  "Technical support": "Техническа поддръжка",
  "Returns & refunds": "Връщане и възстановяване",
  "Shipping & delivery": "Доставка",
  "Billing & invoices": "Фактури и плащания",
  Other: "Друго",
};

export const URGENCY_LABELS: Record<string, string> = {
  Low: "Ниска",
  Medium: "Средна",
  High: "Висока",
};

export const SENTIMENT_LABELS: Record<string, string> = {
  positive: "позитивно",
  neutral: "неутрално",
  negative: "негативно",
};

export function label(map: Record<string, string>, value: string | null | undefined): string {
  if (!value) return "—";
  return map[value] ?? value;
}
