import { z } from "zod";

/** Public ticket form. Shared by the browser (instant feedback) and the API route (source of truth). */
export const ticketFormSchema = z.object({
  customerName: z
    .string({ error: "Въведете име (поне 2 символа)." })
    .trim()
    .min(2, "Въведете име (поне 2 символа).")
    .max(100, "Името е твърде дълго (до 100 символа)."),
  customerEmail: z
    .string({ error: "Въведете валиден имейл, например ime@primer.bg." })
    .trim()
    .toLowerCase()
    .max(254, "Имейлът е твърде дълъг.")
    .pipe(z.email("Въведете валиден имейл, например ime@primer.bg.")),
  orderNumber: z
    .string({ error: "Номерът на поръчката е във формат HT-12345." })
    .trim()
    .toUpperCase()
    .regex(/^HT-\d{5}$/, "Номерът на поръчката е във формат HT-12345."),
  message: z
    .string({ error: "Опишете запитването (поне 10 символа)." })
    .trim()
    .min(10, "Опишете запитването (поне 10 символа).")
    .max(2000, "Съобщението е твърде дълго (до 2000 символа)."),
});

export type TicketFormInput = z.input<typeof ticketFormSchema>;
export type TicketForm = z.output<typeof ticketFormSchema>;
export type TicketFormField = keyof TicketForm;
export type FieldErrors = Partial<Record<TicketFormField, string>>;

/** First error message per field, ready to show under each input. */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const result: FieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as TicketFormField | undefined;
    if (field && !result[field]) result[field] = issue.message;
  }
  return result;
}
