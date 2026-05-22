export async function searchHackerNewsMentions({ owner, repo }) {
  const repoUrl = `github.com/${owner}/${repo}`;
  const queries = [
    repoUrl,
    `${owner}/${repo}`,
  ];
  const seen = new Set();
  const mentions = [];

  for (const query of queries) {
    const url = new URL("https://hn.algolia.com/api/v1/search");
    url.searchParams.set("query", query);
    url.searchParams.set("tags", "story");
    url.searchParams.set("hitsPerPage", "10");

    const response = await fetch(url, {
      headers: { "User-Agent": "github-star-autopsy" },
    });
    if (!response.ok) continue;

    const data = await response.json();
    for (const hit of data.hits ?? []) {
      if (seen.has(hit.objectID)) continue;
      seen.add(hit.objectID);
      mentions.push({
        title: hit.title,
        url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
        points: hit.points ?? 0,
        comments: hit.num_comments ?? 0,
        createdAt: hit.created_at,
        hnUrl: `https://news.ycombinator.com/item?id=${hit.objectID}`,
      });
    }
  }

  return mentions.sort((a, b) => b.points - a.points);
}
