// Digital Asset Links for the Android app (apps/android, a Trusted Web Activity of this site, ADR 0040). The statement
// served at /.well-known/assetlinks.json lets the app with packageName, signed with one of the listed certificates,
// open the site full screen without a browser bar. Values: config/app.json web.android.
import { webConfig } from "./web-config";

export interface AssetLinkStatement {
  relation: string[];
  target: { namespace: "android_app"; package_name: string; sha256_cert_fingerprints: string[] };
}

export interface AndroidConfig {
  packageName: string;
  /** Further apps signed by the same certificates (the native Seeker app, ADR 0041). */
  otherPackageNames?: string[];
  sha256CertFingerprints: string[];
}

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** The assetlinks.json body: one statement per configured app, or none while no fingerprint is configured. */
export function assetLinks(android: AndroidConfig = webConfig.android): AssetLinkStatement[] {
  if (!android.packageName || android.sha256CertFingerprints.length === 0) return [];
  for (const f of android.sha256CertFingerprints) if (!FINGERPRINT.test(f)) throw new Error(`web.android: not a SHA-256 fingerprint: ${f}`);
  return [android.packageName, ...(android.otherPackageNames ?? [])].map((name) => ({
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: name, sha256_cert_fingerprints: [...android.sha256CertFingerprints] },
  }));
}
