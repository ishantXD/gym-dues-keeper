import type { GymData, GymMember, GymPayment } from "./gymos";
import { supabase, isSupabaseConfigured } from "./supabase";

type MemberRow = {
  id: string;
  name: string;
  phone: string | null;
  plan: string | null;
  plan_months: number | null;
  plan_fee: number | null;
  start_date: string | null;
  end_date: string | null;
  amount_paid: number | null;
  balance_due: number | null;
};

type PaymentRow = {
  payment_id: string;
  member_id: string | null;
  member_name: string | null;
  plan: string | null;
  mode: string | null;
  amount: number | null;
  date: string | null;
};

function toMember(row: MemberRow): GymMember | null {
  const id = (row.id ?? "").toString().trim();
  const name = (row.name ?? "").toString().trim();
  const startDate = row.start_date ?? "";
  const endDate = row.end_date ?? "";
  if (!id || !name || !startDate || !endDate) return null;
  return {
    id,
    name,
    phone: (row.phone ?? "").toString(),
    plan: (row.plan ?? "").toString() || "Membership plan",
    planMonths: Number.isFinite(row.plan_months) ? Number(row.plan_months) : 1,
    planFee: Number.isFinite(row.plan_fee) ? Number(row.plan_fee) : 0,
    startDate,
    endDate,
    amountPaid: Number.isFinite(row.amount_paid) ? Number(row.amount_paid) : 0,
    balanceDue: Number.isFinite(row.balance_due) ? Number(row.balance_due) : 0,
  };
}

function toPayment(row: PaymentRow): GymPayment | null {
  const paymentId = (row.payment_id ?? "").toString().trim();
  const date = row.date ?? "";
  if (!paymentId || !date) return null;
  return {
    paymentId,
    memberId: (row.member_id ?? "").toString(),
    memberName: (row.member_name ?? "").toString() || "Gym member",
    plan: (row.plan ?? "").toString() || "Membership plan",
    mode: (row.mode ?? "").toString() || "UPI",
    amount: Number.isFinite(row.amount) ? Number(row.amount) : 0,
    date,
  };
}

export async function loadGymData(): Promise<GymData> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error("The Supabase connection is not configured.");
  }
  const [membersResult, paymentsResult] = await Promise.all([
    supabase.from("gym_members").select("*").order("created_at", { ascending: true }).limit(10000),
    supabase.from("gym_payments").select("*").order("created_at", { ascending: true }).limit(10000),
  ]);
  if (membersResult.error)
    throw new Error(`Could not load members: ${membersResult.error.message}`);
  if (paymentsResult.error)
    throw new Error(`Could not load payments: ${paymentsResult.error.message}`);
  const memberRows = Array.isArray(membersResult.data) ? membersResult.data : [];
  const paymentRows = Array.isArray(paymentsResult.data) ? paymentsResult.data : [];
  return {
    members: memberRows
      .map((row) => toMember(row as MemberRow))
      .filter((member): member is GymMember => member !== null),
    payments: paymentRows
      .map((row) => toPayment(row as PaymentRow))
      .filter((payment): payment is GymPayment => payment !== null),
  };
}

function memberToRow(member: GymMember) {
  return {
    id: member.id,
    name: member.name,
    phone: member.phone,
    plan: member.plan,
    plan_months: member.planMonths,
    plan_fee: member.planFee,
    start_date: member.startDate,
    end_date: member.endDate,
    amount_paid: member.amountPaid,
    balance_due: member.balanceDue,
  };
}

function paymentToRow(payment: GymPayment) {
  return {
    payment_id: payment.paymentId,
    member_id: payment.memberId,
    member_name: payment.memberName,
    plan: payment.plan,
    mode: payment.mode,
    amount: payment.amount,
    date: payment.date,
  };
}

export async function saveNewMember(member: GymMember, payment: GymPayment | null): Promise<void> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error("The Supabase connection is not configured.");
  }
  const { error } = await supabase.from("gym_members").insert(memberToRow(member));
  if (error) throw new Error(`Could not save the member: ${error.message}`);
  if (payment) {
    const { error: paymentError } = await supabase
      .from("gym_payments")
      .insert(paymentToRow(payment));
    if (paymentError)
      throw new Error(
        `Member saved, but the payment could not be recorded: ${paymentError.message}`,
      );
  }
}

export async function savePayment(member: GymMember, payment: GymPayment): Promise<void> {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error("The Supabase connection is not configured.");
  }
  const { error } = await supabase
    .from("gym_members")
    .update(memberToRow(member))
    .eq("id", member.id);
  if (error) throw new Error(`Could not update the member: ${error.message}`);
  const { error: paymentError } = await supabase.from("gym_payments").insert(paymentToRow(payment));
  if (paymentError) throw new Error(`Could not save the payment: ${paymentError.message}`);
}
