import { NextRequest, NextResponse } from "next/server";
import { resolveTenant } from "@/lib/tenancy/resolve-tenant";
import { canCreateResult, canReadResults } from "@/lib/tenancy/permissions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canReadResults(context.role)) return NextResponse.json({ error: "اجازه مشاهده نتایج را ندارید." }, { status: 403 });

  const { data, error } = await context.supabase.from("sports_results")
    .select("id,member_id,event_id,score,rank,notes,created_at,is_public,published_at")
    .eq("tenant_id", context.tenantId).order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "دریافت نتایج ناموفق بود." }, { status: 500 });
  return NextResponse.json({ results: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: NextRequest) {
  const context = await resolveTenant(req);
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });
  if (!canCreateResult(context.role)) return NextResponse.json({ error: "اجازه ثبت نتیجه ندارید." }, { status: 403 });

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "ساختار اطلاعات نتیجه معتبر نیست." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  if (typeof input.member_id !== "string" || !UUID.test(input.member_id) ||
      typeof input.event_id !== "string" || !UUID.test(input.event_id)) {
    return NextResponse.json({ error: "شناسه عضو و رویداد معتبر نیست." }, { status: 400 });
  }

  const score = input.score == null || input.score === "" ? null : Number(input.score);
  const rank = input.rank == null || input.rank === "" ? null : Number(input.rank);
  const notes = typeof input.notes === "string" ? input.notes.trim() : null;
  if (score !== null && (!Number.isFinite(score) || Math.abs(score) > 999999999)) {
    return NextResponse.json({ error: "امتیاز یا رکورد باید عدد معتبر باشد." }, { status: 400 });
  }
  if (rank !== null && (!Number.isSafeInteger(rank) || rank < 1)) {
    return NextResponse.json({ error: "رتبه باید یک عدد صحیح بزرگ‌تر از صفر باشد." }, { status: 400 });
  }
  if (notes !== null && notes.length > 2000) {
    return NextResponse.json({ error: "توضیحات نباید بیش از ۲۰۰۰ نویسه باشد." }, { status: 400 });
  }

  const { data, error } = await context.supabase.from("sports_results").insert({
    tenant_id: context.tenantId, member_id: input.member_id, event_id: input.event_id, score, rank, notes,
  }).select("id,member_id,event_id,score,rank,notes,is_public,published_at").single();

  if (error) return NextResponse.json({ error: "ثبت نتیجه ناموفق بود؛ ارتباط عضو و رویداد با سازمان را بررسی کنید." }, { status: 400 });
  return NextResponse.json({ result: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(req: NextRequest) {
 const context=await resolveTenant(req); if(!context.ok) return NextResponse.json({error:context.error},{status:context.status});
 if(context.role!=="owner"&&context.role!=="admin") return NextResponse.json({error:"اجازه اصلاح نتیجه را ندارید."},{status:403});
 const body:unknown=await req.json().catch(()=>null); if(!body||typeof body!=="object"||Array.isArray(body)) return NextResponse.json({error:"درخواست معتبر نیست."},{status:400});
 const input=body as Record<string,unknown>; if(typeof input.id!=="string"||!UUID.test(input.id)) return NextResponse.json({error:"شناسه نتیجه معتبر نیست."},{status:400});
 const score=input.score==null||input.score===""?null:Number(input.score), rank=input.rank==null||input.rank===""?null:Number(input.rank);
 const notes=typeof input.notes==="string"?input.notes.trim():null;
 if(score!==null&&(!Number.isFinite(score)||Math.abs(score)>999999999)) return NextResponse.json({error:"امتیاز معتبر نیست."},{status:400});
 if(rank!==null&&(!Number.isSafeInteger(rank)||rank<1)) return NextResponse.json({error:"رتبه معتبر نیست."},{status:400});
 if(notes!==null&&notes.length>2000) return NextResponse.json({error:"توضیحات بیش از حد طولانی است."},{status:400});
 const update:Record<string,unknown>={score,rank,notes};
 if(typeof input.member_id==="string"&&UUID.test(input.member_id)) update.member_id=input.member_id;
 if(typeof input.event_id==="string"&&UUID.test(input.event_id)) update.event_id=input.event_id;
 const {data,error}=await context.supabase.from("sports_results").update(update).eq("id",input.id).eq("tenant_id",context.tenantId).select("id,member_id,event_id,score,rank,notes").maybeSingle();
 if(error) return NextResponse.json({error:"اصلاح نتیجه انجام نشد؛ ارتباط عضو و رویداد را بررسی کنید."},{status:400});
 if(!data) return NextResponse.json({error:"نتیجه در سازمان فعال پیدا نشد."},{status:404});
 return NextResponse.json({result:data},{headers:{"Cache-Control":"private, no-store"}});
}
