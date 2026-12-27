import { NextResponse } from "next/server";
import { requirePerm } from "@/lib/auth";
import { currentRevision } from "@/lib/inventory/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await requirePerm("read"))) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  return NextResponse.json({ rev: await currentRevision() }, { headers: { "Cache-Control": "no-store" } });
}
