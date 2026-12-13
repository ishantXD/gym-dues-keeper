export const PLAN_OPTIONS = [
  { months: 1, label: "1-Month Plan", fee: 1500 },
  { months: 3, label: "3-Month Plan", fee: 4000 },
  { months: 6, label: "6-Month Plan", fee: 7500 },
  { months: 12, label: "12-Month Plan", fee: 13000 },
] as const;

export const PAYMENT_MODES = ["UPI", "Razorpay", "Cash", "Card"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export interface GymMember {
  id: string;
  name: string;
  phone: string;
  plan: string;
  planMonths: number;
  planFee: number;
  startDate: string;
  endDate: string;
  amountPaid: number;
  balanceDue: number;
}

export interface GymPayment {
  paymentId: string;
  memberId: string;
  memberName: string;
  plan: string;
  mode: string;
  amount: number;
  date: string;
}

export interface GymData {
  members: GymMember[];
  payments: GymPayment[];
}

export type MembershipStatus = "active" | "expiring" | "expired";

export function getIndiaToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function addDays(date: string, amount: number): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + amount);
  return parsed.toISOString().slice(0, 10);
}

export function addPlanMonths(startDate: string, months: number): string {
  const [yearText = "1970", monthText = "01", dayText = "01"] = startDate.split("-");
  const year = Number(yearText);
  const month = Number(monthText) - 1;
  const day = Number(dayText);
  const targetMonth = month + months;
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const finalDate = new Date(Date.UTC(targetYear, normalizedMonth, Math.min(day, lastDay) - 1));
  return finalDate.toISOString().slice(0, 10);
}

export function getRenewalStartDate(expiryDate: string, today: string): string {
  return expiryDate >= today ? addDays(expiryDate, 1) : today;
}

export function dayDifference(date: string, today: string): number {
  return Math.round(
    (new Date(`${date}T00:00:00.000Z`).getTime() - new Date(`${today}T00:00:00.000Z`).getTime()) /
      86_400_000,
  );
}

export function getMembershipStatus(member: GymMember, today: string): MembershipStatus {
  const remainingDays = dayDifference(member.endDate, today);
  if (remainingDays < 0) return "expired";
  if (remainingDays <= 7) return "expiring";
  return "active";
}

export function needsFollowUp(member: GymMember, today: string): boolean {
  return getMembershipStatus(member, today) !== "active" || member.balanceDue > 0;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function dateInIndia(value: string): string {
  if (typeof value !== "string") return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parsed);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function formatDate(value: string): string {
  if (!value) return "—";
  const indiaDate = dateInIndia(value);
  const [year = "", month = "", day = ""] = indiaDate.split("-");
  const monthNumber = Number(month);
  if (
    !/^\d{4}$/.test(year) ||
    !Number.isInteger(monthNumber) ||
    monthNumber < 1 ||
    monthNumber > 12 ||
    !/^(0[1-9]|[12]\d|3[01])$/.test(day)
  ) {
    return "—";
  }
  const monthName = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(Number(year), monthNumber - 1, 1)),
  );
  return `${day} ${monthName} ${year}`;
}

export function makeCashPaymentId(existingCount: number): string {
  const suffix = Date.now().toString(36).slice(-4);
  return `CASH-${1000 + existingCount}${suffix}`;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  // A 10-digit local number that happens to start with "91" (e.g. 9198xxxxxx)
  // is still a local number: only strip a real 13-digit 91-prefixed value.
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  return `91${digits}`;
}

export function createDemoData(now = new Date()): GymData {
  const today = getIndiaToday(now);
  const memberSeeds = [
    {
      id: "1001",
      name: "Rahul Sharma",
      phone: "97282 30509",
      months: 1,
      endOffset: -3,
      paid: 0,
      due: 1500,
    },
    {
      id: "1002",
      name: "Priya Patel",
      phone: "98765 43210",
      months: 3,
      endOffset: 2,
      paid: 4000,
      due: 0,
    },
    {
      id: "1003",
      name: "Amit Verma",
      phone: "98110 22334",
      months: 6,
      endOffset: 84,
      paid: 7500,
      due: 0,
    },
    {
      id: "1004",
      name: "Sneha Joshi",
      phone: "98980 45122",
      months: 1,
      endOffset: 7,
      paid: 1200,
      due: 300,
    },
    {
      id: "1005",
      name: "Vikram Rathore",
      phone: "98290 11876",
      months: 3,
      endOffset: -20,
      paid: 3500,
      due: 500,
    },
    {
      id: "1006",
      name: "Ananya Iyer",
      phone: "98401 77654",
      months: 12,
      endOffset: 190,
      paid: 13000,
      due: 0,
    },
    {
      id: "1007",
      name: "Arjun Mehta",
      phone: "98991 00342",
      months: 1,
      endOffset: 42,
      paid: 1500,
      due: 0,
    },
    {
      id: "1008",
      name: "Kavya Nair",
      phone: "98470 88901",
      months: 6,
      endOffset: -1,
      paid: 7200,
      due: 300,
    },
  ];
  const members: GymMember[] = memberSeeds.map((seed) => {
    const plan = PLAN_OPTIONS.find((option) => option.months === seed.months) ?? PLAN_OPTIONS[0];
    const endDate = addDays(today, seed.endOffset);
    return {
      id: seed.id,
      name: seed.name,
      phone: `+91 ${seed.phone}`,
      plan: plan.label,
      planMonths: plan.months,
      planFee: plan.fee,
      startDate: addDays(endDate, -plan.months * 30),
      endDate,
      amountPaid: seed.paid,
      balanceDue: seed.due,
    };
  });
  const paymentSeeds = [
    { memberId: "1001", amount: 1500, mode: "UPI", daysAgo: 0 },
    { memberId: "1002", amount: 4000, mode: "Razorpay", daysAgo: 2 },
    { memberId: "1003", amount: 3000, mode: "UPI", daysAgo: 2 },
    { memberId: "1004", amount: 1500, mode: "Cash", daysAgo: 4 },
    { memberId: "1005", amount: 7500, mode: "Razorpay", daysAgo: 5 },
    { memberId: "1006", amount: 1500, mode: "UPI", daysAgo: 8 },
    { memberId: "1007", amount: 2500, mode: "Cash", daysAgo: 10 },
    { memberId: "1008", amount: 4000, mode: "Card", daysAgo: 14 },
    { memberId: "1003", amount: 7500, mode: "UPI", daysAgo: 19 },
    { memberId: "1006", amount: 10000, mode: "Cash", daysAgo: 25 },
  ];
  const payments: GymPayment[] = paymentSeeds.map((seed, index) => {
    const member = members.find((item) => item.id === seed.memberId);
    return {
      paymentId: seed.mode === "Cash" ? `CASH-${104 + index}` : `pay_Demo${index + 1}9K`,
      memberId: seed.memberId,
      memberName: member?.name ?? "Gym member",
      plan: member?.plan ?? "Membership plan",
      mode: seed.mode,
      amount: seed.amount,
      date: addDays(today, -seed.daysAgo),
    };
  });
  return { members, payments };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  return "";
}

function readAmount(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function getPlanDetails(label: string): (typeof PLAN_OPTIONS)[number] {
  const months = Number(label.match(/\d+/)?.[0] ?? "1");
  return PLAN_OPTIONS.find((option) => option.months === months) ?? PLAN_OPTIONS[0];
}

export function normalizeWebhookData(value: unknown): GymData {
  if (!isRecord(value) || !Array.isArray(value["members"]) || !Array.isArray(value["payments"])) {
    throw new Error("This Fetch Data webhook must return members and payments arrays.");
  }
  const members: GymMember[] = value["members"].map((entry, index) => {
    if (!isRecord(entry)) throw new Error(`Member ${index + 1} is not a valid object.`);
    const id = readString(entry["id"]);
    const name = readString(entry["name"]);
    const plan = readString(entry["plan"]);
    const startDate = readString(entry["startDate"]);
    const endDate = readString(entry["endDate"]);
    if (!id || !name || !plan || !startDate || !endDate) {
      throw new Error(`Member ${index + 1} is missing an ID, name, plan, or membership date.`);
    }
    const planDetails = getPlanDetails(plan);
    return {
      id,
      name,
      phone: readString(entry["phone"]),
      plan,
      planMonths: planDetails.months,
      planFee: planDetails.fee,
      startDate: dateInIndia(startDate),
      endDate: dateInIndia(endDate),
      amountPaid: readAmount(entry["amountPaid"]),
      balanceDue: readAmount(entry["balanceDue"]),
    };
  });
  const memberById = new Map(members.map((member) => [member.id, member]));
  const payments: GymPayment[] = value["payments"].map((entry, index) => {
    if (!isRecord(entry)) throw new Error(`Payment ${index + 1} is not a valid object.`);
    const memberId = readString(entry["memberId"]);
    const date = readString(entry["date"]);
    const amount = readAmount(entry["amount"]);
    if (!memberId || !date || amount < 0) {
      throw new Error(`Payment ${index + 1} is missing a member, date, or valid amount.`);
    }
    const member = memberById.get(memberId);
    return {
      paymentId: readString(entry["paymentId"]) || `payment-${index + 1}`,
      memberId,
      memberName: readString(entry["memberName"]) || member?.name || "Gym member",
      plan: readString(entry["plan"]) || member?.plan || "Membership plan",
      mode: readString(entry["mode"]) || "UPI",
      amount,
      date: dateInIndia(date),
    };
  });
  return { members, payments };
}
