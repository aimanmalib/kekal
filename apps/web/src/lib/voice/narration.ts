// The words the warranty page reads aloud (ADR 0038). Pure: built from the same view /w/[pda] renders and locales
// (voice.say.*), with no relative times, so the text only changes when the warranty does and each text is generated once.
import { webConfig } from "../web-config";
import { fill, type Lang, type MessageKey, type Translate } from "../i18n";
import { readTerms } from "../warranty/terms";
import type { WarrantyView } from "../warranty/view";
import { formatDateTime } from "../warranty/format";

function intlTag(lang: Lang): string {
  return (webConfig.locales.intl as Record<string, string>)[lang] ?? lang;
}

/** "25" rather than "25.00", so a voice does not read the zeros out. */
export function spokenAmount(base: string, decimals: number): string {
  const v = BigInt(base);
  const unit = 10n ** BigInt(decimals);
  const whole = (v / unit).toString();
  const frac = (v % unit).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}

/** "26 November 2027": the full month name reads better aloud than "26 Nov 2027". */
export function spokenDate(unix: number, lang: Lang): string {
  return new Intl.DateTimeFormat(intlTag(lang), { day: "numeric", month: "long", year: "numeric" }).format(unix * 1000);
}

export function narration(v: WarrantyView, lang: Lang, t: Translate): string {
  const terms = readTerms(v.terms.json, lang, webConfig.locales.fallback);
  const product = terms.product ?? fill(t("warranty.numbered"), { id: v.warranty.id });
  const status = v.claim?.open ? v.claim.statusKey : v.payout ? v.payout.statusKey : v.warranty.statusKey;
  // Said as words ("test dollars"): read letter by letter, the token symbol is heard as noise.
  const currency = t("voice.currency");
  const parts = [
    fill(t("voice.say.product"), { product }),
    fill(t("voice.say.status"), { status: t(status as MessageKey) }),
    v.payout
      ? fill(t("voice.say.paid"), { amount: spokenAmount(v.payout.amount, v.decimals), currency })
      : fill(t("voice.say.reserve"), {
          reserve: spokenAmount(v.warranty.reserve, v.decimals),
          currency,
          expires: spokenDate(v.warranty.expiresAt, lang),
        }),
  ];
  if (v.next) parts.push(fill(t(`next.${v.next.action}` as MessageKey), { time: formatDateTime(v.next.dueAt - v.clockSkew, lang) }));
  return parts.join(" ").replace(/\.\.+/g, ".").replace(/\s+/g, " ").trim();
}
