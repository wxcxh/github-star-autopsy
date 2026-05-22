const form = document.querySelector("#autopsy-form");
const repoInput = document.querySelector("#repo-input");
const pagesInput = document.querySelector("#pages-input");
const hnInput = document.querySelector("#hn-input");
const statusEl = document.querySelector("#status");
const summaryGrid = document.querySelector("#summary-grid");
const reportEl = document.querySelector("#report");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await analyze();
});

async function analyze() {
  const repo = repoInput.value.trim();
  if (!repo) {
    setStatus("请先输入一个 GitHub 仓库。", true);
    return;
  }

  setStatus("正在复盘：拉取公开 GitHub 活动、采样 Stars，并匹配外部事件...");
  summaryGrid.hidden = true;
  reportEl.hidden = true;

  try {
    const params = new URLSearchParams({
      repo,
      maxStarPages: pagesInput.value,
      hn: hnInput.checked ? "true" : "false",
    });
    const response = await fetch(`/api/autopsy?${params}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "分析失败。");
    }

    renderReport(data);
    setStatus(`复盘完成：${new Date(data.generatedAt).toLocaleString()}。`);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function renderReport(data) {
  const spike = data.stars.spike;
  const topTrigger = data.triggers[0];

  text("#metric-stars", formatNumber(data.repo.stars));
  text("#metric-24h", formatNumber(data.stars.last24h));
  text("#metric-spike", spike ? `${spike.score}x` : "-");
  text("#metric-confidence", topTrigger ? translateConfidence(topTrigger.confidence) : "无");

  text("#repo-name", data.repo.fullName);
  text("#repo-description", data.repo.description || "这个仓库暂未填写描述。");
  document.querySelector("#repo-link").href = data.repo.url;
  text("#sample-note", `已采样 ${formatNumber(data.sample.stargazers)} 个 Stars`);

  const verdict = spike
    ? `采样数据中最明显的一次爆发出现在 ${spike.date}：当天新增 ${formatNumber(spike.count)} 个 Stars，约为此前采样基线的 ${spike.score} 倍。`
    : "当前采样数据里没有检测到明显的涨星爆发。";
  text("#verdict-text", verdict);

  renderTags(data.repo.topics);
  renderChart(data.stars.dailySeries, spike?.date);
  renderTriggers(data.triggers);
  renderPlaybook(data.playbook);
  renderEvents("#release-list", data.events.releases.slice(0, 5), (item) => ({
    title: item.name,
    detail: item.prerelease ? "预发布" : item.tag,
    time: item.publishedAt || item.createdAt,
    url: item.url,
  }));
  renderEvents("#readme-list", data.events.readmeCommits.slice(0, 5), (item) => ({
    title: firstLine(item.message),
    detail: item.path,
    time: item.date,
    url: item.url,
  }));
  renderEvents("#hn-list", data.events.hackerNewsMentions.slice(0, 5), (item) => ({
    title: item.title,
    detail: `${formatNumber(item.points)} 分，${formatNumber(item.comments)} 条评论`,
    time: item.createdAt,
    url: item.hnUrl,
  }));

  summaryGrid.hidden = false;
  reportEl.hidden = false;
}

function renderTags(topics) {
  const container = document.querySelector("#topic-tags");
  container.replaceChildren(...(topics.length ? topics : ["暂无 topics"]).slice(0, 10).map((topic) => {
    const el = document.createElement("span");
    el.className = "tag";
    el.textContent = topic;
    return el;
  }));
}

function renderChart(series, spikeDate) {
  const container = document.querySelector("#star-chart");
  const visible = series.slice(-30);
  const max = Math.max(...visible.map((point) => point.count), 1);
  container.style.setProperty("--bars", String(Math.max(visible.length, 1)));
  container.replaceChildren(...visible.map((point) => {
    const bar = document.createElement("div");
    bar.className = point.date === spikeDate ? "bar spike" : "bar";
    bar.style.height = `${Math.max(4, (point.count / max) * 240)}px`;
    bar.dataset.label = `${point.date}: ${point.count} 个 Stars`;
    return bar;
  }));
}

function renderTriggers(triggers) {
  const container = document.querySelector("#trigger-list");
  if (!triggers.length) {
    container.replaceChildren(emptyCard("暂未匹配到明显的公开触发因素。"));
    return;
  }

  container.replaceChildren(...triggers.map((trigger) => eventCard({
    title: `${translateConfidence(trigger.confidence)}置信度：${translateTriggerTitle(trigger)}`,
    detail: trigger.evidence,
    time: trigger.at,
    url: trigger.url,
  })));
}

function renderPlaybook(items) {
  const list = document.querySelector("#playbook-list");
  list.replaceChildren(...items.map((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    return li;
  }));
}

function renderEvents(selector, items, mapper) {
  const container = document.querySelector(selector);
  if (!items.length) {
    container.replaceChildren(emptyCard("暂无记录。"));
    return;
  }
  container.replaceChildren(...items.map((item) => eventCard(mapper(item))));
}

function eventCard({ title, detail, time, url }) {
  const card = document.createElement("div");
  card.className = "event-card";

  const titleEl = url ? document.createElement("a") : document.createElement("strong");
  titleEl.textContent = title || "未命名";
  if (url) {
    titleEl.href = url;
    titleEl.target = "_blank";
    titleEl.rel = "noreferrer";
  }

  const timeEl = document.createElement("time");
  timeEl.textContent = formatDate(time);

  const detailEl = document.createElement("p");
  detailEl.textContent = detail || "";

  card.append(titleEl, timeEl, detailEl);
  return card;
}

function emptyCard(message) {
  const card = document.createElement("div");
  card.className = "event-card";
  const detail = document.createElement("p");
  detail.textContent = message;
  card.append(detail);
  return card;
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

function text(selector, value) {
  document.querySelector(selector).textContent = value;
}

function firstLine(value) {
  return String(value || "").split("\n")[0];
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value || 0);
}

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function translateConfidence(value) {
  return {
    high: "高",
    medium: "中",
    low: "低",
  }[value] || value || "未知";
}

function translateTriggerTitle(trigger) {
  if (trigger.type === "hacker-news") return "Hacker News 在爆发期附近提到了该项目";
  if (trigger.type === "release") return "爆发期附近有版本发布";
  if (trigger.type === "readme") return "爆发前 README 发生了变化";
  if (trigger.type === "unattributed-spike") return "检测到涨星爆发，但暂未找到明确公开来源";
  return trigger.title || "未知触发因素";
}
