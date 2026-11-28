// Public address, robots rules and link-preview metadata. Values come from config/app.json (web.site) and env.
import type { Metadata, MetadataRoute, Viewport } from "next";
import { webConfig } from "./config";
import type { Lang, Translate } from "./i18n";

export const siteConfig = webConfig.site;

/** The public origin: KEKAL_SITE_URL, else the config url. Trailing slashes dropped; must be http(s). */
export function siteUrl(env: Record<string, string | undefined> = process.env): URL {
  const raw = (env.KEKAL_SITE_URL ?? "").trim() || siteConfig.url;
  const url = new URL(raw.replace(/\/+$/, ""));
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error(`site url must be http(s): ${raw}`);
  return url;
}

/** Every crawler may read pages but not the API; link-preview bots get their own group with the same rule. */
export function robotsFile(env: Record<string, string | undefined> = process.env): MetadataRoute.Robots {
  const disallow = [...siteConfig.disallow];
  return {
    rules: [
      { userAgent: [...siteConfig.previewBots], allow: "/", disallow },
      { userAgent: "*", allow: "/", disallow },
    ],
    host: siteUrl(env).origin,
  };
}

/** Browser bar colour (config web.site.themeColor, kept equal to the --paper token). Icons: app/icon.svg, app/apple-icon.png. */
export const siteViewport: Viewport = { themeColor: siteConfig.themeColor };

export interface ManifestIcon {
  size: number;
  purpose: string;
}

/** Public path of a manifest icon (apps/web/public/icons, drawn by brand/render-icons.mjs). */
export const manifestIconPath = (icon: ManifestIcon): string => `/icons/${icon.purpose === "maskable" ? "maskable" : "icon"}-${icon.size}.png`;

/**
 * The web app manifest (config web.site.manifest): lets Android install the site, and is what the Android app
 * (apps/android) is built from. Name and description in `lang`; both colours are the paper colour of the pages.
 */
export function webManifest(t: Translate, lang: Lang): MetadataRoute.Manifest {
  const m = siteConfig.manifest;
  return {
    name: t("meta.title"),
    short_name: t("app.name"),
    description: t("meta.description"),
    lang,
    start_url: m.startUrl,
    scope: "/",
    display: m.display as "standalone",
    background_color: siteConfig.themeColor,
    theme_color: siteConfig.themeColor,
    icons: m.icons.map((icon) => ({
      src: manifestIconPath(icon),
      sizes: `${icon.size}x${icon.size}`,
      type: "image/png",
      purpose: icon.purpose as "any" | "maskable",
    })),
  };
}

const ogLocale: Record<Lang, string> = { en: "en_US", ms: "ms_MY" };

/** Path of the committed card (app/opengraph-image.png, served by the Next.js file convention). */
export const ogImagePath = "/opengraph-image.png";

/**
 * Title, description and the Open Graph / Twitter fields. The card is listed here with its locale alt text, so the
 * file convention (which only takes alt from a .alt.txt file) does not replace it.
 */
export function pageMetadata(t: Translate, lang: Lang, env: Record<string, string | undefined> = process.env): Metadata {
  const title = t("meta.title");
  const description = t("meta.description");
  const images = [
    { url: ogImagePath, width: siteConfig.ogImage.width, height: siteConfig.ogImage.height, alt: t("meta.ogAlt") },
  ];
  return {
    metadataBase: siteUrl(env),
    title,
    description,
    openGraph: {
      type: "website",
      siteName: t("app.name"),
      title,
      description,
      locale: ogLocale[lang],
      alternateLocale: Object.entries(ogLocale)
        .filter(([l]) => l !== lang)
        .map(([, v]) => v),
      images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
