import { redirect } from "next/navigation";
import { PropertyListingForm } from "@/components/patterns/forms";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/lib/supabase/server";

export default async function NewListingPage() {
  const {
    data: { user },
  } = await getAuthUser();

  if (!user) redirect("/login?redirect=/listings/new");

  const userRecord = await prisma.users.findUnique({
    where: { id: user.id },
    select: { role: true },
  });

  const role = userRecord?.role;
  if (role !== "owner" && role !== "agent") {
    redirect("/");
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="mb-6 text-2xl font-semibold">Create a property listing</h1>
      <PropertyListingForm role={role} />
    </main>
  );
}
