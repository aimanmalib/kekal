"use client";

import Link from "next/link";
import type { Wallet } from "@wallet-standard/base";
import type { Translate } from "@/lib/i18n";
import { MOBILE_WALLET_NAME } from "@/lib/wallet/mobile";
import type { WalletFailure } from "./useWallet";

interface Props {
  t: Translate;
  wallets: Wallet[];
  failed: WalletFailure | null;
  demoOpen: boolean;
  onPick: (w: Wallet) => void;
}

/**
 * Lists the wallets this browser offers; without one, says how to get one and points to the no-wallet demo when it is
 * open. On Android the Mobile Wallet Adapter entry gets a line saying it opens a wallet app on the phone.
 */
export function WalletPicker({ t, wallets, failed, demoOpen, onPick }: Props) {
  return (
    <div className="panel-block wallet-picker">
      <p>{t("wallet.why")}</p>
      {wallets.length === 0 ? (
        <p className="note">
          {demoOpen ? (
            <>
              {t("wallet.none")} <Link href="/demo">{t("wallet.tryDemo")}</Link>
            </>
          ) : (
            t("wallet.nonePending")
          )}
        </p>
      ) : (
        <ul className="wallet-list">
          {wallets.map((w) => (
            <li key={w.name}>
              <button type="button" className="button button-quiet" onClick={() => onPick(w)}>
                {/* Wallet icons are data: URIs the wallet itself provides. */}
                <img src={w.icon} alt="" width={24} height={24} />
                <span>{w.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {wallets.some((w) => w.name === MOBILE_WALLET_NAME) ? <p className="note wallet-hint">{t("wallet.mobileHint")}</p> : null}
      {failed ? (
        <p className="warn" role="alert">
          {t(failed === "no_app" ? "wallet.noApp" : "wallet.failed")}
        </p>
      ) : null}
    </div>
  );
}
