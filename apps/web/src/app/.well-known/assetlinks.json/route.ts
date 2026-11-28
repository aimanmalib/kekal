import { assetLinks } from "@/lib/android";

// Built once with the app: the statement changes only with config/app.json web.android.
export const dynamic = "force-static";

/** Digital Asset Links statement for the Android app (lib/android). */
export function GET(): Response {
  return Response.json(assetLinks());
}
