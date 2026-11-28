"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { authService } from "@/lib/data/server";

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
