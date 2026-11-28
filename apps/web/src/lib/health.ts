import type { RuntimeCluster } from "./config";
import { NO_FUNDS, type Funds } from "./relay/funded";
import { voiceKey } from "./voice/elevenlabs";
import { webConfig } from "./web-config";

export interface Health {
  ok: boolean;
  cluster: string;
  programId: string;
  /** "not_deployed" while the program is not on this cluster (config `deployed: false`). */
  program: "deployed" | "not_deployed";
  dataBackend: string | null;
  keeperLastRun: number | null;
  /** Optional integrations that are live in this deployment. */
  features: string[];
  /** Relayer balance at or above web.health.relayerMinSol; null when its key is not loaded or the RPC did not answer. */
  relayerFunded: boolean | null;
  /** Demo runs the demo seller and the relayer can still pay for (web.health.runCostSol); null when unknown. */
  runsLeft: Funds["runsLeft"];
  balancesSol: Funds["balancesSol"];
  error?: string;
}

export const KEEPER_LAST_RUN_KEY = "keeper_last_run";

/**
 * Optional integrations live in this process. Only those whose code runs here are listed: the Postgres store, the
 * ElevenLabs voice (its key is set on this server) and the Solana Mobile Wallet Adapter entry this server's pages
 * register on Android (web.mobileWallet.enabled).
 */
export function liveFeatures(
  dataBackend: string | null,
  { voice = voiceKey() !== null, mobileWallet = webConfig.mobileWallet.enabled }: { voice?: boolean; mobileWallet?: boolean } = {},
): string[] {
  return [...(dataBackend === "supabase" ? ["supabase"] : []), ...(voice ? ["elevenlabs"] : []), ...(mobileWallet ? ["solana-mobile"] : [])];
}

export async function buildHealth(
  cluster: RuntimeCluster,
  store: { backend: string; getConfig(key: string): Promise<string | null> } | Error,
  funds: () => Promise<Funds> = async () => NO_FUNDS,
): Promise<Health> {
  const { relayerFunded, runsLeft, balancesSol } = await funds();
  const base = {
    cluster: cluster.name,
    programId: cluster.programId,
    program: cluster.deployed ? ("deployed" as const) : ("not_deployed" as const),
    features: liveFeatures(store instanceof Error ? null : store.backend),
    relayerFunded,
    runsLeft,
    balancesSol,
  };
  const down = { ok: false, ...base, dataBackend: null, keeperLastRun: null, error: "data store unavailable" };
  if (store instanceof Error) return down;
  let raw: string | null;
  try {
    raw = await store.getConfig(KEEPER_LAST_RUN_KEY);
  } catch (e) {
    console.error("health: data store", (e as Error).message);
    return down;
  }
  const n = raw === null ? NaN : Number(raw);
  return { ok: true, ...base, dataBackend: store.backend, keeperLastRun: Number.isFinite(n) ? n : null };
}
