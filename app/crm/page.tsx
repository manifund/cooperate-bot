import { redirect } from "next/navigation";

// The CRM moved into /admin.
export default function Crm() {
  redirect("/admin");
}
