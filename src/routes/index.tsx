import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  BellRing,
  Check,
  CircleAlert,
  CircleCheck,
  Clock3,
  CreditCard,
  IndianRupee,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Sun,
  UsersRound,
  WalletCards,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useId, type FormEvent, type ReactNode } from "react";
import { z } from "zod";

import {
  addDays,
  addPlanMonths,
  createDemoData,
  dateInIndia,
  formatDate,
  formatINR,
  getIndiaToday,
  getMembershipStatus,
  getRenewalStartDate,
  makeCashPaymentId,
  normalizePhone,
  needsFollowUp,
  PAYMENT_MODES,
  PLAN_OPTIONS,
  type GymData,
  type GymMember,
  type GymPayment,
} from "@/lib/gymos";
import { loadGymData, saveNewMember, savePayment } from "@/lib/gym-data-store";

const searchSchema = z.object({
  tab: z.string().default("overview").catch("overview"),
  q: z.string().default("").catch(""),
  status: z.string().default("all").catch("all"),
});

type Tab = "overview" | "members" | "payments";
type StatusFilter = "all" | "active" | "expiring" | "expired";
type Theme = "light" | "dark";
type EndpointSet = {
  fetch: string;
  addMember: string;
  recordPayment: string;
  notifications: string;
};
type AddMemberDraft = {
  name: string;
  phone: string;
  planMonths: number;
  startDate: string;
  planFee: string;
  amountPaid: string;
  mode: string;
};
type PaymentDraft = {
  memberId: string;
  action: "renew" | "clear";
  planMonths: number;
  amount: string;
  mode: string;
};
type ToastMessage = { message: string; kind: "success" | "error" } | null;

const EMPTY_ENDPOINTS: EndpointSet = {
  fetch: "",
  addMember: "",
  recordPayment: "",
  notifications: "",
};
const ENDPOINT_STORAGE_KEY = "gymos.webhook-endpoints.v1";
const THEME_STORAGE_KEY = "gymos.theme.v1";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "members", label: "Members" },
  { id: "payments", label: "Payments" },
];
const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "expiring", label: "Expiring soon" },
  { id: "expired", label: "Expired" },
];

function safeStatusFilter(value: string): StatusFilter {
  return STATUS_FILTERS.some((filter) => filter.id === value) ? (value as StatusFilter) : "all";
}

async function postWebhook(url: string, payload: Record<string, unknown>): Promise<boolean> {
  if (!url.trim()) return false;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`The webhook returned ${response.status}.`);
  return true;
}

function getMemberInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
}

function membershipLabel(member: GymMember, today: string): string {
  const status = getMembershipStatus(member, today);
  if (status === "expired") {
    const days = Math.abs(
      Math.round(
        (Date.parse(`${member.endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
      ),
    );
    return `Expired ${days}d ago`;
  }
  if (status === "expiring") {
    const days = Math.round(
      (Date.parse(`${member.endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
    );
    return days === 0 ? "Expires today" : `Expires in ${days}d`;
  }
  return member.balanceDue > 0 ? `Due ${formatINR(member.balanceDue)}` : "Active";
}

function longDate(value: string): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

function makeErrorMessage(error: unknown, fallback: string): string {
  if (
    error instanceof Error &&
    error.message &&
    !error.message.toLowerCase().includes("failed to fetch")
  )
    return error.message;
  return fallback;
}

export const Route = createFileRoute("/")({
  validateSearch: searchSchema,
  component: Index,
  head: () => ({
    meta: [
      { title: "GymOS — Owner Management Console" },
      { name: "description", content: "A calm, clear command center for your gym." },
      { property: "og:title", content: "GymOS — Owner Management Console" },
      { property: "og:description", content: "A calm, clear command center for your gym." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function Index() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab: Tab = TABS.some((item) => item.id === search.tab) ? (search.tab as Tab) : "overview";
  const statusFilter = safeStatusFilter(search.status);
  const [data, setData] = useState<GymData>({ members: [], payments: [] });
  const [today, setToday] = useState("");
  const [endpoints, setEndpoints] = useState<EndpointSet>(EMPTY_ENDPOINTS);
  const [theme, setTheme] = useState<Theme>("light");
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState<ToastMessage>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<EndpointSet>(EMPTY_ENDPOINTS);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [addDraft, setAddDraft] = useState<AddMemberDraft>({
    name: "",
    phone: "",
    planMonths: 1,
    startDate: "",
    planFee: "1500",
    amountPaid: "1500",
    mode: "UPI",
  });
  const [addError, setAddError] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft>({
    memberId: "",
    action: "renew",
    planMonths: 1,
    amount: "1500",
    mode: "UPI",
  });
  const [memberPickerSearch, setMemberPickerSearch] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDemo, setIsDemo] = useState(false);

  useEffect(() => {
    const currentDay = getIndiaToday();
    setToday(currentDay);
    let savedEndpoints = EMPTY_ENDPOINTS;
    try {
      const saved = window.localStorage.getItem(ENDPOINT_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (typeof parsed === "object" && parsed !== null) {
          const record = parsed as Record<string, unknown>;
          savedEndpoints = {
            fetch: typeof record["fetch"] === "string" ? record["fetch"] : "",
            addMember: typeof record["addMember"] === "string" ? record["addMember"] : "",
            recordPayment:
              typeof record["recordPayment"] === "string" ? record["recordPayment"] : "",
            notifications:
              typeof record["notifications"] === "string" ? record["notifications"] : "",
          };
        }
      }
    } catch {
      savedEndpoints = EMPTY_ENDPOINTS;
    }
    setEndpoints(savedEndpoints);
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === "dark") setTheme("dark");
    void (async () => {
      try {
        const stored = await loadGymData();
        setData(stored);
        setIsDemo(false);
        setLoadError("");
      } catch (error) {
        setData(createDemoData());
        setIsDemo(true);
        setLoadError(
          makeErrorMessage(error, "Could not load your data. Showing sample data instead."),
        );
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const demoMode = isDemo;
  const todayKey = today || getIndiaToday();
  const members = data.members;
  const payments = data.payments;
  const activeCount = members.filter(
    (member) => getMembershipStatus(member, todayKey) === "active",
  ).length;
  const expiredCount = members.filter(
    (member) => getMembershipStatus(member, todayKey) === "expired",
  ).length;
  const monthlyRevenue = payments
    .filter((payment) => dateInIndia(payment.date).slice(0, 7) === todayKey.slice(0, 7))
    .reduce((total, payment) => total + payment.amount, 0);
  const todaysRevenue = payments
    .filter((payment) => dateInIndia(payment.date) === todayKey)
    .reduce((total, payment) => total + payment.amount, 0);
  const pendingDues = members.reduce((total, member) => total + member.balanceDue, 0);
  const followUpCount = members.filter((member) => needsFollowUp(member, todayKey)).length;
  const actionQueue = [...members]
    .filter((member) => needsFollowUp(member, todayKey))
    .sort((a, b) => {
      const urgency = (member: GymMember) => {
        const status = getMembershipStatus(member, todayKey);
        return status === "expired" ? 0 : status === "expiring" ? 1 : 2;
      };
      return urgency(a) - urgency(b) || a.name.localeCompare(b.name);
    });
  const visibleMembers = members
    .filter((member) => {
      const query = search.q.trim().toLowerCase();
      const matchesSearch =
        !query ||
        member.name.toLowerCase().includes(query) ||
        member.phone.toLowerCase().includes(query) ||
        member.id.toLowerCase().includes(query);
      const state = getMembershipStatus(member, todayKey);
      return matchesSearch && (statusFilter === "all" || state === statusFilter);
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const visiblePayments = [...payments]
    .filter((payment) => {
      const query = search.q.trim().toLowerCase();
      return (
        !query ||
        payment.paymentId.toLowerCase().includes(query) ||
        payment.memberName.toLowerCase().includes(query) ||
        payment.memberId.toLowerCase().includes(query) ||
        payment.mode.toLowerCase().includes(query)
      );
    })
    .sort((a, b) => dateInIndia(b.date).localeCompare(dateInIndia(a.date)));
  const modeTotals = PAYMENT_MODES.map((mode) => ({
    mode,
    amount: payments
      .filter((payment) => payment.mode.toLowerCase() === mode.toLowerCase())
      .reduce((sum, payment) => sum + payment.amount, 0),
  }));
  const totalCollectedByMode = modeTotals.reduce((sum, entry) => sum + entry.amount, 0);

  function showToast(message: string, kind: "success" | "error" = "success") {
    setToast({ message, kind });
  }

  async function refreshData() {
    setIsSyncing(true);
    setLoadError("");
    try {
      // Give n8n a chance to push fresh data into the database before we read it.
      if (endpoints.fetch.trim()) {
        void fetch(endpoints.fetch, {
          method: "GET",
          headers: { Accept: "application/json" },
        }).catch(() => undefined);
      }
      const stored = await loadGymData();
      setData(stored);
      setIsDemo(false);
      setToday(getIndiaToday());
      showToast("Your dashboard is up to date");
    } catch (error) {
      const message = makeErrorMessage(
        error,
        "Could not load your data. Check your connection and try again.",
      );
      setLoadError(message);
      showToast(message, "error");
    } finally {
      setIsSyncing(false);
    }
  }

  function switchTab(nextTab: Tab) {
    void navigate({ search: (previous) => ({ ...previous, tab: nextTab }) });
  }

  function updateSearch(value: string) {
    void navigate({ search: (previous) => ({ ...previous, q: value }), replace: true });
  }

  function updateStatusFilter(value: StatusFilter) {
    void navigate({ search: (previous) => ({ ...previous, status: value }), replace: true });
  }

  function openSettings() {
    setSettingsDraft(endpoints);
    setSettingsOpen(true);
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = Object.fromEntries(
      Object.entries(settingsDraft).map(([key, value]) => [key, value.trim()]),
    ) as EndpointSet;
    setEndpoints(next);
    window.localStorage.setItem(ENDPOINT_STORAGE_KEY, JSON.stringify(next));
    setSettingsOpen(false);
    setLoadError("");
    showToast("Webhook settings saved.");
    void refreshData();
  }

  function toggleTheme() {
    const nextTheme: Theme = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  }

  function openAddMember() {
    const firstPlan = PLAN_OPTIONS[0];
    setAddDraft({
      name: "",
      phone: "",
      planMonths: firstPlan.months,
      startDate: getIndiaToday(),
      planFee: String(firstPlan.fee),
      amountPaid: String(firstPlan.fee),
      mode: "UPI",
    });
    setAddError("");
    setAddMemberOpen(true);
  }

  async function submitNewMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosenPlan =
      PLAN_OPTIONS.find((plan) => plan.months === addDraft.planMonths) ?? PLAN_OPTIONS[0];
    const planFee = Number(addDraft.planFee);
    const amountPaid = Number(addDraft.amountPaid);
    if (!addDraft.name.trim() || !addDraft.phone.trim() || !addDraft.startDate) {
      setAddError("Please complete the member details before saving.");
      return;
    }
    if (
      !Number.isFinite(planFee) ||
      planFee <= 0 ||
      !Number.isFinite(amountPaid) ||
      amountPaid < 0 ||
      amountPaid > planFee
    ) {
      setAddError("Amount paid must be between ₹0 and the plan fee.");
      return;
    }
    const memberNumber =
      members.reduce((maximum, member) => Math.max(maximum, Number(member.id) || 0), 1000) + 1;
    const member: GymMember = {
      id: String(memberNumber),
      name: addDraft.name.trim(),
      phone: `+${normalizePhone(addDraft.phone)}`,
      plan: chosenPlan.label,
      planMonths: chosenPlan.months,
      planFee,
      startDate: addDraft.startDate,
      endDate: addPlanMonths(addDraft.startDate, chosenPlan.months),
      amountPaid,
      balanceDue: Math.max(0, planFee - amountPaid),
    };
    const payment: GymPayment | null =
      amountPaid > 0
        ? {
            paymentId:
              addDraft.mode === "Cash"
                ? makeCashPaymentId(data.payments.length)
                : `pay_${Date.now().toString(36)}`,
            memberId: member.id,
            memberName: member.name,
            plan: member.plan,
            mode: addDraft.mode,
            amount: amountPaid,
            date: getIndiaToday(),
          }
        : null;
    setIsSubmitting(true);
    setAddError("");
    try {
      await saveNewMember(member, payment);
      const payload = {
        id: member.id,
        name: member.name,
        phone: member.phone,
        plan: member.plan,
        startDate: member.startDate,
        endDate: member.endDate,
        planFee: member.planFee,
        amountPaid: member.amountPaid,
        balanceDue: member.balanceDue,
        mode: addDraft.mode,
      };
      setData((current) => ({
        members: [member, ...current.members],
        payments: payment ? [payment, ...current.payments] : current.payments,
      }));
      setAddMemberOpen(false);
      showToast(`${member.name} was added successfully`);
      if (endpoints.addMember.trim()) {
        try {
          await postWebhook(endpoints.addMember, payload);
        } catch {
          showToast("Member saved, but the Add Member webhook could not be reached.", "error");
        }
      }
      switchTab("members");
    } catch (error) {
      const message = makeErrorMessage(
        error,
        "Could not save the member. Check your connection and try again.",
      );
      setAddError(message);
      showToast(message, "error");
    } finally {
      setIsSubmitting(false);
    }
  }

  function openPayment(member?: GymMember, initialAction?: PaymentDraft["action"]) {
    const selected = member ?? members[0];
    const action = initialAction ?? (selected && selected.balanceDue > 0 ? "clear" : "renew");
    const months = selected?.planMonths ?? PLAN_OPTIONS[0].months;
    const plan = PLAN_OPTIONS.find((option) => option.months === months) ?? PLAN_OPTIONS[0];
    setPaymentDraft({
      memberId: selected?.id ?? "",
      action,
      planMonths: plan.months,
      amount: selected
        ? String(action === "clear" ? selected.balanceDue : plan.fee)
        : String(plan.fee),
      mode: "UPI",
    });
    setMemberPickerSearch("");
    setPaymentError("");
    setPaymentOpen(true);
  }

  function updatePaymentAction(action: PaymentDraft["action"]) {
    const selected = members.find((member) => member.id === paymentDraft.memberId);
    const plan =
      PLAN_OPTIONS.find((option) => option.months === paymentDraft.planMonths) ?? PLAN_OPTIONS[0];
    setPaymentDraft((current) => ({
      ...current,
      action,
      amount: action === "clear" ? String(selected?.balanceDue ?? 0) : String(plan.fee),
    }));
    setPaymentError("");
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const member = members.find((item) => item.id === paymentDraft.memberId);
    const amount = Number(paymentDraft.amount);
    const selectedPlan =
      PLAN_OPTIONS.find((plan) => plan.months === paymentDraft.planMonths) ?? PLAN_OPTIONS[0];
    if (!member) {
      setPaymentError("Choose a member to continue.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentError("Enter an amount greater than ₹0.");
      return;
    }
    if (paymentDraft.action === "clear" && amount > member.balanceDue) {
      setPaymentError("The payment cannot be greater than this member’s pending dues.");
      return;
    }
    if (paymentDraft.action === "renew" && amount > selectedPlan.fee) {
      setPaymentError("Amount paid cannot be greater than the selected plan fee.");
      return;
    }
    const startDate =
      paymentDraft.action === "renew"
        ? getRenewalStartDate(member.endDate, todayKey)
        : member.startDate;
    const endDate =
      paymentDraft.action === "renew"
        ? addPlanMonths(startDate, selectedPlan.months)
        : member.endDate;
    const updatedMember: GymMember =
      paymentDraft.action === "renew"
        ? {
            ...member,
            plan: selectedPlan.label,
            planMonths: selectedPlan.months,
            planFee: selectedPlan.fee,
            startDate,
            endDate,
            amountPaid: member.amountPaid + amount,
            balanceDue: member.balanceDue + Math.max(0, selectedPlan.fee - amount),
          }
        : {
            ...member,
            amountPaid: member.amountPaid + amount,
            balanceDue: Math.max(0, member.balanceDue - amount),
          };
    const payment: GymPayment = {
      paymentId:
        paymentDraft.mode === "Cash"
          ? makeCashPaymentId(data.payments.length)
          : `pay_${Date.now().toString(36)}`,
      memberId: member.id,
      memberName: member.name,
      plan: paymentDraft.action === "renew" ? selectedPlan.label : member.plan,
      mode: paymentDraft.mode,
      amount,
      date: todayKey,
    };
    setIsSubmitting(true);
    setPaymentError("");
    try {
      await savePayment(updatedMember, payment);
      const payload = {
        memberId: member.id,
        memberName: member.name,
        phone: member.phone,
        action: paymentDraft.action,
        plan: paymentDraft.action === "renew" ? selectedPlan.label : member.plan,
        planMonths: paymentDraft.action === "renew" ? selectedPlan.months : member.planMonths,
        amount,
        mode: paymentDraft.mode,
        startDate: updatedMember.startDate,
        endDate: updatedMember.endDate,
        balanceDue: updatedMember.balanceDue,
      };
      setData((current) => ({
        members: current.members.map((item) => (item.id === member.id ? updatedMember : item)),
        payments: [payment, ...current.payments],
      }));
      setPaymentOpen(false);
      showToast(`Payment recorded for ${member.name}`);
      if (endpoints.recordPayment.trim()) {
        try {
          await postWebhook(endpoints.recordPayment, payload);
        } catch {
          showToast("Payment saved, but the payment webhook could not be reached.", "error");
        }
      }
    } catch (error) {
      const message = makeErrorMessage(
        error,
        "Could not save the payment. Check your connection and try again.",
      );
      setPaymentError(message);
      showToast(message, "error");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function sendReminder(member: GymMember, channel: "whatsapp" | "telegram") {
    const message = `Hi ${member.name}, friendly reminder from the gym that your membership is due for attention. Please contact us when convenient.`;
    try {
      const sentLive = await postWebhook(endpoints.notifications, {
        toPhone: normalizePhone(member.phone),
        memberName: member.name,
        channel,
        message,
      });
      showToast(
        sentLive
          ? `${channel === "whatsapp" ? "WhatsApp" : "Telegram"} reminder sent to ${member.name}`
          : "Demo Mode: Action simulated locally",
      );
    } catch (error) {
      showToast(
        makeErrorMessage(
          error,
          "Could not reach the reminder webhook. Check its URL and CORS settings.",
        ),
        "error",
      );
    }
  }

  function handleMemberSearch(value: string) {
    updateSearch(value);
  }

  const memberMatches = members.filter((member) => {
    const query = memberPickerSearch.trim().toLowerCase();
    return (
      !query ||
      member.name.toLowerCase().includes(query) ||
      member.id.toLowerCase().includes(query) ||
      member.phone.toLowerCase().includes(query)
    );
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3 sm:px-7">
          <Link
            to="/"
            search={{ tab: "overview", q: "", status: "all" }}
            className="flex shrink-0 items-center gap-2.5"
            aria-label="GymOS home"
          >
            <BrandMark />
            <span className="text-[1.05rem] font-semibold tracking-tight">GymOS</span>
            {demoMode && (
              <span className="inline-flex rounded-full border border-border bg-muted px-2 py-1 text-[0.65rem] font-medium text-muted-foreground">
                Demo Mode
              </span>
            )}
          </Link>

          <nav
            className="order-3 flex w-full items-center gap-1 rounded-xl bg-muted/70 p-1 sm:order-none sm:w-auto"
            role="tablist"
            aria-label="Main navigation"
          >
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => switchTab(item.id)}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${tab === item.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              aria-label="Sync dashboard"
              title="Sync dashboard"
              onClick={() => void refreshData()}
              disabled={isSyncing}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
            >
              <RefreshCw
                className={`size-4 ${isSyncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              onClick={toggleTheme}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {theme === "light" ? (
                <Moon className="size-4" aria-hidden="true" />
              ) : (
                <Sun className="size-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label="Webhook settings"
              title="Webhook settings"
              onClick={openSettings}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Settings2 className="size-4" aria-hidden="true" />
            </button>
            <div className="hidden h-6 w-px bg-border sm:block" />
            <button
              type="button"
              aria-label="Record payment"
              onClick={() => openPayment()}
              disabled={members.length === 0}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              <CreditCard className="size-4" aria-hidden="true" />
              <span className="hidden md:inline">Record payment</span>
            </button>
            <button
              type="button"
              aria-label="Add member"
              onClick={openAddMember}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Add member</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-12 pt-7 sm:px-7 sm:pt-9">
        {tab === "overview" && (
          <>
            <PageHeading
              title="Your gym at a glance"
              subtitle={today ? longDate(today) : "Your membership and collection snapshot"}
              action={
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground">
                  <span
                    className={`size-1.5 rounded-full ${demoMode ? "bg-warning" : "bg-success"}`}
                  />
                  {demoMode ? "Sample data" : "Connected"}
                </span>
              }
            />

            {loadError && <ErrorBanner message={loadError} onRetry={() => void refreshData()} />}

            <section
              aria-label="Gym summary"
              className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
            >
              <StatCard
                icon={<UsersRound className="size-[18px]" />}
                label="Total members"
                value={isLoading ? "—" : String(members.length)}
                foot={
                  <>
                    <span className="text-success">{activeCount} active</span>
                    <span className="mx-2 text-border">·</span>
                    <span className="text-muted-foreground">{expiredCount} expired</span>
                  </>
                }
              />
              <StatCard
                icon={<IndianRupee className="size-[18px]" />}
                label="This month’s revenue"
                value={isLoading ? "—" : formatINR(monthlyRevenue)}
                foot={
                  <>
                    <span className="text-muted-foreground">Today</span>
                    <span className="ml-1 font-medium text-foreground tabular-nums">
                      {isLoading ? "—" : formatINR(todaysRevenue)}
                    </span>
                  </>
                }
              />
              <StatCard
                icon={<WalletCards className="size-[18px]" />}
                label="Pending dues"
                value={isLoading ? "—" : formatINR(pendingDues)}
                foot={
                  <span className="text-muted-foreground">
                    Across {members.filter((member) => member.balanceDue > 0).length} members
                  </span>
                }
              />
              <StatCard
                icon={<BellRing className="size-[18px]" />}
                label="Needs follow-up"
                value={isLoading ? "—" : String(followUpCount)}
                foot={
                  <span className="text-muted-foreground">Expired, expiring, or with dues</span>
                }
              />
            </section>

            <section className="mt-5 grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(17rem,0.9fr)]">
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight">Needs attention</h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      A short list of memberships and balances to review.
                    </p>
                  </div>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    {actionQueue.length}
                  </span>
                </div>
                {isLoading ? (
                  <LoadingRows />
                ) : actionQueue.length === 0 ? (
                  <div className="flex flex-col items-center px-6 py-12 text-center">
                    <CircleCheck className="size-8 text-success" aria-hidden="true" />
                    <p className="mt-3 text-sm font-medium">You’re all caught up</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      No memberships or balances need attention today.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {actionQueue.map((member) => (
                      <AttentionRow
                        key={member.id}
                        member={member}
                        today={todayKey}
                        onPay={() => openPayment(member)}
                        onWhatsApp={() => void sendReminder(member, "whatsapp")}
                        onTelegram={() => void sendReminder(member, "telegram")}
                      />
                    ))}
                  </div>
                )}
              </div>

              <section
                className="rounded-2xl border border-border bg-card p-5 sm:p-6"
                aria-labelledby="collection-title"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="collection-title" className="text-base font-semibold tracking-tight">
                      Collection by mode
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Across all recorded payments
                    </p>
                  </div>
                  <span className="inline-flex size-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                    <Activity className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-6 space-y-5">
                  {modeTotals.map(({ mode, amount }) => {
                    const width =
                      totalCollectedByMode > 0
                        ? Math.max(2, (amount / totalCollectedByMode) * 100)
                        : 0;
                    return (
                      <div key={mode}>
                        <div className="mb-2 flex items-center justify-between gap-4 text-sm">
                          <span className="text-muted-foreground">{mode}</span>
                          <span className="font-medium text-foreground tabular-nums">
                            {formatINR(amount)}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-[width]"
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-sm">
                  <span className="font-medium">Total collected</span>
                  <span className="font-semibold tabular-nums">
                    {formatINR(totalCollectedByMode)}
                  </span>
                </div>
              </section>
            </section>
          </>
        )}

        {tab === "members" && (
          <>
            <PageHeading
              title="Members"
              subtitle={`${members.length} members in your gym`}
              action={
                <button
                  type="button"
                  onClick={openAddMember}
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Add member
                </button>
              }
            />
            {loadError && <ErrorBanner message={loadError} onRetry={() => void refreshData()} />}
            <section className="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    aria-label="Search members"
                    value={search.q}
                    onChange={(event) => handleMemberSearch(event.target.value)}
                    placeholder="Search name, phone, or ID"
                    className="form-control pl-9"
                  />
                </div>
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  aria-label="Filter members by status"
                >
                  {STATUS_FILTERS.map((filter) => (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={statusFilter === filter.id}
                      onClick={() => updateStatusFilter(filter.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${statusFilter === filter.id ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground"}`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="table-shell">
                <table className="gym-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Member</th>
                      <th>Plan</th>
                      <th>Start date</th>
                      <th>Expiry date</th>
                      <th>Balance due</th>
                      <th>Status</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleMembers.map((member) => (
                      <tr key={member.id}>
                        <td className="font-medium text-muted-foreground">#{member.id}</td>
                        <td>
                          <div className="flex items-center gap-3">
                            <Avatar name={member.name} />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{member.name}</div>
                              <div className="mt-0.5 text-xs text-muted-foreground">
                                {member.phone}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="font-medium">{member.plan}</span>
                        </td>
                        <td className="whitespace-nowrap text-muted-foreground">
                          {formatDate(member.startDate)}
                        </td>
                        <td className="whitespace-nowrap text-muted-foreground">
                          {formatDate(member.endDate)}
                        </td>
                        <td
                          className={`tabular-nums ${member.balanceDue > 0 ? "font-medium text-warning" : "text-muted-foreground"}`}
                        >
                          {formatINR(member.balanceDue)}
                        </td>
                        <td>
                          <StatusBadge member={member} today={todayKey} />
                        </td>
                        <td>
                          <CompactActions
                            member={member}
                            onPay={() => openPayment(member)}
                            onWhatsApp={() => void sendReminder(member, "whatsapp")}
                            onTelegram={() => void sendReminder(member, "telegram")}
                          />
                        </td>
                      </tr>
                    ))}
                    {!isLoading && visibleMembers.length === 0 && (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-6 py-12 text-center text-sm text-muted-foreground"
                        >
                          No members match this search and status.
                        </td>
                      </tr>
                    )}
                    {isLoading && (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-6 py-12 text-center text-sm text-muted-foreground"
                        >
                          Loading members…
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-border px-5 py-3 text-xs text-muted-foreground">
                <span>
                  Showing {visibleMembers.length} of {members.length} members
                </span>
                <span className="hidden sm:inline">Amounts shown in Indian rupees</span>
              </div>
            </section>
          </>
        )}

        {tab === "payments" && (
          <>
            <PageHeading
              title="Payments"
              subtitle={`${payments.length} recorded transactions`}
              action={
                <button
                  type="button"
                  onClick={() => openPayment()}
                  disabled={members.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
                >
                  <CreditCard className="size-4" aria-hidden="true" />
                  Record payment
                </button>
              }
            />
            {loadError && <ErrorBanner message={loadError} onRetry={() => void refreshData()} />}
            <section className="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
              <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div>
                  <h2 className="font-semibold">Payment ledger</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Newest transactions first · Dates shown in IST
                  </p>
                </div>
                <div className="relative w-full sm:max-w-sm">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    aria-label="Search payments"
                    value={search.q}
                    onChange={(event) => handleMemberSearch(event.target.value)}
                    placeholder="Search member, ID, or mode"
                    className="form-control pl-9"
                  />
                </div>
              </div>
              <div className="table-shell">
                <table className="gym-table">
                  <thead>
                    <tr>
                      <th>Payment ID</th>
                      <th>Date (IST)</th>
                      <th>Member</th>
                      <th>Plan</th>
                      <th>Mode</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePayments.map((payment) => (
                      <tr key={`${payment.paymentId}-${payment.date}-${payment.memberId}`}>
                        <td className="font-medium">{payment.paymentId}</td>
                        <td className="whitespace-nowrap text-muted-foreground">
                          {formatDate(payment.date)}
                        </td>
                        <td>
                          <div className="font-medium">{payment.memberName}</div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            #{payment.memberId}
                          </div>
                        </td>
                        <td className="text-muted-foreground">{payment.plan}</td>
                        <td>
                          <PaymentModeBadge mode={payment.mode} />
                        </td>
                        <td className="text-right font-medium tabular-nums">
                          {formatINR(payment.amount)}
                        </td>
                      </tr>
                    ))}
                    {!isLoading && visiblePayments.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-6 py-12 text-center text-sm text-muted-foreground"
                        >
                          No payments match this search.
                        </td>
                      </tr>
                    )}
                    {isLoading && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-6 py-12 text-center text-sm text-muted-foreground"
                        >
                          Loading payments…
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
                <span>
                  Showing {visiblePayments.length} of {payments.length} payments
                </span>
                <span className="tabular-nums">
                  {formatINR(payments.reduce((sum, payment) => sum + payment.amount, 0))} collected
                </span>
              </div>
            </section>
          </>
        )}
      </main>

      <DialogFrame
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Webhook settings"
        description="Forward your gym's data to n8n workflows. Leave any URL empty to skip that action."
        className="settings-drawer"
      >
        <form onSubmit={saveSettings} className="mt-6 space-y-5">
          <EndpointField
            label="Fetch Data webhook"
            method="GET"
            value={settingsDraft.fetch}
            onChange={(value) => setSettingsDraft((current) => ({ ...current, fetch: value }))}
            placeholder="https://your-n8n-host/webhook/gym-data"
            contract={
              'Response: { "members": [{ "id": "1001", "name": "Rahul Sharma", "phone": "+919728230509", "plan": "1-Month Plan", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "amountPaid": 1500, "balanceDue": 0, "status": "Active" }], "payments": [{ "paymentId": "pay_R7mN4kP9", "memberId": "1001", "memberName": "Rahul Sharma", "plan": "1-Month Plan", "mode": "UPI", "amount": 1500, "date": "YYYY-MM-DD" }] }'
            }
          />
          <EndpointField
            label="Add Member webhook"
            method="POST"
            value={settingsDraft.addMember}
            onChange={(value) => setSettingsDraft((current) => ({ ...current, addMember: value }))}
            placeholder="https://your-n8n-host/webhook/new-member"
            contract={
              'Request: { "id": "1009", "name": "Rahul Sharma", "phone": "+919728230509", "plan": "1-Month Plan", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "planFee": 1500, "amountPaid": 1500, "balanceDue": 0, "mode": "UPI" }'
            }
          />
          <EndpointField
            label="Payment / Ledger webhook"
            method="POST"
            value={settingsDraft.recordPayment}
            onChange={(value) =>
              setSettingsDraft((current) => ({ ...current, recordPayment: value }))
            }
            placeholder="https://your-n8n-host/webhook/payment"
            contract={
              'Request: { "memberId": "1001", "memberName": "Rahul Sharma", "phone": "+919728230509", "action": "renew", "plan": "1-Month Plan", "planMonths": 1, "amount": 1500, "mode": "UPI", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "balanceDue": 0 }'
            }
          />
          <EndpointField
            label="Notification webhook"
            method="POST"
            value={settingsDraft.notifications}
            onChange={(value) =>
              setSettingsDraft((current) => ({ ...current, notifications: value }))
            }
            placeholder="https://your-n8n-host/webhook/reminder"
            contract={
              'Request: { "toPhone": "919728230509", "memberName": "Rahul Sharma", "channel": "whatsapp", "message": "Hi Rahul Sharma, friendly reminder from the gym..." }'
            }
          />
          <div className="rounded-xl bg-muted/70 p-3.5 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Your data lives in Supabase</p>
            <p className="mt-1.5">
              Members and payments are stored in your connected database. These webhook URLs let
              your n8n workflows react to dashboard actions — reminders, new members, and payments.
              Leave a URL empty to skip that automation.
            </p>
          </div>
          <div className="sticky bottom-0 flex gap-2 border-t border-border bg-card pt-4">
            <button
              type="button"
              onClick={() => {
                setSettingsDraft(EMPTY_ENDPOINTS);
              }}
              className="rounded-lg border border-border px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted"
            >
              Clear all
            </button>
            <button
              type="submit"
              className="ml-auto rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Save settings
            </button>
          </div>
        </form>
      </DialogFrame>

      <DialogFrame
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title="Add a member"
        description="Create a membership and record the first payment."
      >
        <form onSubmit={(event) => void submitNewMember(event)} className="mt-6 space-y-4">
          <FormField label="Full name">
            <input
              autoFocus
              required
              value={addDraft.name}
              onChange={(event) =>
                setAddDraft((current) => ({ ...current, name: event.target.value }))
              }
              placeholder="e.g. Rahul Sharma"
              className="form-control"
            />
          </FormField>
          <FormField label="Phone number">
            <div className="flex items-center rounded-[0.65rem] border border-border bg-background focus-within:ring-2 focus-within:ring-ring/40">
              <span className="shrink-0 border-r border-border px-3 text-sm text-muted-foreground">
                +91
              </span>
              <input
                required
                inputMode="tel"
                pattern="[0-9 ]{8,14}"
                value={addDraft.phone}
                onChange={(event) =>
                  setAddDraft((current) => ({ ...current, phone: event.target.value }))
                }
                placeholder="97282 30509"
                className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2.5 text-sm outline-hidden"
              />
            </div>
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Membership plan">
              <select
                value={addDraft.planMonths}
                onChange={(event) => {
                  const selected =
                    PLAN_OPTIONS.find((plan) => plan.months === Number(event.target.value)) ??
                    PLAN_OPTIONS[0];
                  setAddDraft((current) => ({
                    ...current,
                    planMonths: selected.months,
                    planFee: String(selected.fee),
                    amountPaid: String(selected.fee),
                  }));
                }}
                className="form-control"
              >
                {PLAN_OPTIONS.map((plan) => (
                  <option key={plan.months} value={plan.months}>
                    {plan.label} · {formatINR(plan.fee)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Start date">
              <input
                type="date"
                required
                value={addDraft.startDate}
                onChange={(event) =>
                  setAddDraft((current) => ({ ...current, startDate: event.target.value }))
                }
                className="form-control"
              />
            </FormField>
            <FormField label="Total plan fee (₹)">
              <input
                type="number"
                min="1"
                step="1"
                required
                value={addDraft.planFee}
                onChange={(event) =>
                  setAddDraft((current) => ({ ...current, planFee: event.target.value }))
                }
                className="form-control tabular-nums"
              />
            </FormField>
            <FormField label="Amount paid now (₹)">
              <input
                type="number"
                min="0"
                step="1"
                required
                value={addDraft.amountPaid}
                onChange={(event) =>
                  setAddDraft((current) => ({ ...current, amountPaid: event.target.value }))
                }
                className="form-control tabular-nums"
              />
            </FormField>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-muted/70 px-4 py-3 text-sm">
            <span className="text-muted-foreground">Balance due</span>
            <span className="font-semibold tabular-nums">
              {formatINR(
                Math.max(0, Number(addDraft.planFee || 0) - Number(addDraft.amountPaid || 0)),
              )}
            </span>
          </div>
          <FormField label="Payment mode">
            <select
              value={addDraft.mode}
              onChange={(event) =>
                setAddDraft((current) => ({ ...current, mode: event.target.value }))
              }
              className="form-control"
            >
              {PAYMENT_MODES.map((mode) => (
                <option key={mode}>{mode}</option>
              ))}
            </select>
          </FormField>
          {addError && <FormError message={addError} />}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setAddMemberOpen(false)}
              className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {isSubmitting ? (
                <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-4" aria-hidden="true" />
              )}
              Add member
            </button>
          </div>
        </form>
      </DialogFrame>

      <DialogFrame
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        title="Record a payment"
        description="Renew a plan or clear a member’s pending balance."
      >
        <form onSubmit={(event) => void submitPayment(event)} className="mt-6 space-y-4">
          <FormField label="Find a member">
            <input
              value={memberPickerSearch}
              onChange={(event) => setMemberPickerSearch(event.target.value)}
              placeholder="Search by name, phone, or ID"
              className="form-control"
            />
          </FormField>
          <FormField label="Member">
            <select
              required
              value={paymentDraft.memberId}
              onChange={(event) => {
                const member = members.find((item) => item.id === event.target.value);
                const action = member && member.balanceDue > 0 ? "clear" : paymentDraft.action;
                const plan =
                  PLAN_OPTIONS.find(
                    (option) => option.months === (member?.planMonths ?? paymentDraft.planMonths),
                  ) ?? PLAN_OPTIONS[0];
                setPaymentDraft((current) => ({
                  ...current,
                  memberId: event.target.value,
                  action,
                  planMonths: plan.months,
                  amount: String(action === "clear" ? (member?.balanceDue ?? 0) : plan.fee),
                }));
              }}
              className="form-control"
            >
              <option value="" disabled>
                Select a member
              </option>
              {memberMatches.map((member) => (
                <option key={member.id} value={member.id}>
                  #{member.id} · {member.name} · {member.phone}
                </option>
              ))}
            </select>
          </FormField>
          <div
            className="grid grid-cols-2 gap-2 rounded-xl bg-muted/70 p-1.5"
            role="group"
            aria-label="Payment action"
          >
            <button
              type="button"
              aria-pressed={paymentDraft.action === "renew"}
              onClick={() => updatePaymentAction("renew")}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${paymentDraft.action === "renew" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              Renew plan
            </button>
            <button
              type="button"
              aria-pressed={paymentDraft.action === "clear"}
              onClick={() => updatePaymentAction("clear")}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${paymentDraft.action === "clear" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              Clear pending balance
            </button>
          </div>
          {paymentDraft.action === "renew" && (
            <FormField label="New membership plan">
              <select
                value={paymentDraft.planMonths}
                onChange={(event) => {
                  const selected =
                    PLAN_OPTIONS.find((option) => option.months === Number(event.target.value)) ??
                    PLAN_OPTIONS[0];
                  setPaymentDraft((current) => ({
                    ...current,
                    planMonths: selected.months,
                    amount: String(selected.fee),
                  }));
                }}
                className="form-control"
              >
                {PLAN_OPTIONS.map((plan) => (
                  <option key={plan.months} value={plan.months}>
                    {plan.label} · {formatINR(plan.fee)}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          {paymentDraft.action === "renew" &&
            (() => {
              const member = members.find((item) => item.id === paymentDraft.memberId);
              const renewalStart = member
                ? getRenewalStartDate(member.endDate, todayKey)
                : todayKey;
              return (
                <p className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
                  New plan starts {formatDate(renewalStart)}
                  {member && member.endDate >= todayKey
                    ? " · remaining days preserved"
                    : " · starts today"}
                </p>
              );
            })()}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Amount paid (₹)">
              <input
                type="number"
                min="1"
                step="1"
                required
                value={paymentDraft.amount}
                onChange={(event) =>
                  setPaymentDraft((current) => ({ ...current, amount: event.target.value }))
                }
                className="form-control tabular-nums"
              />
            </FormField>
            <FormField label="Payment mode">
              <select
                value={paymentDraft.mode}
                onChange={(event) =>
                  setPaymentDraft((current) => ({ ...current, mode: event.target.value }))
                }
                className="form-control"
              >
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode}>{mode}</option>
                ))}
              </select>
            </FormField>
          </div>
          {paymentError && <FormError message={paymentError} />}
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setPaymentOpen(false)}
              className="rounded-lg border border-border px-4 py-2.5 text-sm font-medium hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || members.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
            >
              {isSubmitting ? (
                <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-4" aria-hidden="true" />
              )}
              Save payment
            </button>
          </div>
        </form>
      </DialogFrame>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-[70] flex max-w-[calc(100vw-2.5rem)] items-start gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm shadow-lg ${toast.kind === "error" ? "text-destructive" : "text-foreground"}`}
        >
          <span
            className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full ${toast.kind === "error" ? "bg-destructive-soft" : "bg-success-soft"}`}
          >
            {toast.kind === "error" ? (
              <CircleAlert className="size-3.5" aria-hidden="true" />
            ) : (
              <Check className="size-3.5 text-success" aria-hidden="true" />
            )}
          </span>
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="ml-2 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

function BrandMark() {
  return (
    <span className="inline-flex size-8 items-center justify-center rounded-[0.7rem] bg-primary text-primary-foreground">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M8 5v14m8-14v14M4 8v8m16-8v8M8 12h8"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

function PageHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[1.65rem] font-semibold tracking-tight sm:text-[1.85rem]">{title}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  foot,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  foot: ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          {icon}
        </span>
      </div>
      <div className="mt-4 truncate text-[1.7rem] font-semibold tracking-tight tabular-nums sm:text-[1.9rem]">
        {value}
      </div>
      <div className="mt-2 text-xs">{foot}</div>
    </article>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground"
    >
      {getMemberInitials(name)}
    </span>
  );
}

function StatusBadge({ member, today }: { member: GymMember; today: string }) {
  const status = getMembershipStatus(member, today);
  const text =
    status === "active" && member.balanceDue > 0
      ? "Due"
      : status === "expiring"
        ? "Expiring soon"
        : status.charAt(0).toUpperCase() + status.slice(1);
  return <span className={`membership-badge is-${status}`}>{text}</span>;
}

function AttentionRow({
  member,
  today,
  onPay,
  onWhatsApp,
  onTelegram,
}: {
  member: GymMember;
  today: string;
  onPay: () => void;
  onWhatsApp: () => void;
  onTelegram: () => void;
}) {
  const status = getMembershipStatus(member, today);
  return (
    <article className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={member.name} />
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-sm font-medium">{member.name}</span>
            <span className="text-[0.68rem] text-muted-foreground">#{member.id}</span>
          </div>
          <p className="mt-1 truncate text-xs text-muted-foreground">{member.phone}</p>
          <div className="mt-2">
            <span className={`membership-badge is-${status}`}>
              {membershipLabel(member, today)}
            </span>
          </div>
        </div>
      </div>
      <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={onPay}
          className="whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-2 text-xs font-medium hover:bg-muted"
        >
          Pay / Renew
        </button>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onWhatsApp}
            aria-label={`Send WhatsApp reminder to ${member.name}`}
            title="WhatsApp reminder"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <MessageDots />
          </button>
          <button
            type="button"
            onClick={onTelegram}
            aria-label={`Send Telegram reminder to ${member.name}`}
            title="Telegram reminder"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Send className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

function MessageDots() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20.5 11.6a7.9 7.9 0 0 1-8 7.8 8.7 8.7 0 0 1-3.5-.7L4 20l1.3-3.7a7.6 7.6 0 0 1-.8-3.4 8 8 0 0 1 16-.1v-1.2Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="12" r=".8" fill="currentColor" />
      <circle cx="12.5" cy="12" r=".8" fill="currentColor" />
      <circle cx="16" cy="12" r=".8" fill="currentColor" />
    </svg>
  );
}

function CompactActions({
  member,
  onPay,
  onWhatsApp,
  onTelegram,
}: {
  member: GymMember;
  onPay: () => void;
  onWhatsApp: () => void;
  onTelegram: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      <button
        type="button"
        onClick={onPay}
        className="whitespace-nowrap rounded-md border border-border px-2 py-1.5 text-[0.7rem] font-medium hover:bg-muted"
      >
        Pay / Renew
      </button>
      <button
        type="button"
        onClick={onWhatsApp}
        aria-label={`Send WhatsApp reminder to ${member.name}`}
        title="WhatsApp reminder"
        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <MessageDots />
      </button>
      <button
        type="button"
        onClick={onTelegram}
        aria-label={`Send Telegram reminder to ${member.name}`}
        title="Telegram reminder"
        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <Send className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

function PaymentModeBadge({ mode }: { mode: string }) {
  const className =
    mode.toLowerCase() === "cash"
      ? "bg-warning-soft text-warning"
      : mode.toLowerCase() === "upi"
        ? "bg-success-soft text-success"
        : "bg-muted text-muted-foreground";
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${className}`}>
      {mode}
    </span>
  );
}

function LoadingRows() {
  return (
    <div className="divide-y divide-border" aria-label="Loading follow-ups">
      <div className="px-5 py-5 text-sm text-muted-foreground">Loading your members…</div>
    </div>
  );
}

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm"
    >
      <span className="inline-flex items-center gap-2 text-destructive">
        <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
        {message}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="rounded-md px-2 py-1 font-medium text-destructive hover:bg-destructive/10"
      >
        Try again
      </button>
    </div>
  );
}

function DialogFrame({
  open,
  onClose,
  title,
  description,
  children,
  className = "",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`gym-dialog ${className}`}
    >
      <div className="dialog-content">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold tracking-tight">
              {title}
            </h2>
            <p id={descriptionId} className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {description}
            </p>
          </div>
          <button
            type="button"
            aria-label={`Close ${title}`}
            onClick={onClose}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

function FormError({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}

function EndpointField({
  label,
  method,
  value,
  onChange,
  placeholder,
  contract,
}: {
  label: string;
  method: "GET" | "POST";
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  contract: string;
}) {
  const inputId = useId();
  return (
    <div className="space-y-2">
      <label
        htmlFor={inputId}
        className="flex items-center justify-between gap-3 text-sm font-medium"
      >
        <span>{label}</span>
        <span className="rounded-md bg-muted px-1.5 py-0.5 text-[0.65rem] font-semibold text-muted-foreground">
          {method}
        </span>
      </label>
      <input
        id={inputId}
        type="url"
        inputMode="url"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-describedby={`${inputId}-contract`}
        className="form-control text-sm"
      />
      <p
        id={`${inputId}-contract`}
        className="break-words text-[0.7rem] leading-relaxed text-muted-foreground"
      >
        Expected: <code className="whitespace-normal">{contract}</code>
      </p>
    </div>
  );
}
