import { describe, expect, it } from "vitest";

import {
  addPlanMonths,
  createDemoData,
  formatDate,
  formatINR,
  getMembershipStatus,
  getRenewalStartDate,
  needsFollowUp,
} from "@/lib/gymos";

describe("GymOS membership rules", () => {
  it("preserves unused days when a member renews before expiry", () => {
    expect(getRenewalStartDate("2026-12-20", "2026-12-13")).toBe("2026-12-21");
  });

  it("starts an expired member's renewal today", () => {
    expect(getRenewalStartDate("2026-12-12", "2026-12-13")).toBe("2026-12-13");
  });

  it("calculates one-month plan expiry without drifting past the final day", () => {
    expect(addPlanMonths("2026-01-31", 1)).toBe("2026-02-27");
  });

  it("includes a member with dues or a membership due soon in follow-up", () => {
    const data = createDemoData(new Date("2026-12-13T06:30:00.000Z"));
    const members = data.members;
    const withDue = members.find((member) => member.id === "1004");
    const expiring = members.find((member) => member.id === "1002");
    const current = members.find((member) => member.id === "1003");

    expect(withDue && needsFollowUp(withDue, "2026-12-13")).toBe(true);
    expect(expiring && getMembershipStatus(expiring, "2026-12-13")).toBe("expiring");
    expect(current && needsFollowUp(current, "2026-12-13")).toBe(false);
  });

  it("formats INR with Indian digit grouping and dates as DD MMM YYYY", () => {
    expect(formatINR(125000)).toBe("₹1,25,000");
    expect(formatDate("2026-12-03")).toBe("03 Dec 2026");
  });
});