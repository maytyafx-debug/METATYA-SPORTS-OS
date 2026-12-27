import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type State = "started" | "invite_created" | "membership_created" | "linked" | "completed" | "needs_review";
type Operation = {
  id: string;
  tenant_id: string;
  member_id: string;
  normalized_email: string;
  auth_user_id: string | null;
  state: State;
};

async function move(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  operation: Operation,
  actorId: string,
  next: State,
  details: Record<string, string> = {},
  authUserId?: string,
) {
  const update: Record<string, unknown> = {
    state: next,
    updated_at: new Date().toISOString(),
    last_error_code: null,
  };
  if (authUserId) update.auth_user_id = authUserId;
  if (next === "completed") update.completed_at = new Date().toISOString();
  const { data, error } = await admin.from("sports_member_provisioning_operations")
    .update(update).eq("id", operation.id).eq("tenant_id", operation.tenant_id)
    .eq("state", operation.state).select("id").maybeSingle();
  if (error || !data) return false;
  const { error: eventError } = await admin.from("sports_member_provisioning_events").insert({
    operation_id: operation.id,
    tenant_id: operation.tenant_id,
    actor_id: actorId,
    event_type: "recovery_transition",
    from_state: operation.state,
    to_state: next,
    safe_details: details,
  });
  operation.state = next;
  if (authUserId) operation.auth_user_id = authUserId;
  return !eventError;
}

async function requireReview(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  operation: Operation,
  actorId: string,
  errorCode: string,
) {
  if (operation.state === "needs_review") {
    await admin.from("sports_member_provisioning_operations")
      .update({ last_error_code: errorCode, updated_at: new Date().toISOString() })
      .eq("id", operation.id).eq("tenant_id", operation.tenant_id).eq("state", "needs_review");
    await admin.from("sports_member_provisioning_events").insert({
      operation_id: operation.id, tenant_id: operation.tenant_id, actor_id: actorId,
      event_type: "recovery_blocked", from_state: "needs_review", to_state: "needs_review",
      safe_details: { error_code: errorCode },
    });
  } else {
    await move(admin, operation, actorId, "needs_review", { error_code: errorCode });
  }
}

async function findInvitedUser(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  operation: Operation,
) {
  const matches: Array<{ id: string }> = [];
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error("auth_user_reconciliation_failed");
    const users = data.users ?? [];
    for (const user of users) {
      const metadata = user.user_metadata ?? {};
      if (
        user.email?.trim().toLowerCase() === operation.normalized_email &&
        metadata.sports_os_invited === true &&
        metadata.invited_tenant_id === operation.tenant_id &&
        metadata.invited_member_id === operation.member_id
      ) matches.push({ id: user.id });
    }
    if (users.length < 1000) break;
    if (matches.length > 1) break;
  }
  return matches;
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مالک یا مدیر سازمان مجاز به بازیابی عملیات است." }, { status: 403, headers: noStore });
  }
  const body: unknown = await request.json().catch(() => null);
  const operationId = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).operation_id : null;
  if (typeof operationId !== "string" || !UUID.test(operationId)) {
    return NextResponse.json({ error: "شناسه عملیات معتبر الزامی است." }, { status: 400, headers: noStore });
  }

  let admin: ReturnType<typeof createSupabaseAdminClient>;
  try { admin = createSupabaseAdminClient(); }
  catch { return NextResponse.json({ error: "سرویس امن مدیریت حساب روی سرور پیکربندی نشده است." }, { status: 503, headers: noStore }); }

  const { data, error } = await admin.from("sports_member_provisioning_operations")
    .select("id,tenant_id,member_id,normalized_email,auth_user_id,state")
    .eq("id", operationId).eq("tenant_id", context.tenantId).maybeSingle();
  if (error) return NextResponse.json({ error: "خواندن عملیات ناموفق بود." }, { status: 503, headers: noStore });
  if (!data) return NextResponse.json({ error: "عملیات در این سازمان پیدا نشد." }, { status: 404, headers: noStore });
  const operation = data as Operation;
  if (operation.state === "completed") {
    return NextResponse.json({ operation_id: operation.id, state: operation.state, user_id: operation.auth_user_id, message: "این عملیات قبلاً تکمیل شده است." }, { headers: noStore });
  }

  const { data: member, error: memberError } = await admin.from("sports_members")
    .select("id,status").eq("id", operation.member_id).eq("tenant_id", context.tenantId).maybeSingle();
  if (memberError || !member || member.status === "suspended") {
    await requireReview(admin, operation, context.user.id, "member_unavailable");
    return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "پرونده در این سازمان معتبر یا قابل‌دعوت نیست." }, { status: 409, headers: noStore });
  }

  let userId = operation.auth_user_id;
  if (userId) {
    const { data: authResult, error: authError } = await admin.auth.admin.getUserById(userId);
    const metadata = authResult.user?.user_metadata ?? {};
    if (authError || !authResult.user ||
      authResult.user.email?.trim().toLowerCase() !== operation.normalized_email ||
      metadata.sports_os_invited !== true ||
      metadata.invited_tenant_id !== operation.tenant_id ||
      metadata.invited_member_id !== operation.member_id) {
      await requireReview(admin, operation, context.user.id, "auth_identity_mismatch");
      return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "هویت حساب با مشخصات ثبت‌شده عملیات تطبیق ندارد." }, { status: 409, headers: noStore });
    }
  } else {
    let matches: Array<{ id: string }>;
    try { matches = await findInvitedUser(admin, operation); }
    catch {
      await requireReview(admin, operation, context.user.id, "auth_user_reconciliation_failed");
      return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "بازیابی امن هویت دعوت‌شده ناموفق بود؛ دعوت مجدد خودکار انجام نشد." }, { status: 503, headers: noStore });
    }
    if (matches.length !== 1) {
      await requireReview(admin, operation, context.user.id, matches.length > 1 ? "multiple_auth_matches" : "auth_identity_not_found");
      return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: matches.length > 1
        ? "چند حساب با فراداده دعوت یکسان پیدا شد؛ بررسی دستی لازم است."
        : "حساب دعوت‌شده به‌طور قطعی بازیابی نشد؛ برای جلوگیری از دعوت تکراری، ارسال مجدد انجام نشد." }, { status: 409, headers: noStore });
    }
    userId = matches[0].id;
  }

  if (operation.state === "started" || operation.state === "needs_review") {
    if (!await move(admin, operation, context.user.id, "invite_created", { reconciled: "auth_metadata_match" }, userId!)) {
      return NextResponse.json({ operation_id: operation.id, state: operation.state, error: "ثبت نتیجه بازیابی دعوت ناموفق بود." }, { status: 503, headers: noStore });
    }
  }

  if (operation.state === "invite_created") {
    const { data: membership, error: membershipReadError } = await admin.from("sports_tenant_memberships")
      .select("role,status").eq("tenant_id", context.tenantId).eq("user_id", userId!).maybeSingle();
    if (membershipReadError) {
      await requireReview(admin, operation, context.user.id, "membership_lookup_failed");
      return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "بررسی عضویت سازمانی ناموفق بود." }, { status: 503, headers: noStore });
    }
    if (!membership) {
      const { error: insertError } = await admin.from("sports_tenant_memberships").insert({
        tenant_id: context.tenantId, user_id: userId!, role: "member", status: "invited",
      });
      if (insertError) {
        await requireReview(admin, operation, context.user.id, "membership_insert_failed");
        return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "ثبت عضویت سازمانی ناموفق بود؛ داده‌های موجود حفظ شدند." }, { status: 409, headers: noStore });
      }
    } else if (membership.role !== "member" || !["invited", "active"].includes(membership.status)) {
      await requireReview(admin, operation, context.user.id, "membership_state_conflict");
      return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "وضعیت یا نقش عضویت با دعوت سازگار نیست." }, { status: 409, headers: noStore });
    }
    if (!await move(admin, operation, context.user.id, "membership_created")) {
      return NextResponse.json({ operation_id: operation.id, state: operation.state, error: "ثبت مرحله عضویت در تاریخچه ناموفق بود." }, { status: 503, headers: noStore });
    }
  }

  if (operation.state === "membership_created") {
    const { data: link, error: linkReadError } = await admin.from("sports_member_accounts")
      .select("user_id").eq("tenant_id", context.tenantId).eq("member_id", operation.member_id).maybeSingle();
    if (linkReadError) {
      await requireReview(admin, operation, context.user.id, "member_link_lookup_failed");
      return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "بررسی اتصال پرونده ناموفق بود." }, { status: 503, headers: noStore });
    }
    if (!link) {
      const { error: linkInsertError } = await admin.from("sports_member_accounts").insert({
        tenant_id: context.tenantId, member_id: operation.member_id, user_id: userId!, linked_by: context.user.id,
      });
      if (linkInsertError) {
        await requireReview(admin, operation, context.user.id, "member_link_insert_failed");
        return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "اتصال پرونده ناموفق بود؛ عضویت و هویت موجود حذف نشدند." }, { status: 409, headers: noStore });
      }
    } else if (link.user_id !== userId) {
      await requireReview(admin, operation, context.user.id, "member_link_conflict");
      return NextResponse.json({ operation_id: operation.id, state: "needs_review", error: "پرونده به حساب دیگری متصل است؛ تغییر خودکار انجام نشد." }, { status: 409, headers: noStore });
    }
    if (!await move(admin, operation, context.user.id, "linked")) {
      return NextResponse.json({ operation_id: operation.id, state: operation.state, error: "ثبت مرحله اتصال در تاریخچه ناموفق بود." }, { status: 503, headers: noStore });
    }
  }

  if (operation.state === "linked") {
    if (!await move(admin, operation, context.user.id, "completed")) {
      return NextResponse.json({ operation_id: operation.id, state: operation.state, error: "ثبت پایان عملیات ناموفق بود." }, { status: 503, headers: noStore });
    }
  }

  return NextResponse.json({
    operation_id: operation.id,
    state: operation.state,
    user_id: userId,
    message: operation.state === "completed"
      ? "بازیابی عملیات با موفقیت انجام شد؛ دعوت، عضویت سازمانی و اتصال پرونده با هم تطبیق دارند."
      : "وضعیت عملیات به‌روزرسانی شد.",
  }, { headers: noStore });
}
