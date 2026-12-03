import { compare, DAY, parseCandles, priceWindow } from "./replay.mjs?v=1.2.0";

const byId = (id) => document.getElementById(id);
const form = byId("loan-form");
const run = form.querySelector("button[type=submit]");
const status = byId("form-status");
const results = byId("results");
const resultNote = byId("result-note");
const chart = byId("chart");
const slider = byId("inspect");
const csvButton = byId("export");
const endDate = byId("end-date");
const trigger = byId("trigger");
const target = byId("target");
const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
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

function verdict({ baseline, capped }) {
  const a = baseline.liquidationDate;
  const b = capped.liquidationDate;
  if (a === null)
    return "Your position stayed above the liquidation threshold without a repayment.";
  if (b === null)
    return "Your cap would have kept this position above the liquidation threshold.";
  if (a < b) return "Your cap would have delayed a liquidation breach.";
  if (!capped.repayment)
    return "The position hit the threshold before the policy repaid any debt.";
  return "A repayment within your cap would still have left this position exposed.";
}

function renderStats(data) {
  const stats = [
    ["Low without repay", h(data.baseline.minimum)],
    ["Low with your cap", h(data.capped.minimum)],
    ["Modeled repayment", money.format(data.capped.repayment)],
  ];
  byId("stats").innerHTML = stats
    .map(
      ([title, value]) =>
        `<div class="stat"><span>${title}</span><strong>${value}</strong></div>`,
    )
    .join("");
}

function renderChart({ candles, baseline, capped }) {
  chartWidth = chart.clientWidth;
  const width = Math.max(200, chartWidth);
  const top = 16;
  const left = 44;
  const right = width - 15;
  const bottom = 168;
  const values = [...baseline.points, ...capped.points].filter(Number.isFinite);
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
      : `<circle cx="${x(repay)}" cy="${y(capped.points[repay])}" r="5" fill="#242424" stroke="#fafafa" stroke-width="2"/>`;

  chart.innerHTML =
    `<svg viewBox="0 0 ${width} 202" role="img" aria-label="Daily low health factor with and without repayment. Use Inspect a day for exact values.">
    <path d="M${left} ${top}V${bottom}H${right}M${left} ${(top + bottom) / 2}H${right}" fill="none" stroke="#d9d9d7"/>
    <line x1="${left}" y1="${y(1)}" x2="${right}" y2="${y(1)}" stroke="#834740" stroke-dasharray="5 5"/>
    <text x="${left - 8}" y="${y(1) + 4}" text-anchor="end" fill="#834740" font-size="12">1.00</text>
    <text x="${left - 8}" y="${top + 4}" text-anchor="end" fill="#5e5e5e" font-size="12">${h(upper)}</text>
    <path d="${path(baseline.points)}" fill="none" stroke="#777" stroke-width="2" stroke-linejoin="round"/>
    <path d="${path(capped.points)}" fill="none" stroke="#242424" stroke-width="2.5" stroke-dasharray="6 3" stroke-linejoin="round"/>
    ${dot}<line id="day-mark" y1="${top}" y2="${bottom}" stroke="#777" stroke-opacity=".75"/>
    ${marks.map((index, mark) => `<text x="${x(index)}" y="191" text-anchor="${["start", "middle", "end"][mark]}" fill="#5e5e5e" font-size="12">${date.format(candles[index].time)}</text>`).join("")}
  </svg>`;
  selectedMarker = { element: byId("day-mark"), x };
}

function inspectDay() {
  if (!current || !selectedMarker) return;
  const index = Number(slider.value);
  const { candles, baseline, capped } = current;
  const position = selectedMarker.x(index);
  selectedMarker.element.setAttribute("x1", position);
  selectedMarker.element.setAttribute("x2", position);
  const label = `${dateLong.format(candles[index].time)} UTC · Low without repay ${h(baseline.points[index])} · Low with cap ${h(capped.points[index])}`;
  byId("day-detail").textContent = label;
  slider.setAttribute("aria-valuetext", label);
}

function render(data) {
  byId("verdict").textContent = verdict(data);
  byId("result-context").textContent =
    `Historical simulation · ${data.loan.asset} · ${data.loan.days} days · ${money.format(data.loan.debt)} debt`;
  const { repayment, repaymentDate } = data.capped;
  const remaining = data.loan.cap - repayment;
  byId("policy-note").textContent =
    repayment > 0
      ? `One repayment on ${date.format(repaymentDate)}. ${money.format(remaining)} of the cap went unused. Target: ${h(data.loan.target)}.`
      : `No repayment occurred. Trigger: ${h(data.loan.trigger)}. Cap: ${money.format(data.loan.cap)}.`;
  renderStats(data);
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
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok)
      throw new Error("Couldn’t load market prices. Try again shortly.");
    const candles = parseCandles(await response.json(), window);
    current = { loan, candles, url, inputs, ...compare(candles, loan) };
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

form.addEventListener("input", () => {
  target.setCustomValidity(
    target.valueAsNumber <= trigger.valueAsNumber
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
run.disabled = false;

csvButton.addEventListener("click", () => {
  if (!current) return;
  const { loan, candles, baseline, capped } = current;
  const lines = [
    "date_utc,asset,collateral_units,debt_usd,threshold_percent,cap_usd,open_usd,low_usd,close_usd,baseline_health,capped_health,repayment_usd,baseline_breach,capped_breach,repay_trigger,target_health",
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
