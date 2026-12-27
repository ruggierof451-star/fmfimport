import { redirect } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { CsvImportForm } from "@/components/inv/csv-import-form";

export default async function ImportaPage() {
  if (!(await requirePerm("adjust"))) redirect("/");
  return <CsvImportForm />;
}
