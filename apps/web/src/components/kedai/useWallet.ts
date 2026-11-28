"use client";

import { useCallback, useEffect, useState } from "react";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { connectWallet, disconnectWallet, onWalletsChanged, usableWallets } from "@/lib/wallet/standard";
import { registerMobileWallet, walletAppMissing, type MobileWalletIdentity } from "@/lib/wallet/mobile";

export interface Connected {
  wallet: Wallet;
  account: WalletAccount;
}

/** Why the last connect failed: the wallet refused or did not open, or (Mobile Wallet Adapter) no wallet app answered. */
export type WalletFailure = "connect" | "no_app";

/**
 * Wallets present in this browser for `chain`, and the one the visitor connected (kept in memory only). With `mobile`,
 * an Android browser also gets the Mobile Wallet Adapter entry (lib/wallet/mobile); elsewhere that does nothing.
 */
export function useWallet(chain: string, mobile: MobileWalletIdentity | null = null) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [connected, setConnected] = useState<Connected | null>(null);
  const [failed, setFailed] = useState<WalletFailure | null>(null);

  useEffect(() => {
    const read = () => setWallets(usableWallets(chain));
    read();
    return onWalletsChanged(read);
  }, [chain]);

  const name = mobile?.name;
  const uri = mobile?.uri;
  const icon = mobile?.icon;
  useEffect(() => {
    if (name && uri && icon) void registerMobileWallet({ name, uri, icon }, chain);
  }, [chain, name, uri, icon]);

  const connect = useCallback(async (wallet: Wallet) => {
    setFailed(null);
    try {
      setConnected({ wallet, account: await connectWallet(wallet) });
    } catch (e) {
      setFailed(walletAppMissing(e) ? "no_app" : "connect");
    }
  }, []);

  const disconnect = useCallback(async () => {
    if (connected) await disconnectWallet(connected.wallet);
    setConnected(null);
  }, [connected]);

  return { wallets, connected, connect, disconnect, failed };
}
