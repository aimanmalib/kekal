import type { Metadata } from "next";
import { SiteFrame } from "@/components/SiteFrame";
import { HolderPanel, type PanelSettings } from "@/components/warranty/HolderPanel";
import { WarrantyDetails, WarrantyMissing } from "@/components/warranty/WarrantyDetails";
import { runtimeCluster, webConfig } from "@/lib/config";
import { translator } from "@/lib/i18n";
import { localeMetadata } from "@/lib/page-metadata";
import { relayerAddress } from "@/lib/relay/runtime";
import { requestLang } from "@/lib/request-lang";
import { voiceKey } from "@/lib/voice/elevenlabs";
import { readWarranty } from "@/lib/warranty/read";
import { termsStore } from "@/lib/warranty/terms-store";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await requestLang());
  // A warranty page is for its holder: keep it out of search results.
  return { ...(await localeMetadata()), title: `${t("card.title")} · ${t("app.name")}`, robots: { index: false, follow: false } };
}

export default async function WarrantyPage({ params }: { params: Promise<{ pda: string }> }) {
  const { pda } = await params;
  const lang = await requestLang();
  const t = translator(lang);
  const cluster = runtimeCluster();
  // No program on the cluster means no card exists: say so rather than wait on the network to report "not found".
  const r = cluster.deployed ? await readWarranty(pda, { store: termsStore(), cluster }) : ({ ok: false, reason: "not_deployed" } as const);
  if (!r.ok) {
    return (
      <SiteFrame lang={lang} t={t}>
        <WarrantyMissing reason={r.reason} t={t} />
      </SiteFrame>
    );
  }
  const w = webConfig.warrantyPage;
  const settings: PanelSettings = {
    keyFragment: w.keyFragment,
    storagePrefix: w.storagePrefix,
    pendingKeysMax: w.pendingKeysMax,
    activationRecheck: w.activationRecheck,
    confirmPollMs: w.confirmPollMs,
    confirmTimeoutMs: w.confirmTimeoutMs,
    claimMaxChars: w.claimMaxChars,
    voice: voiceKey() !== null,
    voiceMaxSecs: webConfig.voice.maxClaimSecs,
    countdownMaxSecs: w.countdownMaxSecs,
    issueTypes: w.issueTypes,
    explorerTx: cluster.explorerTx,
    currency: webConfig.currency,
  };
  return (
    <SiteFrame lang={lang} t={t}>
      <WarrantyDetails view={r.view} lang={lang} t={t} now={Math.floor(Date.now() / 1000) + r.view.clockSkew} voice={settings.voice}>
        <HolderPanel view={r.view} lang={lang} relayer={relayerAddress()} settings={settings} />
      </WarrantyDetails>
    </SiteFrame>
  );
}
