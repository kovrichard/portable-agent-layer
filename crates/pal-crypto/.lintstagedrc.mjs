const commit = process.env.LINT_STAGE === "commit";

// 2026-12-07: the crate's own gates, run in this folder (AGENTS.md: a folder with a Cargo.toml gets its own config)
export default {
  "**/*.{rs,toml,json,yaml}": [
    () => "cargo fmt --check",
    // 2026-12-07: the same structure rules as the TypeScript, from this folder's klint.yaml
    () => "klint",
    () => "cargo clippy --release --all-targets --locked -- -D warnings",
    ...(commit ? [() => "cargo test --release --locked"] : []),
  ],
};
