import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

type InquiryBody = {
  fullName?: unknown;
  sportType?: unknown;
  sportCatalogueId?: unknown;
  city?: unknown;
  phone?: unknown;
  isMinor?: unknown;
  guardianName?: unknown;
  guardianPhone?: unknown;
  guardianConsent?: unknown;
  consent?: unknown;
  website?: unknown;
};

const noStore = { "Cache-Control": "private, no-store" };
const RPC_TIMEOUT_MS = 12_000;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizePhone(value: string): string {
  const persian = "۰۱۲۳۴۵۶۷۸۹";
  const arabic = "٠١٢٣٤٥٦٧٨٩";
  return value
    .replace(/[۰-۹]/g, (digit) => String(persian.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(arabic.indexOf(digit)))
    .replace(/[^0-9+]/g, "");
}

function validPhone(value: string): boolean {
  const normalized = value.replace(/[^0-9+]/g, "");
  return normalized.length >= 8 && normalized.length <= 20 && /^\+?[0-9]+$/.test(normalized);
}

export async function POST(request: NextRequest) {
  // Public intake is enabled only in the explicitly approved production environment.
  if (process.env.SPORTS_PUBLIC_REGISTRATION_ENABLED !== "true") {
    return NextResponse.json(
      { error: "ثبت‌نام عمومی در این محیط فعال نشده است." },
      { status: 503, headers: noStore },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 8192) {
    return NextResponse.json({ error: "حجم درخواست بیش از حد مجاز است." }, { status: 413, headers: noStore });
  }

  let body: InquiryBody;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
    }
    body = parsed as InquiryBody;
  } catch {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }

  // Honeypot: silently accept automated submissions without storing them.
  if (text(body.website)) {
    return NextResponse.json({ message: "درخواست شما ثبت شد و پس از بررسی پیگیری می‌شود." }, { status: 201, headers: noStore });
  }

  const fullName = text(body.fullName);
  const sportType = text(body.sportType);
  const sportCatalogueId = body.sportCatalogueId == null || body.sportCatalogueId === "" ? null : text(body.sportCatalogueId);
  const city = text(body.city);
  const phone = normalizePhone(text(body.phone));
  const isMinor = body.isMinor === true;
  const guardianName = text(body.guardianName);
  const guardianPhone = normalizePhone(text(body.guardianPhone));
  const guardianConsent = body.guardianConsent === true;
  const consent = body.consent === true;

  if (
    fullName.length < 2 || fullName.length > 120 ||
    (sportCatalogueId === null && (sportType.length < 2 || sportType.length > 100)) ||
    (sportCatalogueId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sportCatalogueId)) ||
    city.length < 2 || city.length > 100 ||
    !validPhone(phone) || !consent
  ) {
    return NextResponse.json({ error: "لطفاً اطلاعات الزامی و رضایت تماس را به‌درستی تکمیل کنید." }, { status: 400, headers: noStore });
  }

  if (isMinor && (
    guardianName.length < 2 || guardianName.length > 120 ||
    !validPhone(guardianPhone) || !guardianConsent
  )) {
    return NextResponse.json({ error: "برای متقاضی زیر ۱۸ سال، اطلاعات و رضایت ولی یا سرپرست الزامی است." }, { status: 400, headers: noStore });
  }

  if (!isMinor && (guardianName || guardianPhone || guardianConsent)) {
    return NextResponse.json({ error: "اطلاعات سرپرست فقط برای متقاضی زیر ۱۸ سال ثبت می‌شود." }, { status: 400, headers: noStore });
  }

  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  if (!tenantSlug || !supabaseUrl || !supabaseKey) {
    console.error("[public-sports-inquiry] Missing public service configuration.");
    return NextResponse.json({ error: "درگاه ثبت درخواست به‌درستی پیکربندی نشده است." }, { status: 503, headers: noStore });
  }

  // This endpoint is intentionally anonymous. Avoid the SSR cookie/session client:
  // the RPC is SECURITY DEFINER and grants execution to anon, so no user session is needed.
  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch: (input, init) => fetch(input, {
        ...init,
        signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
      }),
    },
  });

  try {
    const { data, error } = await supabase.rpc("submit_sports_public_inquiry_with_catalogue", {
      p_tenant_slug: tenantSlug,
      p_applicant_name: fullName,
      p_sport_type: sportType,
      p_city: city,
      p_contact_phone: phone,
      p_is_minor: isMinor,
      p_guardian_name: isMinor ? guardianName : null,
      p_guardian_phone: isMinor ? guardianPhone : null,
      p_guardian_consent: isMinor && guardianConsent,
      p_contact_consent: consent,
      p_sport_catalogue_id: sportCatalogueId,
    });

    if (error) {
      // Do not log applicant data, contact details, or request payloads.
      console.error("[public-sports-inquiry] RPC rejected.", { code: error.code });
      return NextResponse.json(
        { error: "ذخیره درخواست انجام نشد. لطفاً چند دقیقه دیگر دوباره تلاش کنید." },
        { status: 503, headers: noStore },
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: "برای این شماره تماس در ۲۴ ساعت گذشته تعداد درخواست مجاز ثبت شده است." },
        { status: 429, headers: noStore },
      );
    }

    return NextResponse.json(
      { message: "درخواست شما ثبت شد و پس از بررسی مسئول مربوط پیگیری می‌شود." },
      { status: 201, headers: noStore },
    );
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    console.error("[public-sports-inquiry] RPC transport failed.", {
      reason: timedOut ? "timeout" : "transport",
    });
    return NextResponse.json(
      {
        error: timedOut
          ? "پاسخ پایگاه داده در زمان مجاز دریافت نشد؛ درخواست ذخیره نشده است."
          : "ارتباط با سرویس ثبت درخواست برقرار نشد؛ لطفاً بعداً تلاش کنید.",
      },
      { status: 503, headers: noStore },
    );
  }
}
