import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

const noStore = { "Cache-Control": "private, no-store" };
const reviewStatuses = new Set(["under_review", "needs_info", "approved", "rejected", "closed"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان اجازه بررسی درخواست‌های عمومی را دارد." }, { status: 403, headers: noStore });
  }

  const inquirySelection = "id,applicant_name,sport_type,city,contact_phone,is_minor,guardian_consent,guardian_name,guardian_phone,status,review_note,created_member_id,created_at,reviewed_at";
  const [pendingResult, approvedResult] = await Promise.all([
    context.supabase.from("sports_public_inquiries").select(inquirySelection)
      .eq("tenant_id", context.tenantId).in("status", ["pending", "under_review", "needs_info"])
      .order("created_at", { ascending: false }).limit(50),
    context.supabase.from("sports_public_inquiries").select(inquirySelection)
      .eq("tenant_id", context.tenantId).eq("status", "approved")
      .order("created_at", { ascending: false }).limit(200),
  ]);
  if (pendingResult.error || approvedResult.error) {
    return NextResponse.json({ error: "دریافت درخواست‌ها ناموفق بود." }, { status: 500, headers: noStore });
  }
  const rows = [...(pendingResult.data ?? []), ...(approvedResult.data ?? [])];
  const memberIds = [...new Set(rows.map((row) => row.created_member_id).filter((id): id is string => Boolean(id)))];
  const memberStates = new Map<string, { identity_review_status: string | null; membership_activated_at: string | null }>();
  if (memberIds.length) {
    const { data: memberRows, error: memberError } = await context.supabase
      .from("sports_members")
      .select("id,identity_review_status,membership_activated_at")
      .eq("tenant_id", context.tenantId)
      .in("id", memberIds);
    if (memberError) return NextResponse.json({ error: "دریافت وضعیت پرونده اعضا ناموفق بود." }, { status: 500, headers: noStore });
    for (const member of memberRows ?? []) {
      memberStates.set(member.id, {
        identity_review_status: member.identity_review_status ?? null,
        membership_activated_at: member.membership_activated_at ?? null,
      });
    }
  }

  const openRequests = rows.filter((row) => {
    if (row.status !== "approved" || !row.created_member_id) return true;
    return !memberStates.get(row.created_member_id)?.membership_activated_at;
  });

  const documentStates = new Map<string, { identity: string[]; guardian: string[] }>();
  if (memberIds.length) {
    const { data: documents, error: documentsError } = await context.supabase
      .from("sports_member_identity_documents")
      .select("member_id,document_type,review_status")
      .eq("tenant_id", context.tenantId)
      .in("member_id", memberIds)
      .in("document_type", ["national_id", "birth_certificate", "guardian_consent"]);
    if (documentsError) {
      return NextResponse.json({ error: "دریافت وضعیت مدارک لازم برای عضویت ناموفق بود." }, { status: 500, headers: noStore });
    }
    for (const document of documents ?? []) {
      const state = documentStates.get(document.member_id) ?? { identity: [], guardian: [] };
      if (document.document_type === "guardian_consent") state.guardian.push(document.review_status);
      else state.identity.push(document.review_status);
      documentStates.set(document.member_id, state);
    }
  }

  const summarizeDocuments = (statuses: string[] = []) => {
    if (statuses.includes("approved")) return "approved";
    if (statuses.includes("pending")) return "pending";
    if (statuses.includes("needs_reupload")) return "needs_reupload";
    if (statuses.includes("rejected")) return "rejected";
    return "missing";
  };

  return NextResponse.json({
    inquiries: openRequests.sort((left, right) => right.created_at.localeCompare(left.created_at)).slice(0, 50).map((row) => {
      const memberId = row.created_member_id;
      const documents = memberId ? documentStates.get(memberId) : undefined;
      return {
        ...row,
        ...(memberId ? memberStates.get(memberId) ?? {} : {}),
        identity_document_status: summarizeDocuments(documents?.identity),
        guardian_consent_document_status: summarizeDocuments(documents?.guardian),
      };
    }),
  }, { headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر سازمان اجازه تغییر وضعیت درخواست‌ها را دارد." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;

  if (input.action === "identity_review") {
    if (
      typeof input.id !== "string" || !UUID.test(input.id) ||
      (input.note !== undefined && input.note !== null && typeof input.note !== "string")
    ) {
      return NextResponse.json({ error: "شناسه پرونده یا توضیح بررسی معتبر نیست." }, { status: 400, headers: noStore });
    }
    const note = typeof input.note === "string" ? input.note.trim() : "";
    if (note.length > 1000) {
      return NextResponse.json({ error: "توضیح بررسی نباید بیش از ۱۰۰۰ نویسه باشد." }, { status: 400, headers: noStore });
    }

    const { data: inquiry, error: inquiryError } = await context.supabase
      .from("sports_public_inquiries")
      .select("id,status,created_member_id,is_minor,guardian_consent")
      .eq("id", input.id)
      .eq("tenant_id", context.tenantId)
      .maybeSingle();
    if (inquiryError) return NextResponse.json({ error: "دریافت پرونده درخواست ناموفق بود." }, { status: 500, headers: noStore });
    if (!inquiry || inquiry.status !== "approved" || !inquiry.created_member_id) {
      return NextResponse.json({ error: "ابتدا درخواست را تأیید کنید تا پرونده عضو ایجاد شود." }, { status: 409, headers: noStore });
    }

    const { data: identityReview, error: identityError } = await context.supabase.rpc("review_sports_member_identity", {
      p_member_id: inquiry.created_member_id,
      p_tenant_id: context.tenantId,
      p_review_status: "verified",
      p_note: note || null,
      p_activate: true,
    });
    if (identityError) {
      const status = identityError.code === "P0002" ? 404 : identityError.code === "42501" ? 403 : 400;
      const databaseMessage = String(identityError.message ?? "").toLowerCase();
      const errorMessage = status === 404
        ? "پرونده عضو در سازمان فعال پیدا نشد."
        : status === 403
          ? "دسترسی لازم برای بررسی این پرونده وجود ندارد."
          : databaseMessage.includes("approved guardian consent")
            ? "برای متقاضی زیر ۱۸ سال، مدرک رضایت سرپرست باید در بخش «بررسی مدارک هویتی» تأیید شود."
            : databaseMessage.includes("guardian consent")
              ? "رضایت سرپرست برای این پرونده ثبت نشده است؛ ابتدا رضایت را دریافت و بررسی کنید."
              : databaseMessage.includes("approved identity document")
                ? "ابتدا تصویر کارت ملی یا شناسنامه را در بخش «بررسی مدارک هویتی» تأیید کنید."
                : databaseMessage.includes("identity must be verified")
                  ? "ابتدا بررسی هویت را تکمیل کنید؛ سپس فعال‌سازی انجام می‌شود."
                  : databaseMessage.includes("already active")
                    ? "این عضویت قبلاً فعال شده است؛ فهرست را به‌روزرسانی کنید."
                    : "فعال‌سازی انجام نشد. وضعیت مدارک و شرایط عضویت را بررسی کنید.";
      return NextResponse.json({ error: errorMessage }, { status, headers: noStore });
    }
    const { data: memberState, error: memberStateError } = await context.supabase
      .from("sports_members")
      .select("identity_review_status,membership_activated_at")
      .eq("id", inquiry.created_member_id)
      .eq("tenant_id", context.tenantId)
      .maybeSingle();
    if (memberStateError || !memberState) {
      return NextResponse.json({ error: "عضویت فعال شد، اما بازیابی وضعیت پرونده ناموفق بود." }, { status: 500, headers: noStore });
    }

    return NextResponse.json({
      identity_review: identityReview,
      identity_review_status: memberState.identity_review_status,
      membership_activated_at: memberState.membership_activated_at,
    }, { headers: noStore });
  }

  if (
    typeof input.id !== "string" || !UUID.test(input.id) ||
    typeof input.status !== "string" || !reviewStatuses.has(input.status) ||
    (input.note !== undefined && input.note !== null && typeof input.note !== "string")
  ) {
    return NextResponse.json({ error: "شناسه، وضعیت یا توضیح انتخاب‌شده معتبر نیست." }, { status: 400, headers: noStore });
  }

  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 1000) {
    return NextResponse.json({ error: "توضیح بررسی نباید بیش از ۱۰۰۰ نویسه باشد." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.rpc("review_sports_public_inquiry", {
    p_inquiry_id: input.id,
    p_tenant_id: context.tenantId,
    p_status: input.status,
    p_note: note || null,
  });

  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: status === 404 ? "درخواست در سازمان فعال پیدا نشد." : "ثبت تصمیم مدیر انجام نشد؛ وضعیت درخواست را بررسی کنید." }, { status, headers: noStore });
  }

  return NextResponse.json({ decision: data }, { headers: noStore });
}
