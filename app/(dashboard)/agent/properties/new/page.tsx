import { redirect } from "next/navigation";

export default function LegacyAgentPropertyCreatePage() {
  redirect("/listings/new");
}
