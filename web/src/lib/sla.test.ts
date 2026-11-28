import { describe, expect, it } from "vitest";
import { expectedReply } from "./sla";

// Sofia is UTC+2 in winter (November).
const sofia = (iso: string) => new Date(`${iso}+02:00`);

describe("expectedReply", () => {
  it("inside working hours → 1 working day", () => {
    expect(expectedReply(sofia("2026-11-26T10:00:00"))).toEqual({
      text: "до 1 работен ден",
      withinWorkingHours: true,
    });
  });

  it("18:00 is already outside working hours → starts tomorrow", () => {
    expect(expectedReply(sofia("2026-11-26T18:00:00")).text).toBe(
      "до 1 работен ден, считано от утре в 09:00",
    );
  });

  it("early morning on a working day → starts today", () => {
    expect(expectedReply(sofia("2026-11-26T07:30:00")).text).toContain("днес");
  });

  it("Friday evening → starts Monday", () => {
    expect(expectedReply(sofia("2026-11-27T20:00:00")).text).toBe(
      "до 1 работен ден, считано от понеделник в 09:00",
    );
  });

  it("Saturday (today: 2026-11-28) → starts Monday", () => {
    expect(expectedReply(sofia("2026-11-28T12:00:00")).text).toContain("понеделник");
  });

  it("Sunday → starts tomorrow (Monday)", () => {
    expect(expectedReply(sofia("2026-11-29T12:00:00")).text).toContain("утре");
  });
});
