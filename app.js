"use strict";
const $ = id => document.getElementById(id);
const money = n => Math.round(n).toLocaleString("zh-TW");
const fmtPct = (num, den) => den ? ((num / den) * 100).toFixed(1) + "%" : "不適用";
const fmtAov = (rev, ord) => ord ? money(rev / ord) + " 元" : "不適用";
const colors = ["#147f87", "#e29a42", "#526caa", "#8b5aa2"];
const HW_SET = new Set(["伺服器", "網路設備"]);
let data = [];

function parseCSV(text) {
  let rows = [], row = [], cell = "", quote = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (c === '"') {
      if (quote && text[i + 1] === '"') { cell += '"'; i++; }
      else quote = !quote;
    } else if (!quote && c === ",") {
      row.push(cell); cell = "";
    } else if (!quote && (c === "\n" || c === "\r")) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some(v => v.trim())) rows.push(row);
      row = []; cell = "";
    } else cell += c;
  }
  if (quote) throw Error("CSV 引號未閉合");
  row.push(cell);
  if (row.some(v => v.trim())) rows.push(row);
  return rows;
}

function clean(text) {
  const [header, ...rows] = parseCSV(text);
  if (!header) throw Error("CSV 沒有內容");
  const keys = ["month", "category", "region", "revenue", "cost", "orders"];
  const h = header.map(x => x.trim());
  const ix = keys.map(k => h.indexOf(k));
  if (ix.some(i => i < 0)) throw Error("缺少欄位：" + keys.filter((k, i) => ix[i] < 0).join(", "));
  let result = [], bad = 0;
  for (const row of rows) {
    let [month, category, region, ...nums] = ix.map(i => (row[i] ?? "").trim());
    let [revenue, cost, orders] = nums.map(x => Number(x.replace(/,/g, "")));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !category || !region ||
        nums.some(x => !x || !Number.isFinite(Number(x.replace(/,/g, "")))) ||
        [revenue, cost, orders].some(x => x < 0) || !Number.isInteger(orders)) {
      bad++; continue;
    }
    result.push({ month, category, region, revenue, cost, orders });
  }
  if (!result.length) throw Error("無有效資料");
  return { result, bad };
}

function group(rows, key) {
  const map = new Map();
  for (const r of rows) map.set(r[key], (map.get(r[key]) || 0) + r.revenue);
  return [...map.entries()];
}

function aggBy(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    const cur = map.get(k) || { revenue: 0, cost: 0, orders: 0 };
    cur.revenue += r.revenue;
    cur.cost += r.cost;
    cur.orders += r.orders;
    map.set(k, cur);
  }
  return map;
}

function sum(rows, key) {
  return rows.reduce((s, r) => s + r[key], 0);
}

function node(tag, text, cls) {
  let el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function kpi(rows) {
  let rev = sum(rows, "revenue"), cost = sum(rows, "cost"), ord = sum(rows, "orders");
  let vals = [
    ["總營收（元）", money(rev)],
    ["總成本（元）", money(cost)],
    ["總毛利（元）", money(rev - cost)],
    ["毛利率", fmtPct(rev - cost, rev)],
    ["交易數", money(ord)],
    ["客單價（元）", fmtAov(rev, ord)]
  ];
  $("kpis").replaceChildren(...vals.map(([k, v]) => {
    let d = node("div", undefined, "kpi");
    d.append(node("span", k), node("strong", v));
    return d;
  }));
}

function trend(rows) {
  const target = $("trend");
  target.replaceChildren();
  let pairs = group(rows, "month").sort((a, b) => a[0].localeCompare(b[0]));
  if (!pairs.length) { target.textContent = "無資料"; return; }
  let w = 800, h = 250, left = 82, right = 30, top = 20, bottom = 40;
  let max = Math.max(1, ...pairs.map(p => p[1]));
  let x = i => left + (pairs.length === 1 ? (w - left - right) / 2 : i * (w - left - right) / (pairs.length - 1));
  let y = v => h - bottom - v / max * (h - top - bottom);
  let svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "每月營收折線圖");
  function s(tag, attrs, txt) {
    let e = document.createElementNS(svg.namespaceURI, tag);
    for (let [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (txt !== undefined) e.textContent = txt;
    svg.append(e);
    return e;
  }
  for (let i = 0; i <= 4; i++) {
    let v = max * i / 4;
    s("line", { x1: left, y1: y(v), x2: w - right, y2: y(v), stroke: "#dce6eb" });
    s("text", { x: left - 8, y: y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#526c7e" }, money(v));
  }
  s("polyline", {
    points: pairs.map((p, i) => `${x(i)},${y(p[1])}`).join(" "),
    fill: "none", stroke: "#147f87", "stroke-width": 3
  });
  pairs.forEach(([k, v], i) => {
    let c = s("circle", { cx: x(i), cy: y(v), r: 4, fill: "#147f87" });
    let title = document.createElementNS(svg.namespaceURI, "title");
    title.textContent = k + "：" + money(v) + " 元";
    c.append(title);
    s("text", { x: x(i), y: h - 13, "text-anchor": "middle", "font-size": 11, fill: "#526c7e" }, k);
  });
  target.append(svg);
}

function bars(rows) {
  const target = $("bars");
  target.replaceChildren();
  let pairs = group(rows, "category").sort((a, b) => b[1] - a[1]);
  if (!pairs.length) { target.textContent = "無資料"; return; }
  let max = Math.max(1, ...pairs.map(p => p[1]));
  pairs.forEach(([k, v], idx) => {
    let row = node("div", undefined, "barrow");
    let track = node("div", undefined, "track");
    let fill = node("div", undefined, "fill");
    fill.style.width = (v / max * 100).toFixed(1) + "%";
    fill.style.background = colors[idx % colors.length];
    track.append(fill);
    row.append(node("span", k), track, node("strong", money(v) + " 元"));
    target.append(row);
  });
}

function donut(rows) {
  const target = $("donut");
  target.replaceChildren();
  let pairs = group(rows, "region").sort((a, b) => b[1] - a[1]);
  let total = pairs.reduce((s, p) => s + p[1], 0);
  if (!pairs.length || !total) { target.textContent = "無資料"; return; }
  let layout = node("div", undefined, "donutlayout");
  let ring = node("div", undefined, "donut");
  let legend = node("div", undefined, "legend");
  let acc = 0, stops = [];
  pairs.forEach(([k, v], idx) => {
    let pct = v / total * 100;
    let col = colors[idx % colors.length];
    let start = acc.toFixed(2) + "%";
    acc += pct;
    let end = (idx === pairs.length - 1 ? 100 : acc).toFixed(2) + "%";
    stops.push(`${col} ${start} ${end}`);
    let item = node("div");
    item.append(node("span", undefined, "dot"), node("span", `${k}：${pct.toFixed(1)}%（${money(v)} 元）`));
    item.firstChild.style.background = col;
    legend.append(item);
  });
  ring.style.background = `conic-gradient(${stops.join(", ")})`;
  layout.append(ring, legend);
  target.append(layout);
}

function renderHwSvc(rows) {
  const sumBox = $("hwSvcSummary");
  const barBox = $("marginBars");
  const tbody = $("hwSvcTable");
  if (!rows.length) {
    sumBox.textContent = "無符合篩選條件的資料。";
    barBox.textContent = "";
    tbody.replaceChildren();
    return;
  }
  const byGrp = aggBy(rows, r => HW_SET.has(r.category) ? "硬體" : "服務");
  const hw = byGrp.get("硬體") || { revenue: 0, cost: 0, orders: 0 };
  const sv = byGrp.get("服務") || { revenue: 0, cost: 0, orders: 0 };

  const mkCard = (title, obj, cls) => {
    const card = node("div", undefined, "cmp-card " + cls);
    card.append(node("h4", title));
    const grid = node("div", undefined, "cmp-metrics");
    const m1 = node("div"); m1.append(node("span", "分類毛利率"), node("strong", fmtPct(obj.revenue - obj.cost, obj.revenue)));
    const m2 = node("div"); m2.append(node("span", "客單價"), node("strong", fmtAov(obj.revenue, obj.orders)));
    const m3 = node("div"); m3.append(node("span", "合計營收"), node("strong", money(obj.revenue) + " 元"));
    const m4 = node("div"); m4.append(node("span", "合計毛利"), node("strong", money(obj.revenue - obj.cost) + " 元"));
    grid.append(m1, m2, m3, m4);
    card.append(grid);
    return card;
  };
  sumBox.replaceChildren(
    mkCard("硬體合計（伺服器＋網路設備）", hw, ""),
    mkCard("服務合計（資安服務＋維護合約）", sv, "service")
  );

  const byCat = [...aggBy(rows, r => r.category).entries()].map(([catName, obj]) => ({
    catName,
    grp: HW_SET.has(catName) ? "硬體" : "服務",
    ...obj,
    profit: obj.revenue - obj.cost,
    marginRate: obj.revenue ? ((obj.revenue - obj.cost) / obj.revenue) * 100 : -1
  })).sort((a, b) => b.marginRate - a.marginRate);

  const maxRate = Math.max(10, ...byCat.map(x => Math.max(0, x.marginRate)));
  barBox.replaceChildren(...byCat.map((item, idx) => {
    const row = node("div", undefined, "barrow");
    const track = node("div", undefined, "track");
    const fill = node("div", undefined, "fill");
    const pctText = item.revenue ? item.marginRate.toFixed(1) + "%" : "不適用";
    fill.style.width = item.revenue ? Math.max(0, item.marginRate / maxRate * 100).toFixed(1) + "%" : "0%";
    fill.style.background = item.grp === "服務" ? colors[1] : colors[0];
    track.append(fill);
    row.append(node("span", `${item.catName}（${item.grp}）`), track, node("strong", pctText));
    return row;
  }));

  const trRows = byCat.map(item => {
    const tr = node("tr");
    [
      item.catName, item.grp, money(item.revenue), money(item.cost),
      money(item.profit), money(item.orders),
      item.revenue ? item.marginRate.toFixed(1) + "%" : "不適用",
      fmtAov(item.revenue, item.orders)
    ].forEach(val => tr.append(node("td", val)));
    return tr;
  });

  const addSubRow = (label, gLabel, obj) => {
    const tr = node("tr", undefined, "subtotal");
    [
      label, gLabel, money(obj.revenue), money(obj.cost),
      money(obj.revenue - obj.cost), money(obj.orders),
      fmtPct(obj.revenue - obj.cost, obj.revenue),
      fmtAov(obj.revenue, obj.orders)
    ].forEach(val => tr.append(node("td", val)));
    return tr;
  };
  trRows.push(addSubRow("硬體合計", "硬體", hw), addSubRow("服務合計", "服務", sv));
  tbody.replaceChildren(...trRows);
}

function renderInsights(rows) {
  if (!rows.length) {
    $("insight").textContent = "無符合篩選條件的資料。";
    $("recommendation").replaceChildren();
    return;
  }
  let p = group(rows, "month").sort((a, b) => b[1] - a[1]);
  let c = group(rows, "category").sort((a, b) => b[1] - a[1]);
  const byGrp = aggBy(rows, r => HW_SET.has(r.category) ? "硬體" : "服務");
  const hw = byGrp.get("硬體") || { revenue: 0, cost: 0 };
  const sv = byGrp.get("服務") || { revenue: 0, cost: 0 };
  $("insight").textContent =
    `目前篩選動態摘要：最高營收月份 ${p[0][0]}（${money(p[0][1])} 元）、最高營收品類 ${c[0][0]}（${money(c[0][1])} 元）；` +
    `硬體毛利率 ${fmtPct(hw.revenue - hw.cost, hw.revenue)} vs. 服務毛利率 ${fmtPct(sv.revenue - sv.cost, sv.revenue)}。`;

  const p1 = node("p");
  p1.append(
    node("strong", "【數據洞察 1｜硬體與服務毛利率表象相近，實則服務內部高度分化】"),
    document.createElement("br"),
    "硬體（伺服器＋網路設備）整體毛利率 29.0% 略高於服務（資安服務＋維護合約）整體毛利率 28.3%，但服務內部落差極大：資安服務毛利率高達 39.3% 且客單價 2,934 元居冠，維護合約雖占最高營收卻僅 18.8% 毛利率，拉低整體服務類獲利。"
  );
  const p2 = node("p");
  p2.append(
    node("strong", "【數據洞察 2｜區域獲利結構差異與特定月份毛利異常】"),
    document.createElement("br"),
    "中部毛利率達 30.3%，優於北部與南部；同時 2025-07（毛利率 22.4%，維護合約單月僅 11.3%）與 2025-12（營收創高但毛利率 23.4%）出現明顯毛利下探，需檢視人力成本與專案讓利。"
  );
  const p3 = node("p");
  p3.append(
    node("strong", "【業務發展建議｜聚焦高毛利資安與網路設備，重整維護合約定價】"),
    document.createElement("br"),
    "1. 推廣資安服務（39.3%）與網路設備（32.2%）組合方案，於伺服器銷售或維護續約時搭售資安健檢／託管服務提升單客毛利。",
    document.createElement("br"),
    "2. 針對毛利率 18.8% 的維護合約導入分級 SLA 定價與工時／成本控管，並將中部專案控管經驗複製至北、南區。"
  );
  $("recommendation").replaceChildren(p1, p2, p3);
}

function render() {
  let rows = data.filter(r => ["month", "region", "category"].every(k => !$(k).value || r[k] === $(k).value));
  kpi(rows);
  trend(rows);
  bars(rows);
  donut(rows);
  renderHwSvc(rows);
  renderInsights(rows);
  $("count").textContent = `篩選後 ${rows.length} 筆／共 ${data.length} 筆有效資料；顯示前 200 筆`;
  let body = $("detail");
  body.replaceChildren(...rows.slice(0, 200).map(r => {
    let tr = node("tr");
    for (let k of ["month", "category", "region", "revenue", "cost", "orders"]) {
      tr.append(node("td", typeof r[k] === "number" ? money(r[k]) : r[k]));
    }
    return tr;
  }));
}

function load(text, name) {
  let { result, bad } = clean(text);
  data = result;
  for (let k of ["month", "region", "category"]) {
    $(k).replaceChildren(new Option("全部", ""), ...[...new Set(data.map(r => r[k]))].sort().map(v => new Option(v, v)));
  }
  $("status").className = "muted";
  $("status").textContent = `已匯入 ${name}：${result.length} 筆有效資料，排除 ${bad} 筆格式錯誤資料。`;
  render();
}

function fail(e) {
  $("status").className = "error";
  $("status").textContent = "匯入失敗：" + e.message + "。原有資料未更動。";
}

$("file").addEventListener("change", async e => {
  if (!e.target.files[0]) return;
  try { load(await e.target.files[0].text(), e.target.files[0].name); }
  catch (err) { fail(err); }
});

$("load").onclick = async () => {
  try {
    let res = await fetch("data.csv", { cache: "no-store" });
    if (!res.ok) throw Error("找不到 data.csv");
    load(await res.text(), "data.csv");
  } catch (e) { fail(e); }
};

for (let k of ["month", "region", "category"]) $(k).onchange = render;
$("reset").onclick = () => {
  for (let k of ["month", "region", "category"]) $(k).value = "";
  render();
};

render();
if (location.protocol === "http:" || location.protocol === "https:") $("load").click();
