import { z } from "astro/zod";

// GitHub can report errors beside partial data, with HTTP status 200.
const errorsSchema = z.object({ errors: z.array(z.unknown()).min(1) });

/** The reason to reject a GitHub response that reports errors, or undefined when it reports none. */
export function reportedErrors(response: unknown): string | undefined {
  const failed = errorsSchema.safeParse(response);
  return failed.success
    ? `GitHub reported errors: ${JSON.stringify(failed.data.errors)}`
    : undefined;
}

/** Sends a query to GitHub's GraphQL API, with the token in GITHUB_TOKEN, and returns the response unchecked. */
export async function fetchGitHub(
  query: string,
  variables?: Record<string, string | null>,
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
