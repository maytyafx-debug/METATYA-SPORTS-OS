import { redirect } from "next/navigation";

export default function RefereesDirectoryPage() {
  redirect("/admin/specialists?kind=referee");
}
