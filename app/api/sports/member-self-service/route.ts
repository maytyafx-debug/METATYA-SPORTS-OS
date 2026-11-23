import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  }

  if (context.role !== "member") {
    return NextResponse.json({ error: "این بخش برای حساب‌های عضو ورزشکار در نظر گرفته شده است." }, { status: 403, headers: noStore });
  }

  const { data: account, error: accountError } = await context.supabase
    .from("sports_member_accounts")
    .select("member_id")
    .eq("tenant_id", context.tenantId)
    .eq("user_id", context.user.id)
    .maybeSingle();

  if (accountError) {
    return NextResponse.json({ error: "دریافت پیوند پرونده با حساب ناموفق بود." }, { status: 500, headers: noStore });
  }
  if (!account) {
    return NextResponse.json(
      { linked: false, message: "پرونده ورزشکاری هنوز توسط مدیر سازمان به حساب شما متصل نشده است." },
      { headers: noStore },
    );
  }

  const [{ data: member, error: memberError }, { data: requests, error: requestsError }] = await Promise.all([
    context.supabase
      .from("sports_members")
      .select("id,full_name,sport_type,membership_number,category,status")
      .eq("id", account.member_id)
      .eq("tenant_id", context.tenantId)
      .maybeSingle(),
    context.supabase
      .from("sports_membership_renewal_requests")
      .select("id,status,note,created_at,reviewed_at")
      .eq("tenant_id", context.tenantId)
      .eq("member_id", account.member_id)
      .eq("requested_by", context.user.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (memberError || requestsError || !member) {
    return NextResponse.json({ error: "دریافت اطلاعات پرونده ناموفق بود." }, { status: 500, headers: noStore });
  }

  return NextResponse.json({ linked: true, member, renewalRequests: requests ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  }

  if (context.role !== "member") {
    return NextResponse.json({ error: "فقط حساب عضو ورزشکار می‌تواند درخواست تمدید ارسال کند." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }

  const rawNote = (body as Record<string, unknown>).note;
  if (rawNote !== undefined && rawNote !== null && typeof rawNote !== "string") {
    return NextResponse.json({ error: "توضیحات درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const note = typeof rawNote === "string" ? rawNote.trim() : "";
  if (note.length > 1000) {
    return NextResponse.json({ error: "توضیحات نباید بیش از ۱۰۰۰ نویسه باشد." }, { status: 400, headers: noStore });
  }

  const { data: account, error: accountError } = await context.supabase
    .from("sports_member_accounts")
    .select("member_id")
    .eq("tenant_id", context.tenantId)
    .eq("user_id", context.user.id)
    .maybeSingle();

  if (accountError) {
    return NextResponse.json({ error: "بررسی دسترسی پرونده ناموفق بود." }, { status: 500, headers: noStore });
  }
  if (!account) {
    return NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست؛ با مدیر سازمان تماس بگیرید." }, { status: 403, headers: noStore });
  }

  const { data, error } = await context.supabase
    .from("sports_membership_renewal_requests")
    .insert({
      tenant_id: context.tenantId,
      member_id: account.member_id,
      requested_by: context.user.id,
      note: note || null,
      status: "pending",
    })
    .select("id,status,created_at")
    .single();

  if (error?.code === "23505") {
    return NextResponse.json({ error: "برای پرونده شما یک درخواست تمدیدِ در حال بررسی وجود دارد." }, { status: 409, headers: noStore });
  }
  if (error || !data) {
    return NextResponse.json({ error: "ثبت درخواست تمدید ناموفق بود." }, { status: 400, headers: noStore });
  }

  return NextResponse.json(
    { request: data, message: "درخواست تمدید ثبت شد و پس از بررسی مدیر سازمان نتیجه اعلام می‌شود." },
    { status: 201, headers: noStore },
  );
}
