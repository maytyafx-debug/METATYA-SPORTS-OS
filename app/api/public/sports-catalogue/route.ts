import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  if (!supabaseUrl || !supabaseKey) {
    console.error("[public-sports-catalogue] Missing public service configuration.");
    return NextResponse.json(
      { error: "درگاه دریافت فهرست رشته‌ها به‌درستی پیکربندی نشده است." },
      { status: 503, headers: noStore },
    );
  }

  // Public catalogue reads do not require an authenticated SSR cookie session.
  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) => fetch(input, {
        ...init,
        signal: AbortSignal.timeout(8_000),
      }),
    },
  });

  try {
    const { data, error } = await supabase.rpc("list_public_sports_catalogue");
    if (error) {
      console.error("[public-sports-catalogue] RPC rejected.", { code: error.code });
      return NextResponse.json(
        { error: "فهرست عمومی رشته‌ها در دسترس نیست." },
        { status: 503, headers: noStore },
      );
    }

    return NextResponse.json({ catalogue: data ?? [] }, { headers: noStore });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    console.error("[public-sports-catalogue] RPC transport failed.", {
      reason: timedOut ? "timeout" : "transport",
    });
    return NextResponse.json(
      { error: timedOut ? "دریافت فهرست رشته‌ها بیش از زمان مجاز طول کشید." : "ارتباط با سرویس فهرست رشته‌ها برقرار نشد." },
      { status: 503, headers: noStore },
    );
  }
}
