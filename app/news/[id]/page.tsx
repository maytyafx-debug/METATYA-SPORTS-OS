import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatSportsDateTime } from "@/lib/sports/date-time";
import "@/app/portal/shooting-hall.css";

export const dynamic = "force-dynamic";

type AnnouncementDetail = {
  id: string;
  title: string;
  summary: string;
  body: string;
  category: "news" | "notice" | "general";
  starts_at: string | null;
  expires_at: string | null;
  published_at: string | null;
  image_path: string | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const categoryLabels: Record<AnnouncementDetail["category"], string> = {
  news: "خبر رسمی",
  notice: "اطلاعیه رسمی",
  general: "اطلاع‌رسانی عمومی",
};

export default async function PublicAnnouncementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();

  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();
  if (!tenantSlug) notFound();

  let announcement: AnnouncementDetail | null = null;
  try {
    const supabase = createSupabasePublicClient();
    const { data, error } = await supabase.rpc("get_public_sports_announcement_detail_v2", {
      p_tenant_slug: tenantSlug,
      p_announcement_id: id,
    });
    if (!error) {
      const row = Array.isArray(data) ? data[0] : data;
      announcement = (row ?? null) as AnnouncementDetail | null;
    }
  } catch {
    // Legacy database fallback is handled below.
  }
  if (!announcement) {
    try {
      const admin = createSupabaseAdminClient();
      const { data: tenant, error: tenantError } = await admin.from("sports_tenants")
        .select("id").eq("slug", tenantSlug).eq("status", "active").maybeSingle();
      if (tenantError || !tenant) notFound();
      const legacyColumns = "id,title,summary,body,category,starts_at,expires_at,published_at";
      const withImage = await admin.from("sports_public_announcements")
        .select(legacyColumns + ",image_path")
        .eq("id", id).eq("tenant_id", tenant.id).eq("is_public", true)
        .not("published_at", "is", null).maybeSingle();
      let row: Record<string, unknown> | null = withImage.data as unknown as Record<string, unknown> | null;
      let readError = withImage.error;
      if (readError && (readError.code === "42703" || readError.code === "PGRST204" || readError.code === "PGRST_SCHEMA_CACHE")) {
        const legacy = await admin.from("sports_public_announcements")
          .select(legacyColumns)
          .eq("id", id).eq("tenant_id", tenant.id).eq("is_public", true)
          .not("published_at", "is", null).maybeSingle();
        row = legacy.data as unknown as Record<string, unknown> | null;
        readError = legacy.error;
      }
      if (readError || !row) notFound();
      announcement = {
        id: String(row.id),
        title: String(row.title),
        summary: String(row.summary),
        body: String(row.body),
        category: row.category as AnnouncementDetail["category"],
        starts_at: typeof row.starts_at === "string" ? row.starts_at : null,
        expires_at: typeof row.expires_at === "string" ? row.expires_at : null,
        published_at: typeof row.published_at === "string" ? row.published_at : null,
        image_path: typeof row.image_path === "string" ? row.image_path : null,
      };
    } catch {
      notFound();
    }
  }
  if (!announcement) notFound();
  const now = Date.now();
  if ((announcement.starts_at && Date.parse(announcement.starts_at) > now) ||
      (announcement.expires_at && Date.parse(announcement.expires_at) <= now)) notFound();
  let imageUrl: string | null = null;
  if (announcement.image_path) {
    try {
      const admin = createSupabaseAdminClient();
      const { data: signed } = await admin.storage.from("sports-announcement-images")
        .createSignedUrl(announcement.image_path, 3600);
      imageUrl = signed?.signedUrl ?? null;
    } catch {
      imageUrl = null;
    }
  }

  return (
    <main className="public-portal shooting-portal" dir="rtl">
      <section className="shooting-lower-section public-announcement-detail">
        <Link href="/portal#news" className="public-announcement-back">← بازگشت به اخبار و اطلاعیه‌ها</Link>
        <span className="shooting-kicker">LATEST NEWS · OFFICIAL PUBLICATION</span>
        <p className="public-announcement-category">{categoryLabels[announcement.category]}</p>
        <h1>{announcement.title}</h1>
        {imageUrl && <Image className="public-honor-image" src={imageUrl} alt={announcement.title} width={1200} height={675} unoptimized priority />}
        <p className="public-announcement-summary">{announcement.summary}</p>
        <div className="public-announcement-meta">
          {announcement.published_at && <time dateTime={announcement.published_at}>تاریخ انتشار: {formatSportsDateTime(announcement.published_at)}</time>}
          {announcement.starts_at && <time dateTime={announcement.starts_at}>شروع نمایش: {formatSportsDateTime(announcement.starts_at)}</time>}
        </div>
        <div className="public-announcement-body">{announcement.body}</div>
        <footer className="public-announcement-footer">
          <span>هیئت ورزشی · اطلاع‌رسانی رسمی</span>
          <Link href="/portal#news">مشاهده سایر خبرها</Link>
        </footer>
      </section>
    </main>
  );
}
