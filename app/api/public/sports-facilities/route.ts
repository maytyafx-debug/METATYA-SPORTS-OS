import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const publicHeaders = { "Cache-Control": "no-store" };
const noStore = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers: publicHeaders });
  try {
    const supabase = await createSupabaseServerClient();
    const facilityId = request.nextUrl.searchParams.get("facility_id");
    const from = request.nextUrl.searchParams.get("from");
    const to = request.nextUrl.searchParams.get("to");
    if (facilityId || from || to) {
      if (!facilityId || !UUID.test(facilityId) || !from || !to ||
          !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to)) ||
          Date.parse(to) <= Date.parse(from) || Date.parse(to) - Date.parse(from) > 31 * 86400000) {
        return NextResponse.json({ error: "بازه تقویم معتبر نیست." }, { status: 400, headers: noStore });
      }
      const { data, error } = await supabase.rpc("get_public_sports_facility_availability", {
        p_facility_id: facilityId, p_starts_at: new Date(from).toISOString(), p_ends_at: new Date(to).toISOString(),
      });
      if (error) return NextResponse.json({ error: "دریافت ظرفیت عمومی ممکن نیست." }, { status: 503, headers: noStore });
      return NextResponse.json({ occupied: data ?? [] }, { headers: publicHeaders });
    }
    const { data, error } = await supabase.rpc("list_public_sports_facilities", { p_tenant_slug: tenantSlug });
    if (error) return NextResponse.json({ error: "دریافت فهرست اماکن عمومی ممکن نیست." }, { status: 503, headers: publicHeaders });
    return NextResponse.json({ facilities: data ?? [] }, { headers: publicHeaders });
  } catch {
    return NextResponse.json({ error: "سرویس اماکن عمومی پیکربندی نشده است." }, { status: 503, headers: publicHeaders });
  }
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 8192) {
    return NextResponse.json({ error: "حجم درخواست بیش از حد مجاز است." }, { status: 413, headers: noStore });
  }
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) return NextResponse.json({ error: "درگاه عمومی هنوز به سازمان ورزشی متصل نشده است." }, { status: 503, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const facilityId = input.facility_id;
  const name = typeof input.applicant_name === "string" ? input.applicant_name.trim() : "";
  const phone = typeof input.contact_phone === "string" ? input.contact_phone.trim() : "";
  const email = typeof input.contact_email === "string" ? input.contact_email.trim() : "";
  const starts = typeof input.starts_at === "string" ? Date.parse(input.starts_at) : NaN;
  const ends = typeof input.ends_at === "string" ? Date.parse(input.ends_at) : NaN;
  const count = input.attendee_count == null || input.attendee_count === "" ? null : Number(input.attendee_count);
  const purpose = typeof input.purpose === "string" ? input.purpose.trim() : null;
  if (typeof facilityId !== "string" || !UUID.test(facilityId) || name.length < 2 || name.length > 120 ||
      phone.length < 8 || phone.length > 32 ||
      (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
      !Number.isFinite(starts) || !Number.isFinite(ends) || ends <= starts ||
      starts < Date.now() || ends - starts > 8 * 60 * 60 * 1000 ||
      (count !== null && (!Number.isSafeInteger(count) || count < 1 || count > 10000)) ||
      (purpose !== null && purpose.length > 1000) || input.privacy_consent !== true) {
    return NextResponse.json({ error: "اطلاعات درخواست یا رضایت‌نامه معتبر نیست." }, { status: 400, headers: noStore });
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("submit_public_sports_facility_inquiry", {
      p_tenant_slug: tenantSlug, p_facility_id: facilityId, p_applicant_name: name,
      p_contact_phone: phone, p_contact_email: email || null,
      p_starts_at: new Date(starts).toISOString(), p_ends_at: new Date(ends).toISOString(),
      p_attendee_count: count, p_purpose: purpose || null, p_privacy_consent: true,
    });
    if (error) {
      const limited = /rate limit/i.test(error.message);
      return NextResponse.json({ error: limited ? "سقف ثبت درخواست برای این شماره در ۲۴ ساعت اخیر تکمیل شده است." : "ثبت درخواست انجام نشد؛ عمومی بودن و فعال بودن امکان رزرو را بررسی کنید." }, { status: limited ? 429 : 400, headers: noStore });
    }
    return NextResponse.json({ inquiry_id: data, message: "درخواست شما ثبت شد؛ پس از بررسی اطلاع‌رسانی می‌شود. این ثبت به معنی رزرو قطعی نیست." }, { status: 201, headers: noStore });
  } catch {
    return NextResponse.json({ error: "ثبت درخواست عمومی فعلاً در دسترس نیست." }, { status: 503, headers: noStore });
  }
}
