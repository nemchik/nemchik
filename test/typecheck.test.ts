import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { onlyMapperTimedOut } from "../scripts/typecheck.ts";

const timeout =
  "error TS18099: Content mapper '@astrojs/ts-content-mapper' timed out.\n";
const typeError =
  "src/a.ts(1,7): error TS2322: Type 'string' is not assignable to type 'number'.\n";

describe("onlyMapperTimedOut", () => {
  it("accepts TS18099, once or repeated", () => {
    assert.equal(onlyMapperTimedOut(timeout), true);
    assert.equal(onlyMapperTimedOut(timeout + timeout), true);
  });

  it("rejects a type error, alone or beside TS18099", () => {
    assert.equal(onlyMapperTimedOut(typeError), false);
    assert.equal(onlyMapperTimedOut(timeout + typeError), false);
  });

  it("rejects output without an error code", () => {
    assert.equal(onlyMapperTimedOut(""), false);
    assert.equal(onlyMapperTimedOut("tsc: not found\n"), false);
  });
});
