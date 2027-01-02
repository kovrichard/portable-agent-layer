import { fixLayout } from "./fix-layout";
import { runHook } from "./run-hook";

const exitCode = runHook(["bun", "run", "gates"], fixLayout);
process.exit(exitCode);
