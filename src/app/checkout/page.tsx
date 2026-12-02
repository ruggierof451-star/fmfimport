import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { CheckoutForm } from "@/components/checkout-form";
import { getPricingSettings } from "@/lib/settings";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isNewsletterSubscribedAction } from "@/lib/newsletter-actions";

// Pagina personale o di servizio: fuori da Google.
export const metadata = { title: "Checkout", robots: { index: false, follow: false } };

export default async function CheckoutPage() {
  const [settings, user] = await Promise.all([getPricingSettings(), getCurrentUser()]);
  const [defaultAddress, newsletterSubscribed] = await Promise.all([
    user ? prisma.address.findFirst({ where: { userId: user.id, isDefault: true } }) : null,
    user ? isNewsletterSubscribedAction(user.email) : Promise.resolve(false),
  ]);

  return (
    <>
      <Header />
      <CheckoutForm
        invoiceVatRateBps={settings.invoiceVatRateBps}
        isReseller={user?.role === "RESELLER"}
        isLoggedIn={!!user}
        initialNewsletterSubscribed={newsletterSubscribed}
        prefill={
          user
            ? {
                email: user.email,
                companyName: user.companyName ?? "",
                vatNumber: user.vatNumber ?? "",
                sdiCode: user.sdiCode ?? "",
                ...(defaultAddress
                  ? {
                      firstName: defaultAddress.fullName.split(" ")[0] ?? "",
                      lastName: defaultAddress.fullName.split(" ").slice(1).join(" "),
                      street: defaultAddress.street,
                      postalCode: defaultAddress.postalCode,
                      city: defaultAddress.city,
                      province: defaultAddress.province,
                      phone: defaultAddress.phone ?? "",
                    }
                  : {}),
              }
            : undefined
        }
      />
      <Footer />
    </>
  );
}
