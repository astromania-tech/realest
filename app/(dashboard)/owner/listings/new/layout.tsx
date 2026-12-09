import { redirect } from "next/navigation";

export default function LegacyOwnerListingLayout() {
  redirect("/listings/new");
}
