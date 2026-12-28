import snapshot from "./pinned-repos.json" with { type: "json" };

/** One GitHub repo in the committed snapshot. GitHub returns null for a repo without a description or a detected language. */
export interface PinnedRepo {
  description: string | null;
  language: string | null;
  /** Owner and name, such as "nemchik/nemchik". */
  name: string;
  url: string;
}

/** The repos pinned on Eric's GitHub profile, in pin order. */
export const pinnedRepos: PinnedRepo[] = snapshot;

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;" };

/** The text of a repo's card. LinkCard renders its description as HTML, so GitHub's text is escaped. */
export function repoCardDescription({
  description,
  language,
}: PinnedRepo): string {
  const text = description?.replace(
    /[&<]/g,
    (character) => escapes[character] ?? character,
  );
  return [text, language && `<span class="repo-language">${language}</span>`]
    .filter(Boolean)
    .join(" ");
}
