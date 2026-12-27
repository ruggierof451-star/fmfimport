import { NextResponse, type NextRequest } from "next/server";

/**
 * Link stabile stampato nei QR. Pubblico ma inerte: non legge il database e non mostra nulla,
 * reindirizza soltanto alla scheda privata (che richiede login admin + PIN). Mai modifica le scorte.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return new NextResponse("Non trovato", { status: 404 });
  return NextResponse.redirect(new URL(`/admin/magazzino/q/${token}`, request.url), 307);
}
