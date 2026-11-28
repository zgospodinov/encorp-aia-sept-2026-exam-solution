import { describe, expect, it } from "vitest";
import { ticketFormSchema, toFieldErrors } from "./ticket";

const valid = {
  customerName: "Мария Петрова",
  customerEmail: " Maria.Petrova@Example.com ",
  orderNumber: "ht-10421",
  message: "Искам да върна единия контакт.",
};

describe("ticketFormSchema", () => {
  it("normalises email and order number", () => {
    const parsed = ticketFormSchema.parse(valid);
    expect(parsed.customerEmail).toBe("maria.petrova@example.com");
    expect(parsed.orderNumber).toBe("HT-10421");
  });

  it("returns a specific message per invalid field", () => {
    const result = ticketFormSchema.safeParse({
      customerName: "",
      customerEmail: "not-an-email",
      orderNumber: "12345",
      message: "кратко",
    });
    expect(result.success).toBe(false);
    const errors = toFieldErrors(result.error!);
    expect(errors.customerName).toMatch(/име/);
    expect(errors.customerEmail).toMatch(/имейл/);
    expect(errors.orderNumber).toMatch(/HT-12345/);
    expect(errors.message).toMatch(/10 символа/);
  });
});

describe("missing fields", () => {
  it("uses Bulgarian messages when fields are absent", () => {
    const result = ticketFormSchema.safeParse({});
    const errors = toFieldErrors(result.error!);
    expect(Object.values(errors).join(" ")).not.toMatch(/Invalid input/);
    expect(Object.keys(errors)).toHaveLength(4);
  });
});
