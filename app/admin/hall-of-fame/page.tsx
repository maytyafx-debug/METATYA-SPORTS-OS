import { redirect } from "next/navigation";

// Compatibility route: all honors and Hall of Fame management now share one workspace.
export default function HallOfFameAdminPage() {
  redirect("/honors");
}
