import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { createSupabasePublicClient } from "@/lib/supabase/public";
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
    if (error) notFound();
    const row = Array.isArray(data) ? data[0] : data;
    announcement = (row ?? null) as AnnouncementDetail | null;
  } catch {
    notFound();
  }
  if (!announcement) notFound();
  let imageUrl: string | null = null;
  if (announcement.image_path) {
    const supabase = createSupabasePublicClient();
    const { data: signed } = await supabase.storage.from("sports-announcement-images")
      .createSignedUrl(announcement.image_path, 3600);
    imageUrl = signed?.signedUrl ?? null;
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
