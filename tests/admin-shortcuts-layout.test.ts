import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const adminPage = readFileSync(new URL("../app/admin/page.tsx", import.meta.url), "utf8");
const globalStyles = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

test("admin shortcuts are grouped into operational domains without dropping routes", () => {
  for (const title of [
    "پرونده اعضا و عضویت",
    "منابع انسانی و توسعه ورزش",
    "مسابقات و عملکرد ورزشی",
    "رسانه، اخبار و ارتباطات",
    "ساختار سازمانی و پشتیبانی",
  ]) assert.ok(adminPage.includes(title), "missing shortcut group: " + title);
  for (const route of [
    'href="/inquiries"', 'href="/admin#athletes"', 'href="/admin/specialists?kind=coach"',
    'href="/admin/specialists?kind=referee"', 'href="/member-access"', 'href="/membership-renewals"',
    'href="/training"', 'href="/portal/account"', 'href="/talent-development"',
    'href="/admin/competition-day"', 'href="/admin#results"', 'href="/admin/gallery"',
    'href="/football/dashboard"', 'href="/volleyball"', 'href="/publication"',
    'href="/announcements"', 'href="/admin/public-contact"', 'href="/public-portal"',
    'href="/portal"', 'href="/directory"', 'href="/honors"', 'href="/admin/board"',
    'href="/facilities"', 'href="/reports"', 'href="/global-sites"',
  ]) assert.ok(adminPage.includes(route), "shortcut route missing: " + route);
});

test("shortcut dropdown is anchored, bounded and responsive", () => {
  assert.match(globalStyles, /\.topbar-menu-panel\.shortcut-menu\{position:absolute/);
  assert.match(globalStyles, /max-height:min\(72vh,680px\)/);
  assert.match(globalStyles, /@media\(max-width:760px\)/);
  assert.match(globalStyles, /grid-template-columns:1fr/);
  assert.match(globalStyles, /overscroll-behavior:contain/);
});
