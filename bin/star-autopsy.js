#!/usr/bin/env node
import { runAutopsy } from "../src/autopsy.js";
import { renderMarkdownReport } from "../src/report.js";

const args = process.argv.slice(2);

function printHelp() {
  console.log(`star-autopsy

Find out why a GitHub repo went viral.

Usage:
  star-autopsy <owner/repo|github-url> [options]

Options:
  --json                  Print raw JSON instead of Markdown
  --max-star-pages <n>    Number of latest stargazer pages to inspect (default: 10)
  --no-hn                 Skip Hacker News lookup
  -h, --help              Show help

Environment:
  GITHUB_TOKEN            Optional token for higher GitHub API limits

Examples:
  star-autopsy vercel/next.js
  star-autopsy https://github.com/astral-sh/uv --max-star-pages 20
`);
}

function readOption(name, fallback) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  return args[index + 1] ?? fallback;
}

if (args.includes("-h") || args.includes("--help") || args.length === 0) {
  printHelp();
  process.exit(args.length === 0 ? 1 : 0);
}

const target = args.find((arg) => !arg.startsWith("-"));
const options = {
  includeHackerNews: !args.includes("--no-hn"),
  maxStarPages: Number(readOption("--max-star-pages", "10")),
};

try {
  const result = await runAutopsy(target, options);
  if (args.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(renderMarkdownReport(result));
  }
} catch (error) {
  console.error(`star-autopsy: ${error.message}`);
  process.exit(1);
}
