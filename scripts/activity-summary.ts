// Updates the Activity summary in the Profile README from GitHub. It needs a token in GITHUB_TOKEN:
//   GITHUB_TOKEN=$(gh auth token) npm run activity-summary

import { readFile, writeFile } from "node:fs/promises";
import { z } from "astro/zod";

const readmeFile = new URL("../README.md", import.meta.url);
const maxDays = 90;
const maxRepos = 5;

const counts = `{
  contributions { totalCount }
  repository { description nameWithOwner url visibility }
}`;

const contributionsQuery = `query ($from: DateTime!, $to: DateTime!) {
  user(login: "nemchik") {
    contributionsCollection(from: $from, to: $to) {
      commitContributionsByRepository(maxRepositories: 100) ${counts}
      pullRequestContributionsByRepository(maxRepositories: 100) ${counts}
      pullRequestReviewContributionsByRepository(maxRepositories: 100) ${counts}
    }
  }
}`;

// GitHub shows a user's permission on a repo only to people with push access to it. So the repos
// "he owns or maintains" are the ones he owns, collaborates on, or has through an organization.
const helpWantedQuery = `query ($after: String) {
  user(login: "nemchik") {
    repositories(
      first: 100
      after: $after
      affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
      ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]
      isArchived: false
      orderBy: { field: NAME, direction: ASC }
      privacy: PUBLIC
    ) {
      nodes {
        issues(
          first: 100
          labels: ["help wanted"]
          orderBy: { field: CREATED_AT, direction: DESC }
          states: OPEN
        ) {
          nodes { title url }
        }
        nameWithOwner
        visibility
      }
      pageInfo { endCursor hasNextPage }
    }
  }
}`;

const nameSchema = z.string().regex(/^[\w.-]+\/[\w.-]+$/);
const urlSchema = z.string().regex(/^https:\/\/github\.com\/[\w./-]+$/);

const repoSchema = z.object({
  description: z.string().nullable(),
  nameWithOwner: nameSchema,
  url: urlSchema,
  visibility: z.string(),
});

const countsSchema = z.array(
  z.object({
    contributions: z.object({ totalCount: z.number() }),
    repository: repoSchema,
  }),
);

const contributionsSchema = z.object({
  data: z.object({
    user: z.object({
      contributionsCollection: z.object({
        commitContributionsByRepository: countsSchema,
        pullRequestContributionsByRepository: countsSchema,
        pullRequestReviewContributionsByRepository: countsSchema,
      }),
    }),
  }),
});

const pageInfoSchema = z.object({
  endCursor: z.string().nullable(),
  hasNextPage: z.boolean(),
});

const helpWantedSchema = z
  .array(
    z.object({
      data: z.object({
        user: z.object({
          repositories: z.object({
            nodes: z.array(
              z.object({
                issues: z.object({
                  nodes: z.array(
                    z.object({ title: z.string().min(1), url: urlSchema }),
                  ),
                }),
                nameWithOwner: nameSchema,
                visibility: z.string(),
              }),
            ),
            pageInfo: pageInfoSchema,
          }),
        }),
      }),
    }),
  )
  .min(1);

const nextPageSchema = z.object({
  data: z.object({
    user: z.object({ repositories: z.object({ pageInfo: pageInfoSchema }) }),
  }),
});

const activitySchema = z.object({
  contributions: contributionsSchema,
  helpWanted: helpWantedSchema,
});

// GitHub can report errors beside partial data, with HTTP status 200.
const errorsSchema = z.object({ errors: z.array(z.unknown()).min(1) });

export interface ActivityData {
  /** GitHub's response with the contribution counts. */
  contributions: unknown;
  /** GitHub's responses with the repos and their help wanted issues, one for each page. */
  helpWanted: unknown[];
  now: Date;
  readme: string;
}

export type SummaryResult =
  | { changed: boolean; ok: true; readme: string }
  | { ok: false; reason: string };

/** The public repos with the most contributions, most first. */
function topRepos(repoCounts: z.infer<typeof countsSchema>) {
  const totals = new Map<
    string,
    { repo: z.infer<typeof repoSchema>; total: number }
  >();
  for (const { contributions, repository } of repoCounts) {
    if (repository.visibility !== "PUBLIC" || contributions.totalCount === 0) {
      continue;
    }
    const name = repository.nameWithOwner;
    const total = (totals.get(name)?.total ?? 0) + contributions.totalCount;
    totals.set(name, { repo: repository, total });
  }
  return [...totals.values()]
    .sort(
      (a, b) =>
        b.total - a.total ||
        a.repo.nameWithOwner.localeCompare(b.repo.nameWithOwner, "en"),
    )
    .slice(0, maxRepos)
    .map(({ repo }) => repo);
}

const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};

/**
 * Makes other people's text show as plain text on one line.
 * GitHub links mentions and issue references, and renders math, even when the character is
 * escaped or written as an entity. A tag around the character stops it.
 * An underscore inside a word is left alone: it has no meaning there, and a backslash in a bare
 * URL breaks the link GitHub makes of it.
 */
function plainText(text: string) {
  return text
    .replace(/[\p{Cc}\s]+/gu, " ")
    .replace(/\p{Bidi_Control}/gu, "")
    .trim()
    .replace(/[&<>]/g, (character) => entities[character] ?? "")
    .replace(/[\\`*[\]~]|(?<![a-z\d])_|_(?![a-z\d])/gi, "\\$&")
    .replace(/[@#$]/g, "<span>$&</span>");
}

/** A heading and its list, or nothing when the list is empty. */
function section(heading: string, items: string[]) {
  return items.length > 0 ? `### ${heading}\n\n${items.join("\n")}\n\n` : "";
}

/** Where the content between the markers starts and ends. Each marker needs its own line. */
function findContent(readme: string) {
  const [start, ...otherStarts] = readme.matchAll(
    /^<!-- activity-summary:start\b.*-->$/gm,
  );
  const [end, ...otherEnds] = readme.matchAll(
    /^<!-- activity-summary:end -->$/gm,
  );
  if (!start || !end || otherStarts.length > 0 || otherEnds.length > 0) {
    return;
  }
  const from = start.index + start[0].length;
  return from < end.index ? { from, to: end.index } : undefined;
}

/**
 * Works out the new Profile README from GitHub's responses, and whether it differs from the
 * current one. Only the content between the markers changes.
 */
export function updateActivitySummary({
  contributions,
  helpWanted,
  now,
  readme,
}: ActivityData): SummaryResult {
  for (const response of [contributions, ...helpWanted]) {
    const failed = errorsSchema.safeParse(response);
    if (failed.success) {
      const errors = JSON.stringify(failed.data.errors);
      return { ok: false, reason: `GitHub reported errors: ${errors}` };
    }
  }
  const parsed = activitySchema.safeParse({ contributions, helpWanted });
  if (!parsed.success) {
    const problems = z.prettifyError(parsed.error);
    return { ok: false, reason: `The data is invalid:\n${problems}` };
  }
  const repos = topRepos(
    Object.values(
      parsed.data.contributions.data.user.contributionsCollection,
    ).flat(),
  );
  if (repos.length === 0) {
    return { ok: false, reason: "No public activity was found." };
  }
  const content = findContent(readme);
  if (!content) {
    const reason =
      "The README needs one start marker and, after it, one end marker, each on its own line.";
    return { ok: false, reason };
  }

  const working = repos.map(({ description, nameWithOwner, url }) => {
    const link = `- [${plainText(nameWithOwner)}](${url})`;
    const about = plainText(description ?? "");
    return about ? `${link}: ${about}` : link;
  });
  const helping = parsed.data.helpWanted
    .flatMap(({ data }) => data.user.repositories.nodes)
    .filter(({ visibility }) => visibility === "PUBLIC")
    .flatMap(({ issues, nameWithOwner }) =>
      issues.nodes.map(
        ({ title, url }) =>
          `- [${plainText(title)}](${url}) in ${plainText(nameWithOwner)}`,
      ),
    );
  const lists = `\n\n${section("Currently working on", working)}${section("Looking for help with", helping)}`;

  // A new month on its own is not a change, so the line says when the lists last changed.
  const current = readme.slice(content.from, content.to);
  if (
    current.startsWith(lists) &&
    /^Updated \w+ \d{4}\n\n$/.test(current.slice(lists.length))
  ) {
    return { changed: false, ok: true, readme };
  }
  const month = now.toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  });
  const summary = `${lists}Updated ${month}\n\n`;
  return {
    changed: true,
    ok: true,
    readme: readme.slice(0, content.from) + summary + readme.slice(content.to),
  };
}

async function fetchGitHub(
  query: string,
  variables: Record<string, string | null>,
): Promise<unknown> {
  const { GITHUB_TOKEN } = process.env;
  const response = await fetch("https://api.github.com/graphql", {
    body: JSON.stringify({ query, variables }),
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}` },
    method: "POST",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub answered with HTTP status ${response.status}.`);
  }
  return response.json();
}

/** Reads every page. It stops at a page without paging data, which then fails the check above. */
async function fetchHelpWanted() {
  const pages: unknown[] = [];
  let after: string | null = null;
  do {
    const page = await fetchGitHub(helpWantedQuery, { after });
    pages.push(page);
    const parsed = nextPageSchema.safeParse(page);
    const pageInfo = parsed.data?.data.user.repositories.pageInfo;
    after = pageInfo?.hasNextPage ? pageInfo.endCursor : null;
  } while (after);
  return pages;
}

if (import.meta.main) {
  const now = new Date();
  const from = new Date(now);
  from.setUTCDate(from.getUTCDate() - maxDays);
  const result = updateActivitySummary({
    contributions: await fetchGitHub(contributionsQuery, {
      from: from.toISOString(),
      to: now.toISOString(),
    }),
    helpWanted: await fetchHelpWanted(),
    now,
    readme: await readFile(readmeFile, "utf8"),
  });
  if (!result.ok) {
    throw new Error(`Kept the current README. ${result.reason}`);
  }
  if (result.changed) {
    await writeFile(readmeFile, result.readme);
  }
  console.log(
    result.changed
      ? "Activity summary updated."
      : "Activity summary unchanged.",
  );
}
