import { fill, type Translate } from "@/lib/i18n";

interface Props {
  t: Translate;
  /** Each link is left out while its value is null, so the row never points at something that does not exist yet. */
  videoUrl: string | null;
  repoUrl: string | null;
  /** The Android app (the release page with the signed APK); left out while null. */
  androidUrl?: string | null;
  /** Ask Kekal, the public voice agent that explains the project; left out while null. */
  agentUrl?: string | null;
  /** Program address and its explorer page; null while the program is not on the cluster. */
  program: { id: string; explorer: string } | null;
  network: string;
}

/** The short row at the top of the home page: the video, the source code, the Android app, the voice agent and the program, for someone reviewing the project. */
export function JudgeLinks({ t, videoUrl, repoUrl, androidUrl = null, agentUrl = null, program, network }: Props) {
  if (!videoUrl && !repoUrl && !androidUrl && !agentUrl && !program) return null;
  return (
    <nav className="judge-links" aria-label={t("home.judge.label")}>
      <ul>
        {videoUrl ? (
          <li>
            <a href={videoUrl}>{t("home.link.video")}</a>
          </li>
        ) : null}
        {repoUrl ? (
          <li>
            <a href={repoUrl}>{t("home.link.repo")}</a>
          </li>
        ) : null}
        {androidUrl ? (
          <li>
            <a href={androidUrl}>{t("home.link.android")}</a>
          </li>
        ) : null}
        {agentUrl ? (
          <li>
            <a href={agentUrl}>{t("home.link.agent")}</a>
          </li>
        ) : null}
        {program ? (
          <li>
            <a href={program.explorer} title={program.id} target="_blank" rel="noopener noreferrer">
              <span>
                {fill(t("home.judge.program"), { network })} <span className="mono">{shortAddress(program.id)}</span>
              </span>
            </a>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

function shortAddress(id: string): string {
  return id.length > 12 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id;
}
