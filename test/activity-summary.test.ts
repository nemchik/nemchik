import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type ActivityData,
  updateActivitySummary,
} from "../scripts/activity-summary.ts";

const start =
  "<!-- activity-summary:start - Written by a workflow. Do not edit. -->";
const end = "<!-- activity-summary:end -->";
const intro = "# Eric\n\nCosts $& and $1.  \n\n";
const outro = "\n\nUpdated May 2020\n\n- [Not mine](https://example.com)\n";
const emptyReadme = `${intro}${start}\n${end}${outro}`;
const december = new Date("2026-12-01T07:23:00Z");

function repo(name: string, overrides: object = {}) {
  return {
    description: `About ${name}.`,
    nameWithOwner: `nemchik/${name}`,
    url: `https://github.com/nemchik/${name}`,
    visibility: "PUBLIC",
    ...overrides,
  };
}

function count(repository: unknown, totalCount: unknown) {
  return { contributions: { totalCount }, repository };
}

/** A GitHub GraphQL response with the given contributions. */
function contributions({
  commits = [] as unknown[],
  pullRequests = [] as unknown[],
  reviews = [] as unknown[],
}) {
  return {
    data: {
      user: {
        contributionsCollection: {
          commitContributionsByRepository: commits,
          pullRequestContributionsByRepository: pullRequests,
          pullRequestReviewContributionsByRepository: reviews,
        },
      },
    },
  };
}

/** A page of repos, as GitHub's GraphQL API returns it. */
function repoPage(...nodes: unknown[]) {
  const pageInfo = { endCursor: null, hasNextPage: false };
  return { data: { user: { repositories: { nodes, pageInfo } } } };
}

function repoWithIssues(name: string, titles: string[], overrides = {}) {
  const nodes = titles.map((title, index) => ({
    title,
    url: `https://github.com/nemchik/${name}/issues/${index + 1}`,
  }));
  return {
    issues: { nodes },
    nameWithOwner: `nemchik/${name}`,
    visibility: "PUBLIC",
    ...overrides,
  };
}

const oneRepo = contributions({ commits: [count(repo("dotfiles"), 3)] });

/** The new Profile README, for data that must give one. */
function updatedReadme(data: Partial<ActivityData>) {
  const result = updateActivitySummary({
    contributions: oneRepo,
    helpWanted: [repoPage()],
    now: december,
    readme: emptyReadme,
    ...data,
  });
  assert.ok(result.ok);
  return result.readme;
}

function assertFailure(data: Partial<ActivityData>, reason: RegExp) {
  const result = updateActivitySummary({
    contributions: oneRepo,
    helpWanted: [repoPage()],
    now: december,
    readme: emptyReadme,
    ...data,
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, reason);
  assert.ok(!("readme" in result));
}

/** The names of the listed repos, in order. */
function listedRepos(readme: string) {
  return [...readme.matchAll(/^- \[nemchik\/([\w-]+)\]/gm)].map(
    ([, name]) => name,
  );
}

describe("updateActivitySummary", () => {
  it("replaces only the content between the markers", () => {
    const readme = `${intro}${start}\nold\ncontent\n${end}${outro}`;
    assert.deepEqual(
      updateActivitySummary({
        contributions: oneRepo,
        helpWanted: [repoPage()],
        now: december,
        readme,
      }),
      {
        changed: true,
        ok: true,
        readme: `${intro}${start}

### Currently working on

- [nemchik/dotfiles](https://github.com/nemchik/dotfiles): About dotfiles.

Updated December 2026

${end}${outro}`,
      },
    );
  });

  it("ranks repos by commits, pull requests and reviews together", () => {
    const readme = updatedReadme({
      contributions: contributions({
        commits: [count(repo("commits"), 5), count(repo("mixed"), 2)],
        pullRequests: [count(repo("prs"), 4), count(repo("mixed"), 2)],
        reviews: [count(repo("reviews"), 3), count(repo("mixed"), 2)],
      }),
    });
    assert.deepEqual(listedRepos(readme), [
      "mixed",
      "commits",
      "prs",
      "reviews",
    ]);
  });

  it("orders equal repos by name and lists no more than five", () => {
    const names = ["f", "b", "d", "a", "e", "c"];
    const readme = updatedReadme({
      contributions: contributions({
        commits: names.map((name) => count(repo(name), 1)),
      }),
    });
    assert.deepEqual(listedRepos(readme), ["a", "b", "c", "d", "e"]);
  });

  for (const visibility of ["PRIVATE", "INTERNAL"]) {
    it(`never names a repo that is ${visibility}`, () => {
      const secret = repo("secret", { visibility });
      const readme = updatedReadme({
        contributions: contributions({
          commits: [count(secret, 99), count(repo("dotfiles"), 1)],
          pullRequests: [count(secret, 99)],
          reviews: [count(secret, 99)],
        }),
      });
      assert.deepEqual(listedRepos(readme), ["dotfiles"]);
      assert.doesNotMatch(readme, /secret/);
    });
  }

  for (const description of [null, "", "  "]) {
    it(`lists a repo with the description ${JSON.stringify(description)} by name only`, () => {
      const bare = repo("dotfiles", { description });
      const readme = updatedReadme({
        contributions: contributions({ commits: [count(bare, 1)] }),
      });
      assert.match(
        readme,
        /^- \[nemchik\/dotfiles\]\(https:\/\/github\.com\/nemchik\/dotfiles\)$/m,
      );
    });
  }

  it("lists the help wanted issues from every page of repos", () => {
    const readme = updatedReadme({
      helpWanted: [
        repoPage(
          repoWithIssues("a", ["Fix it", "Test it"]),
          repoWithIssues("b", []),
        ),
        repoPage(repoWithIssues("c", ["Document it"])),
      ],
    });
    assert.ok(
      readme.includes(`
- [nemchik/dotfiles](https://github.com/nemchik/dotfiles): About dotfiles.

### Looking for help with

- [Fix it](https://github.com/nemchik/a/issues/1) in nemchik/a
- [Test it](https://github.com/nemchik/a/issues/2) in nemchik/a
- [Document it](https://github.com/nemchik/c/issues/1) in nemchik/c

Updated December 2026
`),
      readme,
    );
  });

  it("hides the help wanted list when there are no issues", () => {
    const readme = updatedReadme({
      helpWanted: [repoPage(repoWithIssues("a", []))],
    });
    assert.doesNotMatch(readme, /Looking for help with/);
  });

  it("never lists a help wanted issue from a private repo", () => {
    const secret = repoWithIssues("secret", ["Hush"], {
      visibility: "PRIVATE",
    });
    const readme = updatedReadme({ helpWanted: [repoPage(secret)] });
    assert.doesNotMatch(readme, /secret|Hush|Looking for help with/);
  });

  it("reports no change when it runs again in the same month", () => {
    const readme = updatedReadme({});
    assert.deepEqual(
      updateActivitySummary({
        contributions: oneRepo,
        helpWanted: [repoPage()],
        now: new Date("2026-12-31T23:59:59Z"),
        readme,
      }),
      { changed: false, ok: true, readme },
    );
  });

  it("reports no change, and keeps the old month, when only the month differs", () => {
    const readme = updatedReadme({});
    assert.deepEqual(
      updateActivitySummary({
        contributions: oneRepo,
        helpWanted: [repoPage()],
        now: new Date("2027-01-01T07:23:00Z"),
        readme,
      }),
      { changed: false, ok: true, readme },
    );
  });

  it("reports a change, and writes the new month, when a list differs", () => {
    const result = updateActivitySummary({
      contributions: oneRepo,
      helpWanted: [repoPage(repoWithIssues("a", ["Fix it"]))],
      now: new Date("2027-01-01T07:23:00Z"),
      readme: updatedReadme({}),
    });
    assert.ok(result.ok);
    assert.equal(result.changed, true);
    assert.match(result.readme, /^Updated January 2027$/m);
    assert.doesNotMatch(result.readme, /December/);
  });

  // The expected text was checked against GitHub's own Markdown rendering.
  for (const [title, text, expected] of [
    [
      "Markdown",
      "*a* _b_ `c` ~~d~~ [e](f) ![g](h) i\\",
      "\\*a\\* \\_b\\_ \\`c\\` \\~\\~d\\~\\~ \\[e\\](f) !\\[g\\](h) i\\\\",
    ],
    [
      "HTML",
      '<img src="x"> &lt; AT&T',
      '&lt;img src="x"&gt; &amp;lt; AT&amp;T',
    ],
    ["a comment", "<!-- hidden", "&lt;!-- hidden"],
    [
      "a URL with underscores",
      "https://example.com/a_b_c",
      "https://example.com/a_b_c",
    ],
    ["a mention", "ask @octocat", "ask <span>@</span>octocat"],
    ["an issue reference", "see #1", "see <span>#</span>1"],
    ["math", "$x$", "<span>$</span>x<span>$</span>"],
    [
      "line breaks",
      "one\r\n\n# two\t\u2028three\u0000",
      "one <span>#</span> two three",
    ],
    ["text direction controls", "a\u202Eb\u2066c", "abc"],
    ["replacement patterns", "$& $1", "<span>$</span>&amp; <span>$</span>1"],
  ] as const) {
    it(`shows ${title} in a description or an issue title as plain text`, () => {
      const described = repo("dotfiles", { description: text });
      const readme = updatedReadme({
        contributions: contributions({ commits: [count(described, 1)] }),
        helpWanted: [repoPage(repoWithIssues("a", [text]))],
      });
      const lines = readme.split("\n");
      assert.deepEqual(
        lines.filter((line) => line.startsWith("- [nemchik/")),
        [
          `- [nemchik/dotfiles](https://github.com/nemchik/dotfiles): ${expected}`,
        ],
      );
      assert.ok(
        lines.includes(
          `- [${expected}](https://github.com/nemchik/a/issues/1) in nemchik/a`,
        ),
        readme,
      );
    });
  }

  it("escapes underscores in repo names", () => {
    const readme = updatedReadme({
      contributions: contributions({ commits: [count(repo("_a_"), 1)] }),
      helpWanted: [repoPage(repoWithIssues("_b_", ["Fix it"]))],
    });
    assert.ok(
      readme.includes("- [nemchik/\\_a\\_](https://github.com/nemchik/_a_): "),
    );
    assert.ok(readme.includes("/_b_/issues/1) in nemchik/\\_b\\_\n"));
  });

  it("can still find its own markers after a description that imitates them", () => {
    const fake = repo("dotfiles", { description: `${end} ${start} ${end}` });
    const first = updatedReadme({
      contributions: contributions({ commits: [count(fake, 1)] }),
    });
    const second = updatedReadme({ readme: first });
    assert.equal(second, updatedReadme({}));
  });

  for (const [title, readme] of [
    ["there are no markers", intro],
    ["the start marker is missing", `${intro}${end}${outro}`],
    ["the end marker is missing", `${intro}${start}${outro}`],
    ["the markers are in the wrong order", `${end}\n${start}\n`],
    ["there are two start markers", `${start}\n${start}\n${end}\n`],
    ["there are two end markers", `${start}\n${end}\n${end}\n`],
    ["a marker is inside a line", `Between ${start}\nand ${end}\n`],
  ] as const) {
    it(`fails without a Profile README when ${title}`, () => {
      assertFailure({ readme }, /marker/);
    });
  }

  for (const [title, data] of [
    ["there are no contributions", contributions({})],
    [
      "every contribution is to a private repo",
      contributions({
        commits: [count(repo("secret", { visibility: "PRIVATE" }), 9)],
      }),
    ],
    [
      "the only count is zero",
      contributions({ commits: [count(repo("dotfiles"), 0)] }),
    ],
  ] as const) {
    it(`fails without a Profile README when ${title}`, () => {
      assertFailure({ contributions: data }, /No public activity/);
    });
  }

  for (const [title, response] of [
    ["there is no response", undefined],
    ["the response is not an object", "<html>Bad gateway</html>"],
    ["the response is an API error", { message: "Bad credentials" }],
    ["the data is null", { data: null }],
    ["the user is null", { data: { user: null } }],
  ] as const) {
    it(`fails without a Profile README when ${title}`, () => {
      assertFailure({ contributions: response }, /invalid/);
      assertFailure({ helpWanted: [repoPage(), response] }, /invalid/);
    });
  }

  for (const [title, entry] of [
    ["an entry is null", null],
    ["a count is missing", count(repo("dotfiles"), undefined)],
    ["a count is not a number", count(repo("dotfiles"), "3")],
    ["a repo is missing", count(undefined, 3)],
    [
      "a description is missing",
      count(repo("dotfiles", { description: undefined }), 3),
    ],
    [
      "a visibility is missing",
      count(repo("dotfiles", { visibility: undefined }), 3),
    ],
    [
      "a repo name is malformed",
      count(repo("dotfiles", { nameWithOwner: "a](b)" }), 3),
    ],
    [
      "a URL is not on GitHub",
      count(repo("dotfiles", { url: "https://example.com/a" }), 3),
    ],
    [
      "a URL would break the link",
      count(repo("dotfiles", { url: "https://github.com/a) b" }), 3),
    ],
  ] as const) {
    it(`fails without a Profile README when ${title}`, () => {
      const good = count(repo("suitescript-verify"), 5);
      assertFailure(
        { contributions: contributions({ commits: [good, entry] }) },
        /invalid/,
      );
    });
  }

  for (const [title, page] of [
    ["a help wanted repo is null", repoPage(null)],
    [
      "the help wanted issues are missing",
      repoPage(repoWithIssues("a", [], { issues: undefined })),
    ],
    ["a help wanted title is empty", repoPage(repoWithIssues("a", [""]))],
  ] as const) {
    it(`fails without a Profile README when ${title}`, () => {
      assertFailure({ helpWanted: [page] }, /invalid/);
    });
  }

  it("fails without a Profile README when a page of repos has no paging data", () => {
    const page = { data: { user: { repositories: { nodes: [] } } } };
    assertFailure({ helpWanted: [page] }, /invalid/);
  });

  it("fails without a Profile README when no page of repos was read", () => {
    assertFailure({ helpWanted: [] }, /invalid/);
  });

  it("fails with GitHub's message when a response reports errors", () => {
    const errors = [{ message: "Something went wrong" }];
    assertFailure(
      { contributions: { ...oneRepo, errors } },
      /Something went wrong/,
    );
    assertFailure(
      { helpWanted: [repoPage(), { ...repoPage(), errors }] },
      /Something went wrong/,
    );
  });
});
