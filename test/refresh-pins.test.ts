import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { refreshPins } from "../scripts/refresh-pins.ts";

const swag = {
  __typename: "Repository",
  description: "Nginx webserver and reverse proxy",
  nameWithOwner: "linuxserver/docker-swag",
  primaryLanguage: { name: "Dockerfile" },
  url: "https://github.com/linuxserver/docker-swag",
};
const dockstarter = {
  __typename: "Repository",
  description: "Get started with running apps in Docker.",
  nameWithOwner: "GhostWriters/DockSTARTer",
  primaryLanguage: { name: "Shell" },
  url: "https://github.com/GhostWriters/DockSTARTer",
};

/** A GitHub GraphQL response with the given pins. */
function responseWith(...nodes: unknown[]) {
  return { data: { user: { pinnedItems: { nodes } } } };
}

describe("refreshPins", () => {
  it("turns a valid response into a snapshot in pin order", () => {
    assert.deepEqual(refreshPins(responseWith(swag, dockstarter), []), {
      changed: true,
      ok: true,
      snapshot: [
        {
          description: "Nginx webserver and reverse proxy",
          language: "Dockerfile",
          name: "linuxserver/docker-swag",
          url: "https://github.com/linuxserver/docker-swag",
        },
        {
          description: "Get started with running apps in Docker.",
          language: "Shell",
          name: "GhostWriters/DockSTARTer",
          url: "https://github.com/GhostWriters/DockSTARTer",
        },
      ],
    });
  });

  it("reports no change when the pins match the current snapshot", () => {
    const current = [
      {
        description: "Nginx webserver and reverse proxy",
        language: "Dockerfile",
        name: "linuxserver/docker-swag",
        url: "https://github.com/linuxserver/docker-swag",
      },
    ];
    assert.deepEqual(refreshPins(responseWith(swag), current), {
      changed: false,
      ok: true,
      snapshot: current,
    });
  });

  it("reports a change when only the pin order differs", () => {
    const first = refreshPins(responseWith(swag, dockstarter), []);
    assert.ok(first.ok);
    const second = refreshPins(responseWith(dockstarter, swag), first.snapshot);
    assert.ok(second.ok);
    assert.equal(second.changed, true);
    assert.deepEqual(
      second.snapshot.map(({ name }) => name),
      ["GhostWriters/DockSTARTer", "linuxserver/docker-swag"],
    );
  });

  it("keeps a missing description and language as null", () => {
    const bare = { ...swag, description: null, primaryLanguage: null };
    assert.deepEqual(refreshPins(responseWith(bare), []), {
      changed: true,
      ok: true,
      snapshot: [
        {
          description: null,
          language: null,
          name: "linuxserver/docker-swag",
          url: "https://github.com/linuxserver/docker-swag",
        },
      ],
    });
  });

  it("skips pinned gists", () => {
    const result = refreshPins(responseWith({ __typename: "Gist" }, swag), []);
    assert.ok(result.ok);
    assert.deepEqual(
      result.snapshot.map(({ name }) => name),
      ["linuxserver/docker-swag"],
    );
  });

  for (const [title, response] of [
    ["there are no pins", responseWith()],
    ["only gists are pinned", responseWith({ __typename: "Gist" })],
  ] as const) {
    it(`fails without a snapshot when ${title}`, () => {
      const result = refreshPins(response, []);
      assert.deepEqual(result, { ok: false, reason: "No repos are pinned." });
    });
  }

  for (const [title, response] of [
    ["there is no response", undefined],
    ["the response is not an object", "<html>Bad gateway</html>"],
    ["the response is an API error", { message: "Bad credentials" }],
    ["the data is null", { data: null }],
    ["the user is null", { data: { user: null } }],
    ["the pins are missing", { data: { user: { pinnedItems: {} } } }],
    ["a pin is null", responseWith(swag, null)],
    ["a pin has no type", responseWith(swag, {})],
    ["a name is empty", responseWith({ ...swag, nameWithOwner: "" })],
    ["a URL is invalid", responseWith({ ...swag, url: "docker-swag" })],
    [
      "a description is missing",
      responseWith({ ...swag, description: undefined }),
    ],
    [
      "a language is malformed",
      responseWith({ ...swag, primaryLanguage: "Dockerfile" }),
    ],
  ] as const) {
    it(`fails without a snapshot when ${title}`, () => {
      const result = refreshPins(response, []);
      assert.equal(result.ok, false);
      assert.ok(!("snapshot" in result));
    });
  }

  it("fails with GitHub's message when the response reports errors", () => {
    const result = refreshPins(
      { ...responseWith(swag), errors: [{ message: "Something went wrong" }] },
      [],
    );
    assert.equal(result.ok, false);
    assert.match(result.reason, /Something went wrong/);
  });
});
