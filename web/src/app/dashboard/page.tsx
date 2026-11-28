import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { dataBackend } from "@/lib/backend";
import { authService, ticketRepository } from "@/lib/data/server";
import { signOut } from "../login/actions";
import { Dashboard } from "./dashboard";

export const metadata: Metadata = { title: "Табло", robots: { index: false } };

export default async function DashboardPage() {
  const auth = await authService();
  const staff = await auth.currentStaff();

  if (!staff) {
    if (!(await auth.isSignedIn())) redirect("/login");
    // Signed in, but not in support_staff: RLS would show 0 rows anyway.
    return (
      <main className="mx-auto max-w-md flex-1 px-4 py-16 text-center">
        <h1 className="text-xl font-semibold">Нямате достъп до таблото</h1>
        <p className="mt-2 text-muted">Акаунтът ви не е одобрен като служител. Свържете се с администратор.</p>
        <form action={signOut} className="mt-6">
          <button className="btn-secondary">Изход</button>
        </form>
      </main>
    );
  }

  const tickets = await (await ticketRepository()).listForDashboard();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">HomeTech</p>
            <h1 className="text-lg font-semibold">Табло на поддръжката</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">
              {staff.fullName || staff.email} · {staff.role === "manager" ? "мениджър" : "служител"}
            </span>
            <form action={signOut}>
              <button className="btn-secondary">Изход</button>
            </form>
          </div>
        </div>
      </header>
      <Dashboard initialTickets={tickets} realtime={dataBackend() === "postgres" ? "sse" : "supabase"} />
    </div>
  );
}
