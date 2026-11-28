import type { MetadataRoute } from "next";
import { webConfig } from "@/lib/config";
import { translator, type Lang } from "@/lib/i18n";
import { webManifest } from "@/lib/site";

/** /manifest.webmanifest, in the fallback language: one file serves every visitor (lib/site webManifest). */
export default function manifest(): MetadataRoute.Manifest {
  const lang = webConfig.locales.fallback as Lang;
  return webManifest(translator(lang), lang);
}
