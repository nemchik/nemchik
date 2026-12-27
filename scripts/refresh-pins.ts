// Updates the pinned repos snapshot from GitHub. It needs a token in GITHUB_TOKEN:
//   GITHUB_TOKEN=$(gh auth token) npm run refresh-pins

import { writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { z } from "astro/zod";
import { type PinnedRepo, pinnedRepos } from "../src/data/pinned-repos.ts";

const snapshotFile = new URL("../src/data/pinned-repos.json", import.meta.url);

const query = `{
  user(login: "nemchik") {
    pinnedItems(first: 6) {
      nodes {
        __typename
        ... on Repository {
          description
          nameWithOwner
          primaryLanguage { name }
          url
        }
      }
    }
  }
}`;

const pinSchema = z.discriminatedUnion("__typename", [
  z.object({ __typename: z.literal("Gist") }),
  z.object({
    __typename: z.literal("Repository"),
    description: z.string().nullable(),
    nameWithOwner: z.string().min(1),
    primaryLanguage: z.object({ name: z.string().min(1) }).nullable(),
    url: z.url(),
  }),
]);

const responseSchema = z.object({
  data: z.object({
    user: z.object({ pinnedItems: z.object({ nodes: z.array(pinSchema) }) }),
  }),
});

// GitHub can report errors beside partial data, with HTTP status 200.
const errorsSchema = z.object({ errors: z.array(z.unknown()).min(1) });

export type RefreshResult =
  | { changed: boolean; ok: true; snapshot: PinnedRepo[] }
  | { ok: false; reason: string };

/**
 * Works out the new snapshot from GitHub's response, and whether it differs from the current one.
 * Pinned gists are skipped, because the Projects section shows only repos.
 */
export function refreshPins(
  response: unknown,
  current: PinnedRepo[],
): RefreshResult {
  const failed = errorsSchema.safeParse(response);
  if (failed.success) {
    const errors = JSON.stringify(failed.data.errors);
    return { ok: false, reason: `GitHub reported errors: ${errors}` };
  }
  const parsed = responseSchema.safeParse(response);
  if (!parsed.success) {
    const problems = z.prettifyError(parsed.error);
    return { ok: false, reason: `The response is invalid:\n${problems}` };
  }
  const snapshot = parsed.data.data.user.pinnedItems.nodes
    .filter((pin) => pin.__typename === "Repository")
    .map((pin) => ({
      description: pin.description,
      language: pin.primaryLanguage?.name ?? null,
      name: pin.nameWithOwner,
      url: pin.url,
    }));
  if (snapshot.length === 0) {
    return { ok: false, reason: "No repos are pinned." };
  }
  return { changed: !isDeepStrictEqual(snapshot, current), ok: true, snapshot };
}

async function fetchPins(): Promise<unknown> {
  const { GITHUB_TOKEN } = process.env;
  const response = await fetch("https://api.github.com/graphql", {
    body: JSON.stringify({ query }),
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}` },
    method: "POST",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub answered with HTTP status ${response.status}.`);
  }
  return response.json();
}

if (import.meta.main) {
  const result = refreshPins(await fetchPins(), pinnedRepos);
  if (!result.ok) {
    throw new Error(`Kept the current snapshot. ${result.reason}`);
  }
  if (result.changed) {
    await writeFile(
      snapshotFile,
      `${JSON.stringify(result.snapshot, null, 2)}\n`,
    );
  }
  console.log(result.changed ? "Snapshot updated." : "Snapshot unchanged.");
}
