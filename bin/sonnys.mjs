#!/usr/bin/env node
import { runCli } from '../cli/index.mjs';

runCli(process.argv.slice(2)).catch((err) => {
  console.error(`[sonnys] Error: ${err.message}`);
  process.exit(1);
});
