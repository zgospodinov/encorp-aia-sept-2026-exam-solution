"use client";

import { useState, type FormEvent } from "react";
import { expectedReply } from "@/lib/sla";
import type { SubmitTicketResponse } from "@/lib/tickets/submit";
import {
  ticketFormSchema,
  toFieldErrors,
  type FieldErrors,
  type TicketFormField,
} from "@/lib/validation/ticket";

type Values = Record<TicketFormField, string>;
const EMPTY: Values = { customerName: "", customerEmail: "", orderNumber: "", message: "" };
const SERVER_ERROR =
  "В момента не можем да приемем запитването. Моля, опитайте отново след няколко минути. Ако сте изпратили веднъж, изчакайте отговор на имейла си.";

type State =
  | { kind: "editing"; error?: string }
  | { kind: "submitting" }
  | { kind: "done"; ticketNumber: string; expected: string };

export function TicketForm() {
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [state, setState] = useState<State>({ kind: "editing" });

  const update = (field: TicketFormField) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const website = new FormData(event.currentTarget).get("website");
    const parsed = ticketFormSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(toFieldErrors(parsed.error));
      setState({ kind: "editing", error: "Моля, поправете отбелязаните полета." });
      return;
    }

    setState({ kind: "submitting" });
    try {
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...parsed.data, website }),
      });
      const body = (await response.json().catch(() => null)) as SubmitTicketResponse | null;
      if (!body) {
        // Non-JSON answer (e.g. platform timeout page): a server problem, not the customer's connection.
        setState({ kind: "editing", error: SERVER_ERROR });
        return;
      }
      if (body.ok) {
        setState({ kind: "done", ticketNumber: body.ticketNumber, expected: expectedReply().text });
        setValues(EMPTY);
        setErrors({});
        return;
      }
      setErrors(body.fieldErrors ?? {});
      setState({ kind: "editing", error: body.message });
    } catch {
      setState({ kind: "editing", error: "Няма връзка със сървъра. Проверете интернета и опитайте отново." });
    }
  }

  if (state.kind === "done") {
    return (
      <div role="status" className="space-y-4 text-center">
        <div className="rounded-xl bg-success-soft p-5">
          <p className="text-sm text-muted">Запитването е прието. Вашият номер:</p>
          <p className="mt-1 font-mono text-2xl font-semibold tracking-wide">{state.ticketNumber}</p>
        </div>
        <p>
          Очаквано време за отговор: <strong>{state.expected}</strong>. Ще ви пишем на имейла от поръчката.
        </p>
        <button type="button" className="btn-secondary" onClick={() => setState({ kind: "editing" })}>
          Ново запитване
        </button>
      </div>
    );
  }

  const submitting = state.kind === "submitting";
  const formError = state.kind === "editing" ? state.error : undefined;

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4" aria-busy={submitting}>
      {formError && (
        <div role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {formError}
        </div>
      )}

      <Field id="customerName" label="Име и фамилия" error={errors.customerName}>
        <input
          id="customerName"
          className="field"
          autoComplete="name"
          value={values.customerName}
          onChange={(e) => update("customerName")(e.target.value)}
          aria-invalid={Boolean(errors.customerName)}
          aria-describedby="customerName-error"
        />
      </Field>

      <Field id="customerEmail" label="Имейл (от поръчката)" error={errors.customerEmail}>
        <input
          id="customerEmail"
          type="email"
          inputMode="email"
          autoComplete="email"
          className="field"
          value={values.customerEmail}
          onChange={(e) => update("customerEmail")(e.target.value)}
          aria-invalid={Boolean(errors.customerEmail)}
          aria-describedby="customerEmail-error"
        />
      </Field>

      <Field id="orderNumber" label="Номер на поръчка" hint="Например HT-10421" error={errors.orderNumber}>
        <input
          id="orderNumber"
          className="field uppercase"
          autoCapitalize="characters"
          placeholder="HT-12345"
          value={values.orderNumber}
          onChange={(e) => update("orderNumber")(e.target.value)}
          aria-invalid={Boolean(errors.orderNumber)}
          aria-describedby="orderNumber-error"
        />
      </Field>

      <Field id="message" label="Съобщение" error={errors.message}>
        <textarea
          id="message"
          rows={6}
          maxLength={2000}
          className="field resize-y"
          value={values.message}
          onChange={(e) => update("message")(e.target.value)}
          aria-invalid={Boolean(errors.message)}
          aria-describedby="message-error"
        />
        <p className="mt-1 text-right text-xs text-muted">{values.message.length}/2000</p>
      </Field>

      {/* Honeypot for bots — hidden from people and screen readers. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="website">Уебсайт</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <button type="submit" className="btn-primary w-full" disabled={submitting}>
        {submitting ? "Изпращаме…" : "Изпрати запитването"}
      </button>
    </form>
  );
}

function Field(props: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  const message = props.error?.trim();
  return (
    <div>
      <label htmlFor={props.id} className="mb-1 block text-sm font-medium">
        {props.label}
      </label>
      {props.children}
      {props.hint && !message && <p className="mt-1 text-xs text-muted">{props.hint}</p>}
      <p id={`${props.id}-error`} className="mt-1 text-sm text-danger" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
