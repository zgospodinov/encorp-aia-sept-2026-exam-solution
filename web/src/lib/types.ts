/** Domain types shared by the UI and the data layer (mirror of the Supabase schema). */

export const TICKET_STATUSES = [
  "New",
  "Auto-answered",
  "Waiting for approval",
  "Approved & sent",
  "Rejected",
  "Manual review",
  "Closed",
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** Statuses that still need attention from the support team. */
export const OPEN_STATUSES: readonly TicketStatus[] = ["New", "Waiting for approval", "Manual review"];

export const DEPARTMENTS = [
  "Technical support",
  "Returns & refunds",
  "Shipping & delivery",
  "Billing & invoices",
  "Other",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const URGENCIES = ["Low", "Medium", "High"] as const;
export type Urgency = (typeof URGENCIES)[number];

export type StaffRole = "agent" | "manager";

export interface StaffMember {
  userId: string;
  email: string;
  role: StaffRole;
  fullName: string | null;
}

export interface Ticket {
  id: number;
  ticket_number: string;
  created_at: string;
  updated_at: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  message: string;
  image_path: string | null;
  image_description: string | null;
  language: string | null;
  department: string | null;
  sentiment: string | null;
  sentiment_strength: number | null;
  sentiment_confidence: number | null;
  urgency: string | null;
  ai_summary: string | null;
  ai_draft_reply: string | null;
  final_reply: string | null;
  answer_found_in_kb: boolean | null;
  refund_requested: boolean;
  refund_amount: number | null;
  defect_reported: boolean | null;
  policy_decision: string | null;
  status: string;
  status_reason: string | null;
  processed_by: string | null;
}

/** Fields a staff member may change (matches the column-level UPDATE grant in the database). */
export interface TicketStatusChange {
  status: TicketStatus;
  status_reason?: string | null;
}
