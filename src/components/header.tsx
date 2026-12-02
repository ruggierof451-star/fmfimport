import { getSession } from "@/lib/auth";
import { getPricingSettings } from "@/lib/settings";
import { formatEuro } from "@/lib/pricing";
import { HeaderClient } from "@/components/header-client";
import { isHolidaySeason } from "@/lib/season";

export async function Header({ activeKey = "", transparent }: { activeKey?: string; transparent?: boolean }) {
  const session = await getSession();
  const settings = await getPricingSettings();
  const xmas = isHolidaySeason();
  return (
    <>
      <div className={xmas ? "topbar xmas" : "topbar"}>
        <div className="wrap">
          <span>
            {xmas ? <span className="xflake" aria-hidden="true">❄</span> : null}
            <b>Spedizione gratuita</b> per ordini superiori a {formatEuro(settings.freeShippingThresholdCents)}
            {xmas ? (
              <>
                {" "}
                · <b>Buone feste da FMF Cards</b> <span className="xflake" aria-hidden="true">🎄</span>
              </>
            ) : null}
          </span>
        </div>
      </div>
      <HeaderClient isLoggedIn={!!session} activeKey={activeKey} transparent={transparent} />
    </>
  );
}
