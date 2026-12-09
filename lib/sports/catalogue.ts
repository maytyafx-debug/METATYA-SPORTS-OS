import type { SupabaseClient } from "@supabase/supabase-js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type CatalogueSelection =
  | { ok: true; id: string | null; label: string | null }
  | { ok: false; error: string };

export async function resolveSportCatalogueSelection(
  client: SupabaseClient,
  rawId: unknown,
  legacyLabel: string | null,
): Promise<CatalogueSelection> {
  if (rawId == null || rawId === "") return { ok: true, id: null, label: legacyLabel };
  if (typeof rawId !== "string" || !UUID.test(rawId)) {
    return { ok: false, error: "شناسه رشته ورزشی معتبر نیست." };
  }
  const { data, error } = await client.from("sports_catalogue")
    .select("id,name_fa,kind,status")
    .eq("id", rawId).maybeSingle();
  if (error || !data || data.kind !== "sport" || data.status !== "active") {
    return { ok: false, error: "رشته انتخاب‌شده در فهرست مرجع فعال نیست." };
  }
  if (legacyLabel && legacyLabel.trim() !== data.name_fa) {
    return { ok: false, error: "نام رشته با گزینه انتخاب‌شده از فهرست مرجع مطابقت ندارد." };
  }
  return { ok: true, id: data.id, label: data.name_fa };
}
