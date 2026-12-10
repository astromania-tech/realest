import { redirect } from "next/navigation";

export default function LegacyOwnerListPropertyPage() {
  redirect("/listings/new");
}
