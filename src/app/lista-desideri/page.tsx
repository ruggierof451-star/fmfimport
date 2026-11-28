import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { WishlistPageClient } from "@/components/wishlist-page-client";

// Pagina personale (dipende dal browser del visitatore): fuori da Google.
export const metadata = { title: "Lista desideri", robots: { index: false, follow: false } };

export default function WishlistPage() {
  return (
    <>
      <Header />
      <main className="wrap page" style={{ gap: 20, paddingTop: 20 }}>
        <h1 style={{ fontSize: 26, fontWeight: 600 }}>Lista desideri</h1>
        <WishlistPageClient />
      </main>
      <Footer />
    </>
  );
}
