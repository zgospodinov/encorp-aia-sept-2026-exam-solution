import Link from "next/link";
import { TicketForm } from "@/components/ticket-form";

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:py-12">
      <header className="mb-6">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand">HomeTech</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">Как можем да помогнем?</h1>
        <p className="mt-2 text-muted">
          Опишете проблема си и посочете номера на поръчката. Отговаряме до 1 работен ден
          (пон–пет, 09:00–18:00).
        </p>
      </header>

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <TicketForm />
      </section>

      <footer className="mt-8 text-center text-sm text-muted">
        <Link href="/login" className="hover:underline">
          Вход за служители
        </Link>
      </footer>
    </main>
  );
}
