import { Suspense } from "react";
import { Admin } from "@/components/admin/admin";

export const metadata = { title: "Admin" };

export default function Page() {
  return (
    <Suspense>
      <Admin />
    </Suspense>
  );
}
