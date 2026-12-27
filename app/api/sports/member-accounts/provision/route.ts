import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;
type ProvisionState = "started" | "invite_created" | "membership_created" | "linked" | "completed" | "needs_review";

async function transition(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  operation: { id: string; tenant_id: string; state: ProvisionState },
  actorId: string,
  nextState: ProvisionState,
  options: { authUserId?: string; errorCode?: string } = {},
) {
  const update: Record<string, unknown> = {
    state: nextState,
    updated_at: new Date().toISOString(),
    last_error_code: options.errorCode ?? null,
  };
  if (options.authUserId) update.auth_user_id = options.authUserId;
  if (nextState === "completed") update.completed_at = new Date().toISOString();

  const { data, error } = await admin.from("sports_member_provisioning_operations")
    .update(update)
    .eq("id", operation.id)
    .eq("tenant_id", operation.tenant_id)
    .eq("state", operation.state)
    .select("id")
    .maybeSingle();
  if (error || !data) return false;

  const { error: eventError } = await admin.from("sports_member_provisioning_events").insert({
    operation_id: operation.id,
    tenant_id: operation.tenant_id,
    actor_id: actorId,
    event_type: nextState === "needs_review" ? "manual_review_required" : "state_transition",
    from_state: operation.state,
    to_state: nextState,
    safe_details: options.errorCode ? { error_code: options.errorCode } : {},
  });
  operation.state = nextState;
  return !eventError;
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان مجاز است." }, { status: 403, headers: noStore });
  }
  const operationId = request.nextUrl.searchParams.get("operation_id")?.trim() ?? "";
  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); }
  catch { return NextResponse.json({ error: "سرویس امن مدیریت حساب روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore }); }

  if (!operationId) {
    const { data: operations, error: listError } = await admin.from("sports_member_provisioning_operations")
      .select("id,member_id,state,last_error_code,created_at,updated_at")
      .eq("tenant_id", context.tenantId).neq("state", "completed")
      .order("created_at", { ascending: false }).limit(20);
    if (listError) return NextResponse.json({ error: "فهرست عملیات باز قابل دریافت نیست." }, { status: 503, headers: noStore });
    return NextResponse.json({ operations: operations ?? [] }, { headers: noStore });
  }
  if (!UUID.test(operationId)) {
    return NextResponse.json({ error: "شناسه عملیات معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data: operation, error } = await admin.from("sports_member_provisioning_operations")
    .select("id,member_id,state,auth_user_id,last_error_code,attempts,created_at,updated_at,completed_at")
    .eq("id", operationId).eq("tenant_id", context.tenantId).maybeSingle();
  if (error) return NextResponse.json({ error: "بازیابی وضعیت عملیات ناموفق بود." }, { status: 503, headers: noStore });
  if (!operation) return NextResponse.json({ error: "عملیات در این سازمان پیدا نشد." }, { status: 404, headers: noStore });

  const { data: events, error: eventError } = await admin.from("sports_member_provisioning_events")
    .select("event_type,from_state,to_state,safe_details,created_at")
    .eq("operation_id", operationId).eq("tenant_id", context.tenantId).order("created_at", { ascending: true });
  if (eventError) return NextResponse.json({ error: "بازیابی تاریخچه عملیات ناموفق بود." }, { status: 503, headers: noStore });
  return NextResponse.json({ operation, events: events ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان می‌تواند دعوت حساب ورزشکار را ارسال کند." }, { status: 403, headers: noStore });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات دعوت معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  const memberId = input.member_id;
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const idempotencyKey = typeof input.idempotency_key === "string" ? input.idempotency_key.trim() : "";
  if (typeof memberId !== "string" || !UUID.test(memberId) || !EMAIL.test(email) || email.length > 254 || !UUID.test(idempotencyKey)) {
    return NextResponse.json({ error: "پرونده، ایمیل و شناسه یکتای عملیات معتبر الزامی است." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); }
  catch {
    return NextResponse.json({ error: "ارسال دعوت فعلاً فعال نیست؛ پیکربندی امن سرویس مدیریت حساب روی سرور انجام نشده است." }, { status: 503, headers: noStore });
  }

  const { data: existingOperation, error: existingOperationError } = await admin.from("sports_member_provisioning_operations")
    .select("id,state,auth_user_id")
    .eq("tenant_id", context.tenantId).eq("idempotency_key", idempotencyKey).maybeSingle();
  if (existingOperationError) return NextResponse.json({ error: "بررسی سابقه عملیات ناموفق بود." }, { status: 503, headers: noStore });
  if (existingOperation) {
    return NextResponse.json({
      operation_id: existingOperation.id,
      state: existingOperation.state,
      user_id: existingOperation.auth_user_id,
      message: existingOperation.state === "completed"
        ? "این عملیات قبلاً با موفقیت تکمیل شده است."
        : "این درخواست قبلاً ثبت شده و برای جلوگیری از ارسال دعوت تکراری، دوباره اجرا نشد. وضعیت عملیات را بررسی کنید.",
    }, { status: existingOperation.state === "completed" ? 200 : 202, headers: noStore });
  }

  const { data: member, error: memberError } = await admin.from("sports_members")
    .select("id,status").eq("id", memberId).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError) return NextResponse.json({ error: "بررسی پرونده ورزشکار ناموفق بود." }, { status: 500, headers: noStore });
  if (!member || member.status === "suspended") {
    return NextResponse.json({ error: "پرونده معتبر و قابل‌دعوت در این سازمان پیدا نشد." }, { status: 404, headers: noStore });
  }

  const { data: existingLink, error: existingLinkError } = await admin.from("sports_member_accounts")
    .select("id").eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
  if (existingLinkError) return NextResponse.json({ error: "بررسی اتصال قبلی پرونده ناموفق بود." }, { status: 503, headers: noStore });
  if (existingLink) return NextResponse.json({ error: "این پرونده قبلاً به یک حساب کاربری متصل شده است." }, { status: 409, headers: noStore });

  const { data: operation, error: operationError } = await admin.from("sports_member_provisioning_operations")
    .insert({
      tenant_id: context.tenantId,
      member_id: memberId,
      requested_by: context.user.id,
      normalized_email: email,
      idempotency_key: idempotencyKey,
      state: "started",
    })
    .select("id,tenant_id,state")
    .single();
  if (operationError || !operation) {
    const conflict = operationError?.code === "23505";
    if (conflict) {
      const { data: pending } = await admin.from("sports_member_provisioning_operations")
        .select("id,state").eq("tenant_id", context.tenantId).eq("member_id", memberId)
        .neq("state", "completed").maybeSingle();
      return NextResponse.json({
        operation_id: pending?.id,
        state: pending?.state ?? "needs_review",
        error: "برای این پرونده عملیات دعوت تکمیل‌نشده وجود دارد؛ همان عملیات را بازیابی کنید.",
      }, { status: 409, headers: noStore });
    }
    return NextResponse.json({ error: "ثبت پایدار عملیات دعوت ناموفق بود." }, { status: 503, headers: noStore });
  }

  const op = operation as { id: string; tenant_id: string; state: ProvisionState };
  const { error: startedEventError } = await admin.from("sports_member_provisioning_events").insert({
    operation_id: op.id, tenant_id: op.tenant_id, actor_id: context.user.id,
    event_type: "operation_started", from_state: null, to_state: "started",
    safe_details: { source: "member_access_ui" },
  });
  if (startedEventError) {
    await transition(admin, op, context.user.id, "needs_review", { errorCode: "start_audit_failed" });
    return NextResponse.json({ operation_id: op.id, state: "needs_review", error: "ثبت تاریخچه عملیات ناموفق بود؛ عملیات برای بررسی مدیر متوقف شد." }, { status: 503, headers: noStore });
  }

  const redirectUrl = new URL("/portal/accept-invitation", process.env.NEXT_PUBLIC_SITE_URL?.trim() || request.nextUrl.origin);
  redirectUrl.searchParams.set("tenant", context.tenantId);
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { sports_os_invited: true, invited_tenant_id: context.tenantId, invited_member_id: memberId },
    redirectTo: redirectUrl.toString(),
  });
  if (inviteError || !invited.user) {
    await transition(admin, op, context.user.id, "needs_review", { errorCode: /already|registered|exists/i.test(inviteError?.message ?? "") ? "auth_identity_exists" : "invite_request_failed" });
    const duplicate = /already|registered|exists/i.test(inviteError?.message ?? "");
    return NextResponse.json({
      operation_id: op.id, state: "needs_review",
      error: duplicate
        ? "این ایمیل از قبل حساب دارد یا دعوت فعالی برای آن ثبت شده است؛ از مسیر اتصال حساب موجود استفاده کنید."
        : "ارسال دعوت‌نامه ناموفق بود؛ عملیات برای بررسی مدیر ثبت شد و دعوت خودکار تکرار نمی‌شود.",
    }, { status: duplicate ? 409 : 502, headers: noStore });
  }

  const userId = invited.user.id;
  if (!await transition(admin, op, context.user.id, "invite_created", { authUserId: userId })) {
    return NextResponse.json({ operation_id: op.id, user_id: userId, state: "invite_created", error: "دعوت ایجاد شد اما ثبت مرحله بعدی کامل نشد؛ عملیات را بررسی کنید." }, { status: 503, headers: noStore });
  }

  const { error: membershipError } = await admin.from("sports_tenant_memberships").insert({
    tenant_id: context.tenantId, user_id: userId, role: "member", status: "invited",
  });
  if (membershipError) {
    const { data: existingMembership } = await admin.from("sports_tenant_memberships")
      .select("role,status").eq("tenant_id", context.tenantId).eq("user_id", userId).maybeSingle();
    if (existingMembership?.role !== "member" || !["invited", "active"].includes(existingMembership.status)) {
      await transition(admin, op, context.user.id, "needs_review", { errorCode: "tenant_membership_conflict" });
      return NextResponse.json({ operation_id: op.id, user_id: userId, state: "needs_review", error: "دعوت ایجاد شده اما عضویت سازمانی با وضعیت موجود تعارض دارد؛ هیچ حسابی حذف نشد." }, { status: 409, headers: noStore });
    }
  }

  if (!await transition(admin, op, context.user.id, "membership_created")) {
    return NextResponse.json({ operation_id: op.id, user_id: userId, state: "membership_created", error: "عضویت سازمانی ایجاد شد اما ثبت تاریخچه مرحله کامل نشد." }, { status: 503, headers: noStore });
  }

  const { error: linkError } = await admin.from("sports_member_accounts").insert({
    tenant_id: context.tenantId, member_id: memberId, user_id: userId, linked_by: context.user.id,
  });
  if (linkError) {
    const { data: existingAccountLink } = await admin.from("sports_member_accounts")
      .select("user_id").eq("tenant_id", context.tenantId).eq("member_id", memberId).maybeSingle();
    if (existingAccountLink?.user_id !== userId) {
      await transition(admin, op, context.user.id, "needs_review", { errorCode: "member_account_link_conflict" });
      return NextResponse.json({ operation_id: op.id, user_id: userId, state: "needs_review", error: "دعوت و عضویت سازمانی ثبت شده اما اتصال پرونده تعارض دارد؛ داده‌ها حفظ شدند و نیازمند بررسی مدیر است." }, { status: 409, headers: noStore });
    }
  }

  if (!await transition(admin, op, context.user.id, "linked")) {
    return NextResponse.json({ operation_id: op.id, user_id: userId, state: "linked", error: "اتصال پرونده ثبت شد اما تکمیل تاریخچه نیازمند بررسی است." }, { status: 503, headers: noStore });
  }
  if (!await transition(admin, op, context.user.id, "completed")) {
    return NextResponse.json({ operation_id: op.id, user_id: userId, state: "completed", error: "عملیات انجام شده اما ثبت رویداد نهایی نیازمند بررسی است." }, { status: 503, headers: noStore });
  }

  return NextResponse.json({
    operation_id: op.id,
    user_id: userId,
    state: "completed",
    message: "دعوت‌نامه ارسال و اتصال پرونده ثبت شد. پس از تأیید ایمیل، حساب سازمانی فعال می‌شود؛ عضویت ورزشی تا بررسی مدیر غیرفعال می‌ماند.",
  }, { status: 201, headers: noStore });
}
