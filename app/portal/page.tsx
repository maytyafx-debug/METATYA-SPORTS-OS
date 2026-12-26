import "./shooting-hall.css";
import Link from "next/link";
import RegistrationForm from "./registration-form";
import PublicSportsFeed from "./public-feed";
import PublicFederationShowcase, { ShootingTopicRotation } from "./public-federation-showcase";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePublicClient } from "@/lib/supabase/public";
export const metadata={title:"هیئت تیراندازی استان ایلام | پورتال رسمی",description:"پایگاه رسمی اطلاع‌رسانی هیئت تیراندازی استان ایلام"};
const shortcuts=[["◎","ثبت نام و عضویت","#registration"],["⌂","معرفی هیئت","#about"],["▤","اخبار و اطلاعیه‌ها","#news"],["♙","ورزشکاران","/portal/athlete"],["▦","مسابقات و تقویم","#calendar"],["▧","گالری تصاویر","#gallery"],["♜","تالار افتخارات","#honors"]];
const Icon=({children}:{children:React.ReactNode})=><span className="shoot-icon" aria-hidden="true">{children}</span>;
export const dynamic = "force-dynamic";

type PublicBoardMember = { position_title: string; full_name: string; position_rank: number };

export default async function PublicSportsPortalPage() {
  let portalStats: { active_members: number; completed_events: number; active_clubs: number } | null = null;
  let boardMembers: PublicBoardMember[] = [];
  const tenantSlug = process.env.SPORTS_PUBLIC_TENANT_SLUG?.trim();

  if (tenantSlug) {
    try {
      const admin = createSupabaseAdminClient();
      const { data: tenant, error: tenantError } = await admin.from("sports_tenants")
        .select("id").eq("slug", tenantSlug).eq("status", "active").maybeSingle();
      if (!tenantError && tenant?.id) {
        const [membersResult, eventsResult, clubsResult] = await Promise.all([
          admin.from("sports_members").select("id", { count: "exact", head: true })
            .eq("tenant_id", tenant.id).eq("status", "active"),
          admin.from("sports_events").select("id", { count: "exact", head: true })
            .eq("tenant_id", tenant.id).eq("status", "completed").eq("is_public", true),
          admin.from("sports_public_directory").select("id", { count: "exact", head: true })
            .eq("tenant_id", tenant.id).eq("entry_type", "club").eq("is_public", true),
        ]);
        if (!membersResult.error && !eventsResult.error && !clubsResult.error &&
            membersResult.count !== null && eventsResult.count !== null && clubsResult.count !== null) {
          portalStats = {
            active_members: membersResult.count,
            completed_events: eventsResult.count,
            active_clubs: clubsResult.count,
          };
        }
      }
    } catch {
      portalStats = null;
    }

    try {
      const publicClient = createSupabasePublicClient();
      const { data, error } = await publicClient.rpc("get_public_sports_board", { p_tenant_slug: tenantSlug });
      if (!error && Array.isArray(data)) boardMembers = data as PublicBoardMember[];
    } catch {
      boardMembers = [];
    }
  }

  return <main className="public-portal shooting-portal" dir="rtl">
<div className="shooting-topline"><div className="shooting-topline-date"><Icon>▦</Icon> <i/><b>ورزش، نشاط، افتخار</b></div><div className="shooting-social"><a href="#contact">➤</a><a href="#contact">◎</a><a href="#contact">▶</a><a href="#contact">◎</a></div><div className="shooting-identity"><div><strong>هیئت تیراندازی استان ایلام</strong><small>ILAM SHOOTING FEDERATION</small></div><span className="shooting-logo">♙<b>◉</b></span></div></div>
<header className="shooting-header"><a className="shooting-search" href="#news"><span>⌕</span><span>جستجو در سایت...</span></a><nav className="shooting-nav"><a href="#home">صفحه اصلی</a><a href="#news">اخبار و اطلاعیه‌ها</a><a href="#calendar">مسابقات</a><a href="/portal/athlete">ورزشکاران</a><a href="#education">آموزش و توسعه</a><a href="#gallery">گالری تصاویر</a><a href="#contact">تماس با ما</a></nav><a className="shooting-admin-entry" href="/login?next=%2Fadmin">ورود مدیران</a></header>
<section className="shooting-hero" id="home"><div className="shooting-hero-photo" role="img" aria-label="تصویر مفهومی سالن تیراندازی"><div className="shooting-photo-glow"/><div className="shooting-target-mark"><span/><span/><span/></div></div><div className="shooting-hero-copy"><span className="shooting-kicker">ILAM PROVINCIAL SHOOTING FEDERATION</span><h1>تیراندازی؛ <em>دقت، تمرکز، قهرمانی</em></h1><p>پایگاه جامع اطلاع‌رسانی، مدیریت مسابقات، معرفی قهرمانان و توسعه ورزش تیراندازی استان ایلام</p><a className="shooting-more" href="#about">اطلاعات بیشتر <b>←</b></a></div><a className="shooting-home-pill" href="#home"><Icon>⌂</Icon> صفحه اصلی</a><div className="shooting-slider-dots"><i/><i/><i/></div></section>
<section className="shooting-shortcuts">{shortcuts.map(([icon,title,href])=><a className="shooting-shortcut" href={href} key={title}><Icon>{icon}</Icon><strong>{title}</strong></a>)}</section>
<section className="shooting-content-grid"><aside className="shooting-events"><h2><Icon>▦</Icon> رویدادهای مهم</h2><PublicSportsFeed section="calendar"/><a href="#calendar" className="shooting-all-link">مشاهده همه رویدادها ←</a></aside><div className="shooting-featured"><article className="shooting-feature-card"><span className="shooting-label">نتایج مسابقات</span><div className="shooting-feature-inner"><div className="shooting-trophy-art">🏆<small>1　2　3</small></div><div><h3>نتایج رسمی مسابقات تیراندازی</h3><p>نتایج ورزشکاران پس از تأیید و انتشار رسمی هیئت.</p><a href="#results">مشاهده نتایج ←</a></div></div></article><article className="shooting-feature-card"><span className="shooting-label">اخبار مهم</span><div className="shooting-feature-inner"><div className="shooting-target-art">◎</div><div><h3>تازه‌ترین اخبار هیئت تیراندازی</h3><p>خبرها و برنامه‌های رسمی ورزش تیراندازی استان.</p><a href="#news">مشاهده خبر ←</a></div></div></article></div><aside className="shooting-services"><h2><Icon>★</Icon> خدمات عمومی</h2><a href="#registration">▦　 ثبت نام در مسابقات</a><a href="/portal/facilities">⌖　 رزرو اماکن ورزشی</a><a href="#contact">♧　 مشاوره و ارتباط با هیئت</a><div className="shooting-motto"><ShootingTopicRotation /></div></aside></section>
<section className="shooting-stats"><div><Icon>♧</Icon><strong>{portalStats ? portalStats.active_members.toLocaleString("fa-IR") : "—"}</strong><span>ورزشکار عضو فعال</span></div><div><Icon>🏆</Icon><strong>{portalStats ? portalStats.completed_events.toLocaleString("fa-IR") : "—"}</strong><span>مسابقه برگزارشده و منتشرشده</span></div><div><Icon>▥</Icon><strong>{portalStats ? portalStats.active_clubs.toLocaleString("fa-IR") : "—"}</strong><span>باشگاه فعال و منتشرشده</span></div><div className="shooting-stats-name"><strong>هیئت تیراندازی استان ایلام</strong><span>آمار بر اساس داده‌های رسمی سازمان</span></div></section>
<section className="shooting-lower-section" id="education"><span className="shooting-kicker">EDUCATION & DEVELOPMENT</span><h2>آموزش و توسعه</h2><p>برنامه‌های آموزشی، توسعه مسیر ورزشکاران، نقش مربیان و داوران و گسترش مشارکت در ورزش تیراندازی استان ایلام.</p><p>برای مشاهده خدمات و پیگیری پرونده ورزشی، به <Link href="/portal/athlete">درگاه ورزشکاران</Link> مراجعه کنید.</p></section><PublicFederationShowcase boardMembers={boardMembers} />
<section className="shooting-lower-section" id="news"><span className="shooting-kicker">LATEST NEWS</span><h2>اخبار و اطلاعیه‌ها</h2><PublicSportsFeed section="news"/></section><section className="shooting-lower-section" id="calendar"><span className="shooting-kicker">COMPETITION CALENDAR</span><h2>مسابقات و تقویم</h2><PublicSportsFeed section="calendar"/></section><section className="shooting-lower-section" id="results"><span className="shooting-kicker">OFFICIAL RESULTS</span><h2>نتایج مسابقات</h2><PublicSportsFeed section="results"/></section><section className="shooting-lower-section" id="directory"><span className="shooting-kicker">CLUBS & CENTERS</span><h2>باشگاه‌ها و مراکز ورزشی</h2><PublicSportsFeed section="directory"/></section>
<section className="public-registration shooting-registration" id="registration"><div className="public-registration-copy"><span className="shooting-kicker">MEMBERSHIP SERVICES</span><h2>ثبت‌نام و عضویت</h2><p>ارسال درخواست اولیه عضویت؛ ثبت نهایی پس از بررسی و تأیید مسئول مجاز انجام می‌شود.</p></div><RegistrationForm/></section><section className="shooting-lower-section" id="contact"><span className="shooting-kicker">CONTACT</span><h2>ارتباط با هیئت</h2><p>اطلاعات تماس رسمی پس از ثبت و تأیید در سامانه نمایش داده خواهد شد.</p><Link href="/portal/athlete">ورود به پنل ورزشکاران ←</Link></section><footer className="shooting-footer"><strong>هیئت تیراندازی استان ایلام</strong><span>ILAM SHOOTING FEDERATION · POWERED BY METATYA SPORTS OS</span></footer></main>}
