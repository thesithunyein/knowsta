import { compare, DAY, parseCandles, priceWindow } from "./replay.mjs?v=1.3.0";
import { importAavePosition, isEthereumAddress } from "./aave.mjs?v=1.3.0";
import { quoteRepayment } from "./uniswap.mjs?v=1.0.0";

const byId = (id) => document.getElementById(id);
const form = byId("loan-form");
const run = form.querySelector("button[type=submit]");
const status = byId("form-status");
const results = byId("results");
const resultNote = byId("result-note");
const chart = byId("chart");
const slider = byId("inspect");
const csvButton = byId("export");
const quotePanel = byId("repayment-quote");
const quotePlan = byId("quote-plan");
const quoteButton = byId("get-quote");
const quoteStatus = byId("quote-status");
const quoteTarget = byId("quote-target");
const quoteInput = byId("quote-input");
const quoteSource = byId("quote-source");
const endDate = byId("end-date");
const trigger = byId("trigger");
const target = byId("target");
const comparePlan = byId("compare-plan");
const planBFields = byId("plan-b");
const capB = byId("cap-b");
const triggerB = byId("trigger-b");
const targetB = byId("target-b");
const addressInput = byId("aave-address");
const importButton = byId("import-position");
const importStatus = byId("import-status");
const positionFields = ["asset", "collateral", "debt", "threshold"];
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const quoteAmount = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const date = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dateLong = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const h = (number) => (number == null ? "—" : number.toFixed(2));
const assets = new Set(["ETH", "BTC", "SOL"]);
const periods = new Set([7, 30, 90]);
let current = null;
let selectedMarker = null;
let chartWidth = 0;
let quoteRequest = 0;
const formSnapshot = () => new URLSearchParams(new FormData(form)).toString();

function endpoint(asset, window) {
  const url = new URL(
    `https://api.exchange.coinbase.com/products/${asset}-USD/candles`,
  );
  url.search = new URLSearchParams({
    granularity: 86400,
    start: new Date(window.start).toISOString(),
    end: new Date(window.end).toISOString(),
  });
  return url;
}

function readForm() {
  const fields = new FormData(form);
  const loan = {
    asset: fields.get("asset"),
    days: Number(fields.get("days")),
    endDate: fields.get("end-date"),
  };
  for (const key of [
    "collateral",
    "debt",
    "threshold",
    "cap",
    "trigger",
    "target",
  ])
    loan[key] = Number(fields.get(key));
  if (
    !assets.has(loan.asset) ||
    !periods.has(loan.days) ||
    !form.checkValidity()
  ) {
    throw new Error("Check the position values and try again.");
  }
  return loan;
}

function verdict({ baseline, capped, alternative }) {
  if (alternative) {
    const a = capped.liquidationDate;
    const b = alternative.liquidationDate;
    if (a === null && b === null)
      return "Both plans stayed at or above the liquidation threshold.";
    if (a === null)
      return "Plan A avoided a breach. Plan B fell below the threshold.";
    if (b === null)
      return "Plan B avoided a breach. Plan A fell below the threshold.";
    if (a === b) return "Both plans fell below the threshold on the same day.";
    return `Plan ${a > b ? "A" : "B"} delayed the breach, but both plans fell below the threshold.`;
  }
  const a = baseline.liquidationDate;
  const b = capped.liquidationDate;
  if (a === null)
    return "Your loan stayed at or above the threshold without a repayment.";
  if (b === null)
    return "This repayment plan kept your loan at or above the threshold.";
  if (a < b) return "This repayment delayed the breach.";
  if (!capped.repayment)
    return "Your loan fell below the threshold before any repayment.";
  return "Your loan still fell below the threshold after the repayment.";
}

function renderStats(data) {
  const stats = [
    ["Lowest health · no repayment", h(data.baseline.minimum)],
    ["Lowest health · with your cap", h(data.capped.minimum)],
    ["Modeled repayment", money.format(data.capped.repayment)],
  ];
  byId("stats").innerHTML = stats
    .map(
      ([title, value]) =>
        `<div class="stat"><span>${title}</span><strong>${value}</strong></div>`,
    )
    .join("");
}

function renderComparison({ loan, planB, baseline, capped, alternative }) {
  const comparison = byId("comparison");
  comparison.hidden = !alternative;
  byId("stats").hidden = Boolean(alternative);
  byId("plan-a-key").textContent = alternative ? "Plan A" : "With your cap";
  byId("plan-b-key").hidden = !alternative;
  if (!alternative) return;

  const breach = (series) =>
    series.liquidationDate === null
      ? "No"
      : date.format(series.liquidationDate);
  const rows = [
    ["Repayment cap", "—", money.format(loan.cap), money.format(planB.cap)],
    [
      "Amount repaid",
      ...[baseline, capped, alternative].map((series) =>
        money.format(series.repayment),
      ),
    ],
    [
      "Repayment day",
      ...[baseline, capped, alternative].map((series) =>
        series.repaymentDate === null ? "—" : date.format(series.repaymentDate),
      ),
    ],
    [
      "Lowest health",
      ...[baseline, capped, alternative].map((series) => h(series.minimum)),
    ],
    ["First breach", ...[baseline, capped, alternative].map(breach)],
  ];
  comparison.innerHTML = `<table class="comparison-table" aria-label="Repayment plan results">
    <thead><tr><th scope="col">Outcome</th><th scope="col">No repay</th><th scope="col">Plan A</th><th scope="col">Plan B</th></tr></thead>
    <tbody>${rows.map(([label, ...values]) => `<tr><th scope="row">${label}</th>${values.map((value) => `<td>${value}</td>`).join("")}</tr>`).join("")}</tbody>
  </table>`;
}

function renderInsight({ loan, capped, planB, alternative }) {
  const insight = byId("result-insight");
  const options = alternative
    ? [
        ["Plan A", capped, loan.cap],
        ["Plan B", alternative, planB.cap],
      ]
    : [["", capped, loan.cap]];
  const notes = options.filter(
    ([, plan]) =>
      plan.liquidationDate !== null &&
      plan.requiredAtRepayment > plan.repayment,
  );
  insight.hidden = notes.length === 0;
  if (insight.hidden) return;

  const heading = document.createElement("strong");
  heading.textContent = "What the selloff would have required";
  const lines = notes.map(([name, plan, cap]) => {
    const line = document.createElement("p");
    const explanation =
      cap < plan.requiredAtRepayment
        ? `That is ${money.format(plan.requiredAtRepayment - cap)} above the cap.`
        : `The cap covered that amount. The plan stopped at its target and repaid ${money.format(plan.repayment)}.`;
    line.textContent = `${name ? `${name}: ` : ""}A repayment of ${money.format(plan.requiredAtRepayment)} on ${date.format(plan.repaymentDate)} would have kept modeled health at or above 1.00 through this replay. ${explanation}`;
    return line;
  });
  const note = document.createElement("small");
  note.textContent =
    "Uses the later prices in this replay. Fees and oracle differences are excluded.";
  insight.replaceChildren(heading, ...lines, note);
}

function renderChart({ candles, baseline, capped, alternative }) {
  chartWidth = chart.clientWidth;
  const width = Math.max(200, chartWidth);
  const top = 16;
  const left = 44;
  const right = width - 15;
  const bottom = 168;
  const values = [
    ...baseline.points,
    ...capped.points,
    ...(alternative?.points ?? []),
  ].filter(Number.isFinite);
  const upper = Math.max(1.1, ...values) * 1.025;
  const lower = Math.min(0.96, ...values) * 0.98;
  const x = (i) => left + (i * (right - left)) / (candles.length - 1);
  const y = (value) =>
    bottom - ((value - lower) * (bottom - top)) / (upper - lower);
  const path = (points) =>
    points
      .filter((value) => value != null)
      .map(
        (value, index) =>
          `${index ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`,
      )
      .join(" ");
  const marks = [0, Math.floor((candles.length - 1) / 2), candles.length - 1];
  const repay = candles.findIndex(
    (candle) => candle.time === capped.repaymentDate,
  );
  const dot =
    repay < 0
      ? ""
      : `<circle cx="${x(repay)}" cy="${y(capped.points[repay])}" r="5" fill="var(--accent)" stroke="var(--panel)" stroke-width="2"/>`;

  const secondLine = alternative
    ? `<path d="${path(alternative.points)}" fill="none" stroke="var(--chart-alternative)" stroke-width="2.5" stroke-dasharray="1 4" stroke-linecap="round" stroke-linejoin="round"/>`
    : "";
  chart.innerHTML = `<svg viewBox="0 0 ${width} 202" role="img" aria-label="Daily low health factor by plan. Use Inspect a day for exact values.">
    <path d="M${left} ${top}V${bottom}H${right}M${left} ${(top + bottom) / 2}H${right}" fill="none" stroke="var(--line)"/>
    <line x1="${left}" y1="${y(1)}" x2="${right}" y2="${y(1)}" stroke="var(--risk)" stroke-dasharray="5 5"/>
    <text x="${left - 8}" y="${y(1) + 4}" text-anchor="end" fill="var(--risk)" font-size="12">1.00</text>
    <text x="${left - 8}" y="${top + 4}" text-anchor="end" fill="var(--muted)" font-size="12">${h(upper)}</text>
    <path d="${path(baseline.points)}" fill="none" stroke="var(--chart-baseline)" stroke-width="2" stroke-linejoin="round"/>
    <path d="${path(capped.points)}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-dasharray="6 3" stroke-linejoin="round"/>
    ${secondLine}
    ${dot}<line id="day-mark" y1="${top}" y2="${bottom}" stroke="var(--chart-baseline)" stroke-opacity=".75"/>
    ${marks.map((index, mark) => `<text x="${x(index)}" y="191" text-anchor="${["start", "middle", "end"][mark]}" fill="var(--muted)" font-size="12">${date.format(candles[index].time)}</text>`).join("")}
  </svg>`;
  selectedMarker = { element: byId("day-mark"), x };
}

function inspectDay() {
  if (!current || !selectedMarker) return;
  const index = Number(slider.value);
  const { candles, baseline, capped, alternative } = current;
  const position = selectedMarker.x(index);
  selectedMarker.element.setAttribute("x1", position);
  selectedMarker.element.setAttribute("x2", position);
  const outcomes = alternative
    ? `Plan A ${h(capped.points[index])} · Plan B ${h(alternative.points[index])}`
    : `With cap ${h(capped.points[index])}`;
  const label = `${dateLong.format(candles[index].time)} UTC · No repay ${h(baseline.points[index])} · ${outcomes}`;
  byId("day-detail").textContent = label;
  slider.setAttribute("aria-valuetext", label);
}

function render(data) {
  byId("results-title").textContent = "Replay results";
  byId("verdict").textContent = verdict(data);
  byId("result-context").textContent =
    `Historical simulation · ${data.loan.asset} · ${data.loan.days} days · ${money.format(data.loan.debt)} debt`;
  const { repayment, repaymentDate } = data.capped;
  const remaining = data.loan.cap - repayment;
  byId("policy-note").textContent = data.alternative
    ? `Plan A trigger ${h(data.loan.trigger)}, target ${h(data.loan.target)}. Plan B trigger ${h(data.planB.trigger)}, target ${h(data.planB.target)}.`
    : repayment > 0
      ? `One repayment on ${date.format(repaymentDate)}. ${money.format(remaining)} of the cap went unused. Target: ${h(data.loan.target)}.`
      : `No repayment occurred. Trigger: ${h(data.loan.trigger)}. Cap: ${money.format(data.loan.cap)}.`;
  renderStats(data);
  renderComparison(data);
  renderInsight(data);
  renderQuoteOptions(data);
  byId("empty").hidden = true;
  byId("result-content").hidden = false;
  renderChart(data);
  slider.max = data.candles.length - 1;
  const event = data.capped.repaymentDate ?? data.baseline.liquidationDate;
  const eventIndex = data.candles.findIndex((candle) => candle.time === event);
  slider.value = eventIndex < 0 ? slider.max : eventIndex;
  inspectDay();
  const link = document.createElement("a");
  link.href = data.url.href;
  link.textContent = "Coinbase Exchange";
  byId("source").replaceChildren(
    `${data.loan.asset}/USD · ${dateLong.format(data.candles[0].time)} – ${dateLong.format(data.candles.at(-1).time)} UTC · `,
    link,
  );
  csvButton.hidden = false;
}

function formatQuoteOutput(cents) {
  return quoteAmount.format(cents / 100);
}

function resetQuote() {
  quoteRequest++;
  quoteButton.disabled = false;
  quoteStatus.textContent = "";
  quoteStatus.dataset.state = "idle";
  quoteInput.textContent = "—";
  quoteSource.hidden = true;
  const cents = Number(quotePlan.value);
  quoteTarget.textContent = cents > 0 ? formatQuoteOutput(cents) : "—";
}

function renderQuoteOptions({ capped, alternative }) {
  const options = [
    ["Plan A", Math.round(capped.repayment * 100)],
    ["Plan B", Math.round((alternative?.repayment ?? 0) * 100)],
  ].filter(([, cents]) => cents > 0);
  quotePlan.replaceChildren(...options.map(([plan, cents]) => {
    const name = alternative ? `${plan} · ` : "";
    return new Option(`${name}${money.format(cents / 100)}`, String(cents));
  }));
  quotePanel.hidden = options.length === 0;
  quotePlan.hidden = options.length < 2;
  byId("quote-plan-label").hidden = quotePlan.hidden;
  resetQuote();
}

quotePlan.addEventListener("change", resetQuote);
quoteButton.addEventListener("click", async () => {
  resetQuote();
  const request = quoteRequest;
  const cents = Number(quotePlan.value);
  quoteButton.disabled = true;
  quoteStatus.dataset.state = "loading";
  quoteStatus.textContent = "Reading Uniswap pools…";
  try {
    const { amountIn, fee, block } = await quoteRepayment(cents);
    if (request !== quoteRequest) return;
    const weth = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 })
      .format(Number(amountIn) / 1e18);
    const usdc = formatQuoteOutput(cents);
    quoteInput.textContent = `≈ ${weth}`;
    quoteStatus.dataset.state = "ready";
    quoteStatus.textContent = `Approximately ${weth} WETH for ${usdc} USDC`;
    const blockLink = document.createElement("a");
    blockLink.href = `https://etherscan.io/block/${block}`;
    blockLink.textContent = `Ethereum block ${block}`;
    quoteSource.replaceChildren(
      `Uniswap v3 · ${fee / 10_000}% pool · `,
      blockLink,
    );
    quoteSource.hidden = false;
  } catch {
    if (request === quoteRequest) {
      quoteStatus.dataset.state = "error";
      quoteStatus.textContent = "Couldn’t get a direct WETH/USDC quote. Try again shortly.";
    }
  } finally {
    if (request === quoteRequest) quoteButton.disabled = false;
  }
});

function changeState(label, isError = false) {
  status.textContent = label;
  status.dataset.error = String(isError);
}

function updateResultNote(message = "") {
  resultNote.textContent = message;
  resultNote.hidden = !message;
}

function hasChangedInputs() {
  return current && current.inputs !== formSnapshot();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const inputs = formSnapshot();
  let completed = false;
  run.disabled = true;
  run.textContent = "Fetching prices…";
  results.setAttribute("aria-busy", "true");
  changeState("Fetching completed daily prices.");
  if (current)
    updateResultNote("Refreshing replay. Previous results are shown below.");

  try {
    const loan = readForm();
    const end = loan.endDate
      ? Date.parse(`${loan.endDate}T00:00:00Z`) + DAY
      : Date.now();
    const window = priceWindow(loan.days, end);
    const url = endpoint(loan.asset, window);
    const planB = comparePlan.checked
      ? {
          cap: capB.valueAsNumber,
          trigger: triggerB.valueAsNumber,
          target: targetB.valueAsNumber,
        }
      : null;
    const candles =
      current?.url.href === url.href
        ? current.candles
        : await loadCandles(url, window);
    current = {
      loan,
      planB,
      candles,
      url,
      inputs,
      ...compare(candles, loan, planB),
    };
    render(current);
    changeState("");
    completed = !hasChangedInputs();
    updateResultNote(
      completed
        ? ""
        : "Inputs changed during the replay. Run again to update these results.",
    );
  } catch (error) {
    const message =
      error instanceof TypeError || error.name === "TimeoutError"
        ? "Couldn’t reach the price provider. Check your connection and try again."
        : error.message;
    changeState(
      current ? `${message} The previous replay is still shown.` : message,
      true,
    );
    if (current)
      updateResultNote("Previous replay. The latest request failed.");
  } finally {
    run.disabled = false;
    run.textContent = "Run replay";
    results.setAttribute("aria-busy", "false");
    if (
      completed &&
      matchMedia("(max-width: 760px)").matches &&
      (document.activeElement === run ||
        document.activeElement === document.body)
    ) {
      results.focus({ preventScroll: true });
      results.scrollIntoView({ block: "start" });
    }
  }
});

async function loadCandles(url, window) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok)
    throw new Error("Couldn’t load market prices. Try again shortly.");
  return parseCandles(await response.json(), window);
}

form.addEventListener("input", (event) => {
  if (
    importStatus.dataset.imported === "true" &&
    positionFields.includes(event.target.id)
  ) {
    importStatus.dataset.imported = "false";
    importStatus.textContent = "You edited the imported values.";
  }
  if (event.target === comparePlan) {
    planBFields.disabled = !comparePlan.checked;
    planBFields.hidden = !comparePlan.checked;
    if (comparePlan.checked && triggerB.value === "") {
      capB.value = byId("cap").value;
      triggerB.value = trigger.value;
      targetB.value = target.value;
    }
  }
  target.setCustomValidity(
    target.valueAsNumber <= trigger.valueAsNumber
      ? "Enter a target above the repay trigger."
      : "",
  );
  targetB.setCustomValidity(
    targetB.valueAsNumber <= triggerB.valueAsNumber
      ? "Enter a target above the repay trigger."
      : "",
  );
  if (current && !run.disabled) {
    const changed = hasChangedInputs();
    changeState(changed ? "Run again to update the results." : "");
    updateResultNote(
      changed
        ? "You changed the inputs. These results are from your previous replay."
        : "",
    );
  }
});

slider.addEventListener("input", inspectDay);
if ("ResizeObserver" in window) {
  new ResizeObserver(() => {
    if (current && chart.clientWidth > 0 && chart.clientWidth !== chartWidth) {
      renderChart(current);
      inspectDay();
    }
  }).observe(chart);
}
form.addEventListener(
  "invalid",
  ({ target: field }) => {
    const advanced = field.closest(".advanced");
    if (advanced) advanced.open = true;
  },
  true,
);
endDate.max = new Date(priceWindow(1).start).toISOString().slice(0, 10);
const requestedAsset = new URLSearchParams(location.search).get("asset");
if (assets.has(requestedAsset)) byId("asset").value = requestedAsset;
comparePlan.disabled = false;
importButton.disabled = false;
run.disabled = false;

async function readPosition() {
  if (importButton.disabled) return;
  const address = addressInput.value.trim();
  if (!isEthereumAddress(address)) {
    importStatus.dataset.error = "true";
    importStatus.textContent = "Enter an Ethereum address starting with 0x.";
    return;
  }
  const start = positionFields.map((id) => byId(id).value).join("|");
  importStatus.dataset.imported = "false";
  importStatus.dataset.error = "false";
  importStatus.textContent = "Reading from Ethereum…";
  importButton.disabled = true;
  try {
    const position = await importAavePosition(address);
    if (
      address !== addressInput.value.trim() ||
      start !== positionFields.map((id) => byId(id).value).join("|")
    ) {
      importStatus.textContent =
        "The position inputs changed. Read the address again to import it.";
      return;
    }
    byId("asset").value = "ETH";
    byId("collateral").value = String(position.collateral);
    byId("debt").value = position.debt.toFixed(2);
    byId("threshold").value = String(position.threshold);
    form.dispatchEvent(new Event("input"));
    const block = document.createElement("a");
    block.href = `https://etherscan.io/block/${position.block}`;
    block.textContent = `block ${position.block}`;
    importStatus.replaceChildren(
      `Imported WETH collateral and ${position.debtAsset} debt. Aave health factor: ${h(position.healthFactor)} · `,
      block,
    );
    importStatus.dataset.imported = "true";
  } catch (error) {
    importStatus.dataset.error = "true";
    importStatus.textContent =
      error instanceof TypeError || error.name === "TimeoutError"
        ? "Couldn’t reach Ethereum. Try again or enter the values manually."
        : error.message;
  } finally {
    importButton.disabled = false;
  }
}

importButton.addEventListener("click", readPosition);
addressInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    readPosition();
  }
});

csvButton.addEventListener("click", () => {
  if (!current) return;
  const { loan, planB, candles, baseline, capped, alternative } = current;
  const compareColumns = alternative
    ? ",plan_b_cap_usd,plan_b_trigger,plan_b_target,plan_b_health,plan_b_repayment_usd,plan_b_breach"
    : "";
  const lines = [
    "date_utc,asset,collateral_units,debt_usd,threshold_percent,cap_usd,open_usd,low_usd,close_usd,baseline_health,capped_health,repayment_usd,baseline_breach,capped_breach,repay_trigger,target_health" +
      compareColumns,
  ];
  candles.forEach(({ time, open, low, close }, index) =>
    lines.push(
      [
        new Date(time).toISOString().slice(0, 10),
        loan.asset,
        loan.collateral,
        loan.debt,
        loan.threshold,
        loan.cap,
        open,
        low,
        close,
        baseline.points[index] ?? "",
        capped.points[index] ?? "",
        time === capped.repaymentDate ? capped.repayment : 0,
        time === baseline.liquidationDate,
        time === capped.liquidationDate,
        loan.trigger,
        loan.target,
        ...(alternative
          ? [
              planB.cap,
              planB.trigger,
              planB.target,
              alternative.points[index] ?? "",
              time === alternative.repaymentDate ? alternative.repayment : 0,
              time === alternative.liquidationDate,
            ]
          : []),
      ].join(","),
    ),
  );
  const file = URL.createObjectURL(
    new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  const anchor = document.createElement("a");
  anchor.href = file;
  anchor.download = `knowsta-${loan.asset.toLowerCase()}-replay.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(file), 1000);
});
