import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";

const noStore = { "Cache-Control": "private, no-store" };
const managers = new Set(["owner", "admin", "staff"]);
const types = new Set(["sports_hall", "gym", "field", "court", "pool", "other"]);

export async function GET(request: NextRequest) {
  const context = await resolveTenant(request);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status, headers: noStore });
  const { data, error } = await context.supabase.from("sports_facilities")
    .select("id,name,facility_type,address,capacity,description,status,created_at")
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
  if (name.length < 2 || name.length > 160 || !types.has(facilityType) ||
      (address !== null && address.length > 500) || (description !== null && description.length > 2000) ||
      (capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 1))) {
    return NextResponse.json({ error: "نام، نوع، ظرفیت یا توضیحات سالن معتبر نیست." }, { status: 400, headers: noStore });
  }

  const { data, error } = await context.supabase.from("sports_facilities").insert({
    tenant_id: context.tenantId, name, facility_type: facilityType, address, description,
    capacity, created_by: context.user.id,
  }).select("id,name,facility_type,address,capacity,status,created_at").single();
  if (error) return NextResponse.json({ error: "ثبت سالن انجام نشد." }, { status: 400, headers: noStore });
  return NextResponse.json({ facility: data }, { status: 201, headers: noStore });
}
