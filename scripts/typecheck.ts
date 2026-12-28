// Runs tsc, and runs it again if the Astro content mapper didn't start in time.
// The mapper has a fixed 5 seconds to start, and sometimes misses it. tsc then stops with TS18099 and checks nothing.

import { spawnSync } from "node:child_process";

const attempts = 3;

/** Whether tsc's output reports TS18099 and no other error. */
export function onlyMapperTimedOut(output: string): boolean {
  const codes = output.match(/error TS\d+/g) ?? [];
  return codes.length > 0 && codes.every((code) => code === "error TS18099");
}

if (import.meta.main) {
  const { GITHUB_ACTIONS } = process.env;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    // The shell finds tsc on both Windows and Linux, from the PATH that npm sets.
    const { status, stderr, stdout } = spawnSync(
      "tsc --noEmit --runExternalCode",
      { encoding: "utf8", maxBuffer: Number.POSITIVE_INFINITY, shell: true },
    );
    process.stdout.write(stdout);
    process.stderr.write(stderr);
    process.exitCode = status ?? 1;
    if (status === 0 || !onlyMapperTimedOut(stdout + stderr)) {
      break;
    }
    // GitHub Actions turns a line with this prefix into an annotation.
    const prefix = GITHUB_ACTIONS ? "::warning::" : "";
    console.log(
      `${prefix}The content mapper didn't start in time (TS18099), attempt ${attempt} of ${attempts}.`,
    );
  }
}
