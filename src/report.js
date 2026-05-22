export function renderMarkdownReport(result) {
  const lines = [];
  const repo = result.repo;
  const spike = result.stars.spike;

  lines.push(`# Star Autopsy: ${repo.fullName}`);
  lines.push("");
  lines.push(repo.description ? `> ${repo.description}` : "> No repository description.");
  lines.push("");
  lines.push(`Generated: ${result.generatedAt}`);
  lines.push("");

  lines.push("## Verdict");
  if (spike) {
    const triggerText = result.triggers.length > 0
      ? result.triggers.map((trigger) => trigger.title).join("; ")
      : "No likely public trigger found yet";
    lines.push(`The strongest sampled spike was **${spike.count} stars on ${spike.date}**, about **${spike.score}x** the previous sampled baseline. ${triggerText}.`);
  } else {
    lines.push("No star spike could be detected from the sampled stargazer data.");
  }
  lines.push("");

  lines.push("## Repo Snapshot");
  lines.push("");
  lines.push(`- URL: ${repo.url}`);
  lines.push(`- Stars: ${formatNumber(repo.stars)}`);
  lines.push(`- Forks: ${formatNumber(repo.forks)}`);
  lines.push(`- Language: ${repo.language ?? "Unknown"}`);
  lines.push(`- License: ${repo.license ?? "Unknown"}`);
  lines.push(`- Topics: ${repo.topics.length ? repo.topics.join(", ") : "None"}`);
  lines.push(`- Last push: ${repo.pushedAt}`);
  lines.push("");

  lines.push("## Star Timeline");
  lines.push("");
  lines.push(`Sampled latest stargazers: ${formatNumber(result.sample.stargazers)} (${Math.round(result.sample.estimatedCoverage * 100)}% of all stars, capped by --max-star-pages=${result.sample.maxStarPages}).`);
  lines.push(`Last 24h in sample: ${formatNumber(result.stars.last24h)}`);
  lines.push(`Last 7d in sample: ${formatNumber(result.stars.last7d)}`);
  lines.push("");
  lines.push("```text");
  lines.push(renderSparkline(result.stars.dailySeries));
  lines.push("```");
  lines.push("");

  lines.push("## Likely Triggers");
  lines.push("");
  if (result.triggers.length === 0) {
    lines.push("- No trigger matched the current collectors.");
  } else {
    for (const trigger of result.triggers) {
      const link = trigger.url ? ` [source](${trigger.url})` : "";
      lines.push(`- **${trigger.confidence} confidence**: ${trigger.title} (${trigger.evidence}) at ${trigger.at}.${link}`);
    }
  }
  lines.push("");

  lines.push("## Nearby Events");
  lines.push("");
  lines.push("### Releases");
  appendEvents(lines, result.events.releases.slice(0, 5), (release) => {
    return `${release.publishedAt ?? release.createdAt} - [${release.name}](${release.url})`;
  });
  lines.push("");
  lines.push("### README commits");
  appendEvents(lines, result.events.readmeCommits.slice(0, 5), (commit) => {
    return `${commit.date} - [${escapeMarkdown(commit.message.split("\n")[0])}](${commit.url})`;
  });
  lines.push("");
  lines.push("### Hacker News mentions");
  appendEvents(lines, result.events.hackerNewsMentions.slice(0, 5), (mention) => {
    return `${mention.createdAt} - [${escapeMarkdown(mention.title)}](${mention.hnUrl}) (${mention.points} points, ${mention.comments} comments)`;
  });
  lines.push("");

  lines.push("## Replicable Playbook");
  lines.push("");
  for (const item of result.playbook) {
    lines.push(`- ${item}`);
  }
  lines.push("");

  lines.push("## Notes");
  lines.push("");
  lines.push("- Public GitHub stargazer data is paginated; this report samples the latest pages unless you increase `--max-star-pages`.");
  lines.push("- GitHub Traffic referrers are not public, so external attribution is inferred from public events.");
  lines.push("- Hacker News lookup uses public Algolia-indexed HN stories as a practical MVP collector.");
  lines.push("");

  return lines.join("\n");
}

function appendEvents(lines, events, render) {
  if (events.length === 0) {
    lines.push("- None found.");
    return;
  }
  for (const event of events) {
    lines.push(`- ${render(event)}`);
  }
}

function renderSparkline(series) {
  if (series.length === 0) return "No sampled star data.";
  const max = Math.max(...series.map((point) => point.count), 1);
  return series.slice(-30).map((point) => {
    const width = Math.max(1, Math.round((point.count / max) * 28));
    return `${point.date} ${String(point.count).padStart(4, " ")} ${"█".repeat(width)}`;
  }).join("\n");
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value ?? 0);
}

function escapeMarkdown(value) {
  return String(value ?? "").replaceAll("[", "\\[").replaceAll("]", "\\]");
}
