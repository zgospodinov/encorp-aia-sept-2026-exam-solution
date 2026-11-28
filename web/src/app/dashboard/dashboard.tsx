"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { getTicketRealtime, type RealtimeKind } from "@/lib/data/realtime";
import {
  DEPARTMENT_LABELS,
  SENTIMENT_LABELS,
  STATUS_LABELS,
  URGENCY_LABELS,
  label,
} from "@/lib/labels";
import {
  EMPTY_FILTERS,
  filterTickets,
  isOpen,
  openStats,
  sortTickets,
  upsertTicket,
  type TicketFilters,
} from "@/lib/tickets/dashboard";
import { DEPARTMENTS, TICKET_STATUSES, URGENCIES, type Ticket, type TicketStatus } from "@/lib/types";
import { updateTicketStatus } from "./actions";

const STATUS_STYLE: Record<string, string> = {
  New: "bg-slate-100 text-slate-700",
  "Auto-answered": "bg-emerald-50 text-emerald-700",
  "Waiting for approval": "bg-amber-50 text-amber-800",
  "Approved & sent": "bg-emerald-50 text-emerald-700",
  Rejected: "bg-rose-50 text-rose-700",
  "Manual review": "bg-violet-50 text-violet-700",
  Closed: "bg-slate-100 text-slate-500",
};

const dateTime = new Intl.DateTimeFormat("bg-BG", {
  timeZone: "Europe/Sofia",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function Dashboard({ initialTickets, realtime }: { initialTickets: Ticket[]; realtime: RealtimeKind }) {
  const [tickets, setTickets] = useState(initialTickets);
  const [filters, setFilters] = useState<TicketFilters>({ ...EMPTY_FILTERS, status: "open" });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const [flash, setFlash] = useState<Set<number>>(new Set());

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const unsubscribe = getTicketRealtime(realtime).subscribe((change) => {
      if (change.type === "snapshot") {
        setTickets(change.tickets);
        return;
      }
      if (change.type === "delete") {
        setTickets((list) => list.filter((t) => t.id !== change.id));
        return;
      }
      setTickets((list) => upsertTicket(list, change.ticket));
      setFlash((s) => new Set(s).add(change.ticket.id));
      const timer = setTimeout(() => {
        timers.delete(timer);
        setFlash((s) => {
          const next = new Set(s);
          next.delete(change.ticket.id);
          return next;
        });
      }, 2500);
      timers.add(timer);
    }, setLive);
    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
    };
  }, [realtime]);

  const visible = useMemo(() => sortTickets(filterTickets(tickets, filters)), [tickets, filters]);
  const stats = useMemo(() => openStats(tickets), [tickets]);
  const selected = tickets.find((t) => t.id === selectedId) ?? null;

  const setFilter = (key: keyof TicketFilters) => (value: string) => setFilters((f) => ({ ...f, [key]: value }));

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-4 py-4">
      <Stats stats={stats} live={live} />

      <section className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-surface p-3">
        <Select label="Статус" value={filters.status} onChange={setFilter("status")}>
          <option value="open">Отворени</option>
          <option value="">Всички</option>
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </Select>
        <Select label="Отдел" value={filters.department} onChange={setFilter("department")}>
          <option value="">Всички</option>
          {DEPARTMENTS.map((d) => (
            <option key={d} value={d}>{DEPARTMENT_LABELS[d]}</option>
          ))}
        </Select>
        <Select label="Спешност" value={filters.urgency} onChange={setFilter("urgency")}>
          <option value="">Всички</option>
          {URGENCIES.map((u) => (
            <option key={u} value={u}>{URGENCY_LABELS[u]}</option>
          ))}
        </Select>
        <label className="min-w-48 flex-1 text-sm">
          <span className="mb-1 block font-medium">Търсене</span>
          <input
            className="field py-2 text-sm"
            placeholder="Номер, поръчка, име, имейл"
            value={filters.search}
            onChange={(e) => setFilter("search")(e.target.value)}
          />
        </label>
        <button type="button" className="btn-secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
          Изчисти
        </button>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section aria-label="Запитвания" className="overflow-hidden rounded-xl border border-border bg-surface">
          <p className="border-b border-border px-3 py-2 text-sm text-muted">
            {visible.length} от {tickets.length} запитвания
          </p>
          {visible.length === 0 ? (
            <p className="p-6 text-center text-muted">Няма запитвания по тези филтри.</p>
          ) : (
            <ul className="max-h-[70vh] divide-y divide-border overflow-y-auto">
              {visible.map((t) => (
                <TicketRow
                  key={t.id}
                  ticket={t}
                  selected={t.id === selectedId}
                  flash={flash.has(t.id)}
                  onSelect={() => setSelectedId(t.id)}
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Детайли" className="rounded-xl border border-border bg-surface">
          {selected ? (
            <TicketDetail
              // Re-mount when the status changes live, so the picker never holds a stale value.
              key={`${selected.id}:${selected.status}`}
              ticket={selected}
              onSaved={(t) => setTickets((list) => upsertTicket(list, t))}
              onClose={() => setSelectedId(null)}
            />
          ) : (
            <p className="p-6 text-center text-muted">Изберете запитване, за да видите детайлите.</p>
          )}
        </section>
      </div>
    </main>
  );
}

function Stats({ stats, live }: { stats: ReturnType<typeof openStats>; live: boolean }) {
  return (
    <section className="grid gap-3 md:grid-cols-[auto_1fr_1fr]">
      <div className="rounded-xl border border-border bg-surface p-4">
        <p className="text-sm text-muted">Отворени</p>
        <p className="text-3xl font-semibold tabular-nums">{stats.total}</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
          <span className={`h-2 w-2 rounded-full ${live ? "bg-emerald-500" : "bg-slate-300"}`} />
          {live ? "на живо" : "свързване…"}
        </p>
      </div>
      <StatList
        title="Отворени по отдел"
        entries={Object.entries(stats.byDepartment).map(([k, v]) => [k === "Unassigned" ? "Обработва се" : label(DEPARTMENT_LABELS, k), v])}
      />
      <StatList
        title="Отворени по спешност"
        entries={Object.entries(stats.byUrgency).map(([k, v]) => [k === "Unassigned" ? "Обработва се" : label(URGENCY_LABELS, k), v])}
        highlight={URGENCY_LABELS.High}
      />
    </section>
  );
}

function StatList({ title, entries, highlight }: { title: string; entries: [string, number][]; highlight?: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="mb-2 text-sm text-muted">{title}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {entries.map(([name, count]) => (
          <div key={name} className="flex justify-between gap-2">
            <dt className={name === highlight && count > 0 ? "font-semibold text-danger" : ""}>{name}</dt>
            <dd className="tabular-nums font-medium">{count}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function TicketRow(props: { ticket: Ticket; selected: boolean; flash: boolean; onSelect: () => void }) {
  const t = props.ticket;
  const hot = t.urgency === "High" && isOpen(t);
  return (
    <li>
      <button
        type="button"
        onClick={props.onSelect}
        aria-current={props.selected}
        className={[
          "w-full border-l-4 px-3 py-2.5 text-left transition-colors",
          hot ? "border-danger bg-danger-soft/60" : "border-transparent",
          props.selected ? "bg-brand/10" : "hover:bg-background",
          props.flash ? "animate-pulse" : "",
        ].join(" ")}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-sm font-medium">{t.ticket_number}</span>
          <StatusBadge status={t.status} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted">
          <span className="text-foreground">{t.customer_name}</span>
          <span>{t.order_number}</span>
          <span>{label(DEPARTMENT_LABELS, t.department)}</span>
          {t.urgency && (
            <span className={hot ? "font-semibold text-danger" : ""}>{label(URGENCY_LABELS, t.urgency)}</span>
          )}
          <span className="ml-auto text-xs">{dateTime.format(new Date(t.created_at))}</span>
        </div>
        {t.ai_summary && <p className="mt-1 line-clamp-1 text-sm">{t.ai_summary}</p>}
      </button>
    </li>
  );
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? "bg-slate-100"}`}>
      {label(STATUS_LABELS, status)}
    </span>
  );
}

function TicketDetail(props: { ticket: Ticket; onSaved: (t: Ticket) => void; onClose: () => void }) {
  const t = props.ticket;
  const [status, setStatus] = useState<TicketStatus>(t.status as TicketStatus);
  const [reason, setReason] = useState(t.status_reason ?? "");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const result = await updateTicketStatus({
        ticketNumber: t.ticket_number,
        status,
        statusReason: reason,
        expectedStatus: t.status as TicketStatus,
      });
      if (result.ok) {
        props.onSaved(result.ticket);
        setMessage({ ok: true, text: "Статусът е записан." });
      } else {
        setMessage({ ok: false, text: result.message });
      }
    });

  const sentiment =
    t.sentiment &&
    `${label(SENTIMENT_LABELS, t.sentiment)}${t.sentiment_strength != null ? ` · сила ${Number(t.sentiment_strength).toFixed(2)}` : ""}${t.sentiment_confidence != null ? ` · увереност ${Number(t.sentiment_confidence).toFixed(2)}` : ""}`;

  return (
    <article className="max-h-[78vh] space-y-4 overflow-y-auto p-4">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-mono text-lg font-semibold">{t.ticket_number}</h2>
          <p className="text-sm text-muted">
            {t.customer_name} · {t.customer_email} · {t.order_number}
          </p>
        </div>
        <button type="button" className="btn-secondary lg:hidden" onClick={props.onClose}>
          Затвори
        </button>
      </header>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <Fact name="Статус"><StatusBadge status={t.status} /></Fact>
        <Fact name="Отдел">{label(DEPARTMENT_LABELS, t.department)}</Fact>
        <Fact name="Спешност">{label(URGENCY_LABELS, t.urgency)}</Fact>
        <Fact name="Настроение">{sentiment || "—"}</Fact>
        <Fact name="Решение по политиката">{t.policy_decision || "—"}</Fact>
        <Fact name="Език">{t.language || "—"}</Fact>
        <Fact name="Отговор в наръчника">{t.answer_found_in_kb == null ? "—" : t.answer_found_in_kb ? "да" : "не"}</Fact>
        <Fact name="Искане за пари">
          {t.refund_requested ? `да${t.refund_amount != null ? ` (€${Number(t.refund_amount).toFixed(2)})` : ""}` : "не"}
        </Fact>
        <Fact name="Обработено от">{t.processed_by || "—"}</Fact>
      </dl>

      {t.status_reason && <Block title="Причина за статуса">{t.status_reason}</Block>}
      <Block title="Съобщение от клиента">{t.message}</Block>
      {t.image_description && <Block title="Описание на снимката (AI)">{t.image_description}</Block>}
      <Block title="AI резюме">{t.ai_summary || "AI обработката още не е приключила."}</Block>
      <Block title="AI чернова на отговор">{t.ai_draft_reply || "—"}</Block>
      {t.final_reply && <Block title="Изпратен отговор">{t.final_reply}</Block>}

      <section className="space-y-2 rounded-lg border border-border p-3">
        <h3 className="text-sm font-semibold">Смяна на статус</h3>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Нов статус"
            className="field w-auto py-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value as TicketStatus)}
          >
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
          <input
            aria-label="Причина"
            className="field min-w-40 flex-1 py-2 text-sm"
            placeholder="Причина / коментар (по желание)"
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button type="button" className="btn-primary py-2 text-sm" disabled={pending} onClick={save}>
            {pending ? "Записване…" : "Запиши"}
          </button>
        </div>
        {message && (
          <p role="status" className={`text-sm ${message.ok ? "text-emerald-700" : "text-danger"}`}>
            {message.text}
          </p>
        )}
      </section>

      <p className="text-xs text-muted">
        Създадено {dateTime.format(new Date(t.created_at))} · обновено {dateTime.format(new Date(t.updated_at))}
      </p>
    </article>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{name}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <p className="whitespace-pre-wrap rounded-lg bg-background p-3 text-sm">{children}</p>
    </section>
  );
}

function Select(props: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="text-sm">
      <span className="mb-1 block font-medium">{props.label}</span>
      <select className="field w-auto py-2 text-sm" value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.children}
      </select>
    </label>
  );
}
