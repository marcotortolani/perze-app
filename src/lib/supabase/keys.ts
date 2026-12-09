import { env } from "@/env";

/**
 * Key pública de Supabase para los clientes de la app (#093): la publishable
 * (`sb_publishable_…`) y, mientras dure la transición, la anon legacy como
 * fallback. `env.ts` ya garantiza que hay al menos una. Un solo lugar para
 * que el `??` no se repita en cada cliente.
 */
export function supabasePublishableKey(): string {
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error("Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (o NEXT_PUBLIC_SUPABASE_ANON_KEY)");
  return key;
}
