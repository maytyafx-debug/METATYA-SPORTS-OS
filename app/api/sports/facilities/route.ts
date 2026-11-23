import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const managers = new Set(["owner", "admin", "staff"]);
const types = new Set(["sports_hall", "gym", "field", "court", "pool", "other"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  const { data, error } = await context.supabase.from("sports_facilities")
    .select("id,name,facility_type,address,capacity,description,status,is_public,public_booking_enabled,created_at")
    .eq("tenant_id", context.tenantId).order("name");
  if (error) return NextResponse.json({ error: "دریافت فهرست سالن‌ها و اماکن ناموفق بود." }, { status: 500, headers: noStore });
  return NextResponse.json({ facilities: data ?? [] }, { headers: noStore });
}

export async function POST(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managers.has(context.role)) return NextResponse.json({ error: "فقط مدیر یا مسئول مجاز می‌تواند سالن ثبت کند." }, { status: 403, headers: noStore });

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار اطلاعات معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const facilityType = typeof input.facility_type === "string" ? input.facility_type : "sports_hall";
  const address = typeof input.address === "string" && input.address.trim() ? input.address.trim() : null;
  const description = typeof input.description === "string" && input.description.trim() ? input.description.trim() : null;
  const capacity = input.capacity == null || input.capacity === "" ? null : Number(input.capacity);
  const isPublic = input.is_public === true;
  const publicBookingEnabled = input.public_booking_enabled === true;
  if (name.length < 2 || name.length > 160 || !types.has(facilityType) ||
      (address !== null && address.length > 500) || (description !== null && description.length > 2000) ||
      (capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 1)) || (publicBookingEnabled && !isPublic)) {
    return NextResponse.json({ error: "نام، نوع، ظرفیت یا توضیحات سالن معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.from("sports_facilities").insert({
    tenant_id: context.tenantId, name, facility_type: facilityType, address, description,
    capacity, is_public: isPublic, public_booking_enabled: publicBookingEnabled, created_by: context.user.id,
  }).select("id,name,facility_type,address,capacity,status,is_public,public_booking_enabled,created_at").single();
  if (error) return NextResponse.json({ error: "ثبت سالن انجام نشد." }, { status: 400, headers: noStore });
  return NextResponse.json({ facility: data }, { status: 201, headers: noStore });
}

export async function PATCH(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  if (!managers.has(context.role)) return NextResponse.json({ error: "فقط مدیر یا مسئول مجاز می‌تواند وضعیت انتشار مکان را تغییر دهد." }, { status: 403, headers: noStore });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "ساختار درخواست معتبر نیست." }, { status: 400, headers: noStore });
  const input = body as Record<string, unknown>;
  const id = input.id;
  const isPublic = input.is_public;
  const publicBookingEnabled = input.public_booking_enabled;
  if (typeof id !== "string" || !UUID.test(id) || typeof isPublic !== "boolean" ||
      typeof publicBookingEnabled !== "boolean" || (publicBookingEnabled && !isPublic)) {
    return NextResponse.json({ error: "شناسه یا تنظیمات انتشار معتبر نیست." }, { status: 400, headers: noStore });
  }
  const { data, error } = await context.supabase.from("sports_facilities")
    .update({ is_public: isPublic, public_booking_enabled: publicBookingEnabled })
    .eq("id", id).eq("tenant_id", context.tenantId)
    .select("id,name,is_public,public_booking_enabled").maybeSingle();
  if (error) return NextResponse.json({ error: "به‌روزرسانی وضعیت انتشار انجام نشد." }, { status: 400, headers: noStore });
  if (!data) return NextResponse.json({ error: "مکان در سازمان فعال پیدا نشد." }, { status: 404, headers: noStore });
  return NextResponse.json({ facility: data }, { headers: noStore });
}
