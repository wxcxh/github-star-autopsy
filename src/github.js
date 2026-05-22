const GITHUB_API = "https://api.github.com";

export function parseRepo(input) {
  if (!input) {
    throw new Error("Expected a GitHub repo like owner/repo.");
  }

  const trimmed = input.trim().replace(/\/$/, "");
  const urlMatch = trimmed.match(/github\.com[:/]+([^/]+)\/([^/#?]+)/i);
  const slashMatch = trimmed.match(/^([^/\s]+)\/([^/\s]+)$/);
  const match = urlMatch || slashMatch;

  if (!match) {
    throw new Error(`Could not parse GitHub repo from "${input}".`);
  }

  return {
    owner: match[1],
    repo: match[2].replace(/\.git$/, ""),
  };
}

export class GitHubClient {
  constructor({ token = process.env.GITHUB_TOKEN } = {}) {
    this.token = token;
  }

  async request(path, { accept, searchParams } = {}) {
    const url = new URL(path.startsWith("http") ? path : `${GITHUB_API}${path}`);
    for (const [key, value] of Object.entries(searchParams ?? {})) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, value);
      }
    }

    const headers = {
      "Accept": accept ?? "application/vnd.github+json",
      "User-Agent": "github-star-autopsy",
      "X-GitHub-Api-Version": "2022-11-28",
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const response = await fetch(url, { headers });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`GitHub API ${response.status} for ${url.pathname}: ${body.slice(0, 240)}`);
    }

    return {
      data: await response.json(),
      headers: response.headers,
    };
  }

  async getRepo(owner, repo) {
    const { data } = await this.request(`/repos/${owner}/${repo}`);
    return data;
  }

  async getReleases(owner, repo) {
    const { data } = await this.request(`/repos/${owner}/${repo}/releases`, {
      searchParams: { per_page: 30 },
    });
    return data;
  }

  async getReadmeCommits(owner, repo, branch) {
    const candidates = ["README.md", "readme.md", "README"];
    for (const path of candidates) {
      const { data } = await this.request(`/repos/${owner}/${repo}/commits`, {
        searchParams: { path, sha: branch, per_page: 30 },
      });
      if (data.length > 0) {
        return data.map((commit) => ({
          sha: commit.sha,
          message: commit.commit.message,
          date: commit.commit.author?.date ?? commit.commit.committer?.date,
          url: commit.html_url,
          path,
        }));
      }
    }
    return [];
  }

  async getRecentStargazers(owner, repo, { maxPages = 10 } = {}) {
    const accept = "application/vnd.github.star+json";
    const first = await this.request(`/repos/${owner}/${repo}/stargazers`, {
      accept,
      searchParams: { per_page: 100, page: 1 },
    });

    const lastPage = parseLastPage(first.headers.get("link")) ?? 1;
    const pageCount = Math.max(1, Math.min(maxPages, lastPage));
    const startPage = Math.max(1, lastPage - pageCount + 1);
    const pages = [];

    for (let page = startPage; page <= lastPage; page += 1) {
      if (page === 1) {
        pages.push(first.data);
      } else {
        const { data } = await this.request(`/repos/${owner}/${repo}/stargazers`, {
          accept,
          searchParams: { per_page: 100, page },
        });
        pages.push(data);
      }
    }

    return pages.flat().map((item) => ({
      starredAt: item.starred_at,
      login: item.user?.login,
      url: item.user?.html_url,
      type: item.user?.type,
    })).filter((item) => item.starredAt);
  }
}

function parseLastPage(linkHeader) {
  if (!linkHeader) return undefined;
  const last = linkHeader.split(",").find((part) => part.includes('rel="last"'));
  if (!last) return undefined;
  const match = last.match(/[?&]page=(\d+)/);
  return match ? Number(match[1]) : undefined;
}
