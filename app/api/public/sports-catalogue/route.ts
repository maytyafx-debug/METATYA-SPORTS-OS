import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("list_public_sports_catalogue");
    if (error) return NextResponse.json({ error: "فهرست عمومی رشته‌ها در دسترس نیست." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ catalogue: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "سرویس فهرست رشته‌ها پیکربندی نشده است." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
