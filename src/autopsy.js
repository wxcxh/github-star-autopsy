import { GitHubClient, parseRepo } from "./github.js";
import { searchHackerNewsMentions } from "./hackernews.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function runAutopsy(target, options = {}) {
  const { owner, repo } = parseRepo(target);
  const github = new GitHubClient();
  const maxStarPages = Number.isFinite(options.maxStarPages) ? options.maxStarPages : 10;

  const repoInfo = await github.getRepo(owner, repo);
  const [stargazers, releases, readmeCommits, hackerNewsMentions] = await Promise.all([
    github.getRecentStargazers(owner, repo, { maxPages: maxStarPages }),
    github.getReleases(owner, repo),
    github.getReadmeCommits(owner, repo, repoInfo.default_branch),
    options.includeHackerNews === false
      ? Promise.resolve([])
      : searchHackerNewsMentions({ owner, repo }),
  ]);

  const starAnalysis = analyzeStars(stargazers, repoInfo.stargazers_count);
  const triggers = inferTriggers({
    spike: starAnalysis.spike,
    releases,
    readmeCommits,
    hackerNewsMentions,
  });

  return {
    generatedAt: new Date().toISOString(),
    repo: normalizeRepo(repoInfo),
    sample: {
      stargazers: stargazers.length,
      maxStarPages,
      estimatedCoverage: repoInfo.stargazers_count
        ? Math.min(1, stargazers.length / repoInfo.stargazers_count)
        : 0,
    },
    stars: starAnalysis,
    events: {
      releases: releases.map(normalizeRelease),
      readmeCommits,
      hackerNewsMentions,
    },
    triggers,
    playbook: buildPlaybook(triggers),
  };
}

function normalizeRepo(repo) {
  return {
    fullName: repo.full_name,
    description: repo.description,
    url: repo.html_url,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssues: repo.open_issues_count,
    language: repo.language,
    topics: repo.topics ?? [],
    createdAt: repo.created_at,
    updatedAt: repo.updated_at,
    pushedAt: repo.pushed_at,
    defaultBranch: repo.default_branch,
    license: repo.license?.spdx_id ?? null,
  };
}

function normalizeRelease(release) {
  return {
    name: release.name || release.tag_name,
    tag: release.tag_name,
    createdAt: release.created_at,
    publishedAt: release.published_at,
    url: release.html_url,
    prerelease: release.prerelease,
    draft: release.draft,
  };
}

function analyzeStars(stargazers, totalStars) {
  const sorted = [...stargazers].sort((a, b) => new Date(a.starredAt) - new Date(b.starredAt));
  const dailyBuckets = bucketByDay(sorted.map((item) => item.starredAt));
  const hourlyBuckets = bucketByHour(sorted.map((item) => item.starredAt));
  const dailySeries = Object.entries(dailyBuckets)
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const spike = detectSpike(dailySeries);
  const last24h = countSince(sorted, Date.now() - DAY_MS);
  const last7d = countSince(sorted, Date.now() - 7 * DAY_MS);

  return {
    totalStars,
    sampledStars: sorted.length,
    firstSampledStarAt: sorted[0]?.starredAt ?? null,
    latestSampledStarAt: sorted.at(-1)?.starredAt ?? null,
    last24h,
    last7d,
    dailySeries,
    hourlySeries: Object.entries(hourlyBuckets)
      .map(([hour, count]) => ({ hour, count }))
      .sort((a, b) => a.hour.localeCompare(b.hour)),
    spike,
  };
}

function bucketByDay(dates) {
  return dates.reduce((buckets, value) => {
    const key = value.slice(0, 10);
    buckets[key] = (buckets[key] ?? 0) + 1;
    return buckets;
  }, {});
}

function bucketByHour(dates) {
  return dates.reduce((buckets, value) => {
    const key = value.slice(0, 13) + ":00:00Z";
    buckets[key] = (buckets[key] ?? 0) + 1;
    return buckets;
  }, {});
}

function countSince(sorted, timestamp) {
  return sorted.filter((item) => new Date(item.starredAt).getTime() >= timestamp).length;
}

function detectSpike(dailySeries) {
  if (dailySeries.length === 0) {
    return null;
  }

  let best = null;
  for (let index = 0; index < dailySeries.length; index += 1) {
    const window = dailySeries.slice(Math.max(0, index - 14), index).map((point) => point.count);
    const baseline = median(window);
    const count = dailySeries[index].count;
    const score = count / Math.max(baseline, 1);
    const candidate = {
      date: dailySeries[index].date,
      count,
      baseline,
      score: Number(score.toFixed(2)),
    };
    if (!best || candidate.score > best.score || candidate.count > best.count) {
      best = candidate;
    }
  }

  return best;
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function inferTriggers({ spike, releases, readmeCommits, hackerNewsMentions }) {
  if (!spike) return [];

  const spikeStart = new Date(`${spike.date}T00:00:00.000Z`).getTime();
  const beforeSpike = spikeStart - 2 * DAY_MS;
  const afterSpike = spikeStart + 1 * DAY_MS;
  const triggers = [];

  const hn = hackerNewsMentions.find((mention) => {
    const time = new Date(mention.createdAt).getTime();
    return time >= beforeSpike && time <= afterSpike;
  });
  if (hn) {
    triggers.push({
      type: "hacker-news",
      confidence: hn.points >= 50 ? "high" : "medium",
      title: "Hacker News mention near the spike",
      evidence: `${hn.points} 分，${hn.comments} 条评论`,
      url: hn.hnUrl,
      at: hn.createdAt,
    });
  }

  const release = releases.find((item) => {
    const time = new Date(item.published_at ?? item.created_at).getTime();
    return time >= beforeSpike && time <= afterSpike;
  });
  if (release) {
    triggers.push({
      type: "release",
      confidence: release.prerelease ? "medium" : "high",
      title: `Release ${release.name || release.tag_name} near the spike`,
      evidence: release.prerelease ? "预发布发生在爆发期附近" : "正式版本发布发生在爆发期附近",
      url: release.html_url,
      at: release.published_at ?? release.created_at,
    });
  }

  const readme = readmeCommits.find((commit) => {
    const time = new Date(commit.date).getTime();
    return time >= beforeSpike && time <= spikeStart;
  });
  if (readme) {
    triggers.push({
      type: "readme",
      confidence: scoreReadmeCommit(readme.message),
      title: "README changed before the spike",
      evidence: firstLine(readme.message),
      url: readme.url,
      at: readme.date,
    });
  }

  if (triggers.length === 0 && spike.count >= 20 && spike.score >= 3) {
    triggers.push({
      type: "unattributed-spike",
      confidence: "low",
      title: "Star spike detected, but no public trigger matched yet",
      evidence: `${spike.date} 新增 ${spike.count} 个 Stars，约为基线的 ${spike.score} 倍`,
      url: null,
      at: `${spike.date}T00:00:00.000Z`,
    });
  }

  return triggers.sort((a, b) => confidenceRank(b.confidence) - confidenceRank(a.confidence));
}

function scoreReadmeCommit(message) {
  const text = message.toLowerCase();
  const strongWords = ["demo", "gif", "quickstart", "install", "benchmark", "readme", "docs"];
  return strongWords.some((word) => text.includes(word)) ? "medium" : "low";
}

function firstLine(value) {
  return value.split("\n")[0].trim();
}

function confidenceRank(value) {
  return { high: 3, medium: 2, low: 1 }[value] ?? 0;
}

function buildPlaybook(triggers) {
  const playbook = [];
  if (triggers.some((trigger) => trigger.type === "readme")) {
    playbook.push("重点复查爆发前的 README diff；标题、安装命令、截图、Demo 和对比说明往往是可复用的转化杠杆。");
  }
  if (triggers.some((trigger) => trigger.type === "release")) {
    playbook.push("把 release notes、README 更新和社区发布节奏放在同一天，而不是分散上线。");
  }
  if (triggers.some((trigger) => trigger.type === "hacker-news")) {
    playbook.push("研究 Hacker News 标题和高赞评论；它们通常能暴露真正传播出去的项目定位。");
  }
  if (playbook.length === 0) {
    playbook.push("当前公开来源不足以解释这次涨星，下一步应补充 Reddit、Product Hunt、技术 newsletter 和 X 的外部线索。");
  }
  return playbook;
}
