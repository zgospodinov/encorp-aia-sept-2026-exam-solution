"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authService } from "@/lib/data/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const LOGIN_WINDOW_MS = 15 * 60_000;
const TOO_MANY = "Твърде много опити за вход. Опитайте отново след 15 минути.";

const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

export interface LoginState {
  error?: string;
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: "Въведете имейл и парола." };

  // Brute-force guard on top of Supabase Auth limits: 10 attempts / 15 min per IP and per account.
  const ip = clientIp(await headers());
  const ipOk = rateLimit(`login:ip:${ip}`, 10, LOGIN_WINDOW_MS);
  const accountOk = rateLimit(`login:email:${parsed.data.email}`, 10, LOGIN_WINDOW_MS);
  if (!ipOk || !accountOk) return { error: TOO_MANY };

  const auth = await authService();
  const result = await auth.signInWithPassword(parsed.data.email, parsed.data.password);
  if (!result.ok) return { error: result.message };
  redirect("/dashboard");
}

export async function signOut() {
  const auth = await authService();
  await auth.signOut();
  redirect("/login");
}
