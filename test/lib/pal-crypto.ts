import { beforeAll, beforeEach } from "bun:test";
import { resolve } from "node:path";

const CRATE = resolve(import.meta.dir, "../../crates/pal-crypto");
const BINARY = resolve(
  CRATE,
  "target/release",
  process.platform === "win32" ? "pal-crypto.exe" : "pal-crypto"
);

/** Builds crates/pal-crypto once per file and points every test at that binary. */
export function usePalCrypto(): void {
  beforeAll(() => {
    const build = Bun.spawnSync(["cargo", "build", "--release", "--locked"], {
      cwd: CRATE,
      stderr: "pipe",
    });
    if (build.exitCode !== 0) throw new Error(build.stderr.toString());
  }, 600_000);

  beforeEach(() => {
    process.env.PAL_CRYPTO_BIN = BINARY;
  });
}
