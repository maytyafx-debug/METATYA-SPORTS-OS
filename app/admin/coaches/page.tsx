import { redirect } from "next/navigation";

export default function CoachesDirectoryPage() {
  redirect("/admin/specialists?kind=coach");
}
