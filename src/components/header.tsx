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
          <span style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "nowrap", whiteSpace: "nowrap" }}>
            {xmas ? <span className="xflake" aria-hidden="true">❄</span> : null}
            {xmas ? (
              <b>Buone feste da FMF Cards</b>
            ) : (
              <>
                <b>Spedizione gratuita</b>
                <span className="topbar-long"> per ordini superiori a {formatEuro(settings.freeShippingThresholdCents)}</span>
                <span className="topbar-short"> &gt;{formatEuro(settings.freeShippingThresholdCents)}</span>
              </>
            )}
            {xmas ? <span className="xflake" aria-hidden="true">🎄</span> : null}
          </span>
        </div>
      </div>
      <HeaderClient isLoggedIn={!!session} activeKey={activeKey} transparent={transparent} />
    </>
  );
}
