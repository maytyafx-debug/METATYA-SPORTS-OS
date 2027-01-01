import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canManageMemberships } from "@/lib/tenancy/permissions";

export const runtime = "nodejs";
const BUCKET = "sports-member-identity-documents";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const noStore = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const documentTypes = new Set(["national_id", "birth_certificate", "guardian_consent", "portrait", "other"]);
const extensions: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const reviewStatuses = new Set(["approved", "rejected", "needs_reupload"]);

async function hasValidFileSignature(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (file.type === "application/pdf") return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
  if (file.type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (file.type === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (file.type === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return false;
}

type IdentityDecision = { id: string; document_id: string; from_status: string; to_status: string; note: string | null; created_at: string };
type DocumentRow = {
  id: string;
  tenant_id: string;
  member_id: string;
  uploaded_by: string;
  document_type: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
  original_file_name: string | null;
  review_status: string;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

async function linkedMember(context: Awaited<ReturnType<typeof resolveTenant>>) {
  if (!context.ok || context.role !== "member") return null;
  const { data } = await context.supabase.from("sports_member_accounts")
    .select("member_id").eq("tenant_id", context.tenantId).eq("user_id", context.user.id).maybeSingle();
  return data?.member_id ?? null;
}

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  const manager = canManageMemberships(context.role);
  if (!manager && context.role !== "member") {
    return NextResponse.json({ error: "اجازه مشاهده مدارک هویتی را ندارید." }, { status: 403, headers: noStore });
  }
  const memberId = manager ? null : await linkedMember(context);
  if (!manager && !memberId) {
    return NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست." }, { status: 403, headers: noStore });
  }
  let query = context.supabase.from("sports_member_identity_documents")
    .select("id,tenant_id,member_id,uploaded_by,document_type,storage_path,mime_type,file_size,original_file_name,review_status,review_note,reviewed_by,reviewed_at,created_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false }).limit(200);
  if (memberId) query = query.eq("member_id", memberId);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "دریافت مدارک هویتی ناموفق بود." }, { status: 500, headers: noStore });
  const rows = (data ?? []) as DocumentRow[];
  const documentIds = rows.map((row) => row.id);
  const memberIds = [...new Set(rows.map((row) => row.member_id))];

  // Run the independent metadata reads together, then sign all objects in one
  // Storage request. Per-document signing caused dozens of concurrent calls
  // and intermittent API timeouts on the review queue.
  const [decisionsResult, namesResult] = await Promise.all([
    documentIds.length
      ? context.supabase.from("sports_member_identity_document_decisions")
          .select("id,document_id,from_status,to_status,note,created_at")
          .eq("tenant_id", context.tenantId).in("document_id", documentIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    manager && memberIds.length
      ? context.supabase.from("sports_members").select("id,full_name")
          .eq("tenant_id", context.tenantId).in("id", memberIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (decisionsResult.error) {
    console.error("[member-identity-documents] decisions query failed", decisionsResult.error);
    return NextResponse.json({ error: "دریافت تاریخچه بررسی مدارک ناموفق بود." }, { status: 500, headers: noStore });
  }
  if (namesResult.error) {
    console.error("[member-identity-documents] member names query failed", namesResult.error);
    return NextResponse.json({ error: "دریافت نام صاحبان پرونده ناموفق بود." }, { status: 500, headers: noStore });
  }

  const decisionRows = (decisionsResult.data ?? []) as IdentityDecision[];
  const decisionsByDocument = new Map<string, IdentityDecision[]>();
  for (const decision of decisionRows) {
    const existing = decisionsByDocument.get(decision.document_id) ?? [];
    existing.push(decision);
    decisionsByDocument.set(decision.document_id, existing);
  }
  const names = new Map((namesResult.data ?? []).map((row) => [row.id, row.full_name]));

  const signedResult = rows.length
    ? await context.supabase.storage.from(BUCKET).createSignedUrls(
        rows.map((row) => row.storage_path), 300,
      )
    : { data: [], error: null };
  if (signedResult.error) {
    // Keep the review queue usable even when temporary preview links fail.
    console.error("[member-identity-documents] batch signing failed", signedResult.error);
  }
  const signedByPath = new Map(
    (signedResult.data ?? []).filter((item) => item.path && item.signedUrl)
      .map((item) => [item.path as string, item.signedUrl as string]),
  );
  const documents = rows.map((row) => ({
    ...row,
    signed_url: signedByPath.get(row.storage_path) ?? null,
    member_name: names.get(row.member_id) ?? null,
    decisions: decisionsByDocument.get(row.id) ?? [],
  }));

  return NextResponse.json({ documents: documents.map((row) => ({ ...row, member_name: names.get(row.member_id) ?? null, decisions: decisionsByDocument.get(row.id) ?? [] })) }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  const manager = canManageMemberships(context.role);
  if (!manager && context.role !== "member") {
    return NextResponse.json({ error: "اجازه بارگذاری مدرک هویتی را ندارید." }, { status: 403, headers: noStore });
  }
  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "فرم بارگذاری معتبر نیست." }, { status: 400, headers: noStore });
  const file = form.get("file");
  const documentType = form.get("document_type");
  if (!(file instanceof File) || typeof documentType !== "string" || !documentTypes.has(documentType)) {
    return NextResponse.json({ error: "نوع مدرک یا فایل انتخاب‌شده معتبر نیست." }, { status: 400, headers: noStore });
  }
  if (!file.size || file.size > MAX_FILE_SIZE || !extensions[file.type]) {
    return NextResponse.json({ error: "فایل باید PDF یا تصویر JPG، PNG یا WebP و حداکثر ۱۰ مگابایت باشد." }, { status: 400, headers: noStore });
  }
  if (!(await hasValidFileSignature(file))) {
    return NextResponse.json({ error: "محتوای فایل با نوع اعلام‌شده آن مطابقت ندارد." }, { status: 400, headers: noStore });
  }
  let memberId: string | null = null;
  if (manager) {
    const requested = form.get("member_id");
    if (typeof requested !== "string" || !UUID.test(requested)) {
      return NextResponse.json({ error: "پرونده مقصد معتبر نیست." }, { status: 400, headers: noStore });
    }
    const { data: member, error } = await context.supabase.from("sports_members")
      .select("id").eq("id", requested).eq("tenant_id", context.tenantId).maybeSingle();
    if (error || !member) return NextResponse.json({ error: "پرونده در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
    memberId = member.id;
  } else {
    memberId = await linkedMember(context);
    if (!memberId) return NextResponse.json({ error: "پرونده ورزشکاری به حساب شما متصل نیست." }, { status: 403, headers: noStore });
  }
  const id = randomUUID();
  const storagePath = `${context.tenantId}/${memberId}/${id}.${extensions[file.type]}`;
  const { error: uploadError } = await context.supabase.storage.from(BUCKET).upload(storagePath, file, {
    contentType: file.type, upsert: false, cacheControl: "3600",
  });
  if (uploadError) return NextResponse.json({ error: "بارگذاری امن فایل انجام نشد." }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.from("sports_member_identity_documents").insert({
    id, tenant_id: context.tenantId, member_id: memberId, uploaded_by: context.user.id,
    document_type: documentType, storage_path: storagePath, mime_type: file.type,
    file_size: file.size, original_file_name: file.name.slice(0, 200),
  }).select("id,member_id,document_type,review_status,review_note,created_at").single();
  if (error || !data) {
    await context.supabase.storage.from(BUCKET).remove([storagePath]);
    return NextResponse.json({ error: "ثبت مشخصات مدرک ناموفق بود؛ فایل موقت پاک‌سازی شد." }, { status: 400, headers: noStore });
  }
  return NextResponse.json({ document: data, message: "مدرک بارگذاری شد و در انتظار بررسی مدیر مجاز است." }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!canManageMemberships(context.role)) {
    return NextResponse.json({ error: "فقط مدیر مجاز سازمان می‌تواند نتیجه بررسی مدرک را ثبت کند." }, { status: 403, headers: noStore });
  }
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار تصمیم بررسی معتبر نیست." }, { status: 400, headers: noStore });
  }
  const input = body as Record<string, unknown>;
  if (typeof input.document_id !== "string" || !UUID.test(input.document_id)
    || typeof input.review_status !== "string" || !reviewStatuses.has(input.review_status)
    || (input.note !== undefined && input.note !== null && typeof input.note !== "string")) {
    return NextResponse.json({ error: "شناسه مدرک یا تصمیم بررسی معتبر نیست." }, { status: 400, headers: noStore });
  }
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 1000) return NextResponse.json({ error: "توضیح بررسی نباید بیش از ۱۰۰۰ نویسه باشد." }, { status: 400, headers: noStore });
  const { data, error } = await context.supabase.rpc("review_sports_member_identity_document", {
    p_document_id: input.document_id, p_tenant_id: context.tenantId,
    p_review_status: input.review_status, p_note: note || null,
  });
  if (error) {
    const status = error.code === "P0002" ? 404 : error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: status === 404 ? "مدرک در سازمان فعال پیدا نشد." : "ثبت نتیجه بررسی مدرک انجام نشد." }, { status, headers: noStore });
  }
  return NextResponse.json({ decision: data }, { headers: noStore });
}
