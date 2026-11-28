import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Вход за служители", robots: { index: false } };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-brand">HomeTech</p>
      <h1 className="mt-1 mb-6 text-2xl font-semibold">Вход за служители</h1>
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <LoginForm />
      </div>
      <p className="mt-4 text-sm text-muted">
        Акаунтите се създават от администратор. Няма самостоятелна регистрация.
      </p>
    </main>
  );
}
