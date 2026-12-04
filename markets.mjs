import { DAY, parseCandles, priceWindow } from "./replay.mjs?v=1.2.0";

const COINBASE = "https://api.exchange.coinbase.com/products/";
const REFRESH = 60_000;
const REQUEST_TIMEOUT = 10_000;
const CHART_DAYS = 7;
const MARKET_ICONS = new Map([
  ["ETH", "ethereum.png"],
  ["BTC", "bitcoin.svg"],
  ["SOL", "solana.svg"],
]);
const dayLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const axisPrice = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  signDisplay: "exceptZero",
});
export function quoteFrom(ticker, stats) {
  const price = Number(ticker.price);
  const time = Date.parse(ticker.time);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(time))
    throw new Error("Invalid market quote");

  const open = Number(stats?.open);
  const last = Number(stats?.last);
  const validStats = [open, last].every(
    (amount) => Number.isFinite(amount) && amount > 0,
  );
  return { price, time, change: validStats ? (last - open) / open : null };
}

async function get(path) {
  const response = await fetch(new URL(path, COINBASE), {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });
  if (!response.ok) throw new Error(`Coinbase returned ${response.status}`);
  return response.json();
}

async function getQuote(asset) {
  const [ticker, stats] = await Promise.allSettled([
    get(`${asset}-USD/ticker`),
    get(`${asset}-USD/stats`),
  ]);
  if (ticker.status === "rejected") throw ticker.reason;
  return quoteFrom(
    ticker.value,
    stats.status === "fulfilled" ? stats.value : null,
  );
}

async function getCandles(asset, range) {
  const query = new URLSearchParams({
    granularity: 86400,
    start: new Date(range.start).toISOString(),
    end: new Date(range.end).toISOString(),
  });
  return parseCandles(await get(`${asset}-USD/candles?${query}`), range);
}

function drawPrices(asset, candles, height) {
  const closes = candles.map(({ close }) => close);
  const low = Math.min(...closes);
  const high = Math.max(...closes);
  const padding = Math.max((high - low) * 0.15, low * 0.001);
  const lower = low - padding;
  const upper = high + padding;
  const start = 5;
  const end = 397;
  const top = 15;
  const bottom = height - 24;
  const x = (index) => start + index * (end - start) / (candles.length - 1);
  const y = (price) => bottom - (price - lower) / (upper - lower) * (bottom - top);
  const path = closes.map((price, index) =>
    `${index ? "L" : "M"}${x(index).toFixed(2)} ${y(price).toFixed(2)}`
  ).join(" ");
  const guides = [upper, (upper + lower) / 2, lower].map((price) => {
    const at = y(price);
    return `<path d="M${start} ${at}H${end}" class="price-guide"/><text x="407" y="${at + 4}">$${axisPrice.format(price)}</text>`;
  }).join("");
  const firstDay = dayLabel.format(candles[0].time);
  const lastDay = dayLabel.format(candles.at(-1).time);
  const markup = `<svg viewBox="0 0 480 ${height}" role="img" aria-label="${asset}/USD daily closes from ${firstDay} to ${lastDay}, ${usd.format(closes[0])} to ${usd.format(closes.at(-1))}">
    ${guides}
    <path d="${path} L${end} ${bottom}H${start}Z" class="price-area"/>
    <path d="${path}" class="price-line"/>
    <circle cx="${end}" cy="${y(closes.at(-1))}" r="3.5" class="price-end"/>
    <g data-price-marker aria-hidden="true">
      <line class="price-marker-line" y1="${top}" y2="${bottom}"/>
      <circle class="price-marker-dot" r="4"/>
    </g>
    <text x="${start}" y="${height - 3}">${firstDay}</text>
    <text x="${end}" y="${height - 3}" text-anchor="end">${lastDay}</text>
  </svg>`;
  return { markup, x, y, start, end, low, high };
}

function mountPriceChart(panel) {
  const plot = panel.querySelector("[data-price-plot]");
  const frame = plot.parentElement;
  const inspector = panel.querySelector("[data-price-inspector]");
  const dayInput = panel.querySelector("[data-price-day]");
  const readout = panel.querySelector("[data-price-readout]");
  const status = panel.querySelector("[data-chart-status]");
  const rangeLabel = panel.querySelector("[data-chart-range]");
  const livePrice = panel.querySelector("[data-market-price]");
  const liveChange = panel.querySelector("[data-market-change]");
  const picker = panel.querySelector(".market-picker");
  const replayLink = panel.querySelector("[data-market-replay]");
  const title = panel.querySelector("[data-price-title]");
  const loan = panel.hasAttribute("data-follow-loan") ? document.getElementById("loan-form") : null;
  const assetField = loan?.elements.namedItem("asset");
  const daysField = loan?.elements.namedItem("days");
  const endField = loan?.elements.namedItem("end-date");
  const summary = panel.querySelector("[data-period-summary]");
  const periodLow = summary?.querySelector("[data-period-low]");
  const periodHigh = summary?.querySelector("[data-period-high]");
  const periodChange = summary?.querySelector("[data-period-change]");
  const icons = [panel.querySelector("[data-price-icon]"), loan?.querySelector("[data-collateral-icon]")].filter(Boolean);
  const history = new Map();
  let chosen = "ETH";
  let request = 0;
  let shownKey = "";
  let lastQuote = 0;
  let redrawChart;

  if (loan && "ResizeObserver" in window) {
    new ResizeObserver(() => redrawChart?.()).observe(frame);
  }

  async function refresh(forceQuote = false) {
    if (panel.hidden) return;
    const asset = assetField?.value ?? chosen;
    if (!MARKET_ICONS.has(asset)) return;
    const days = daysField ? Number(daysField.value) : CHART_DAYS;
    const now = Date.now();
    const end = endField?.value && endField.validity.valid
      ? Date.parse(`${endField.value}T00:00:00Z`) + DAY
      : now;
    const range = priceWindow(days, end);
    const key = `${asset}:${range.start}:${range.end}`;
    const changed = key !== shownKey;
    if (!changed && (!forceQuote || now - lastQuote < REFRESH)) return;
    const version = ++request;
    shownKey = key;

    if (changed) {
      redrawChart = undefined;
      inspector.dataset.ready = "false";
      if (summary) summary.dataset.ready = "false";
      dayInput.disabled = true;
      plot.replaceChildren();
      plot.setAttribute("aria-busy", "true");
      status.dataset.state = "loading";
      status.hidden = false;
      status.textContent = "Loading daily closes…";
      rangeLabel.textContent = `${days} completed UTC days · Coinbase Exchange`;
      if (title) title.textContent = `${asset}/USD price history`;
      const iconUrl = new URL(`./assets/icons/${MARKET_ICONS.get(asset)}`, import.meta.url).href;
      icons.forEach((icon) => { icon.src = iconUrl; });
    }
    if (livePrice) {
      if (changed) {
        livePrice.textContent = "";
        livePrice.setAttribute("data-loading", "");
        liveChange.textContent = "";
        delete liveChange.dataset.direction;
      }
      lastQuote = now;
      getQuote(asset).then((quote) => {
        if (version !== request) return;
        livePrice.removeAttribute("data-loading");
        livePrice.textContent = usd.format(quote.price);
        liveChange.textContent = quote.change === null ? "" : `${percent.format(quote.change)} · 24h`;
        liveChange.dataset.direction = quote.change > 0 ? "up" : quote.change < 0 ? "down" : "flat";
      }).catch(() => {
        if (version !== request) return;
        livePrice.removeAttribute("data-loading");
        liveChange.textContent = "Live quote unavailable";
        delete liveChange.dataset.direction;
      });
    }

    if (!changed && plot.firstChild) return;
    let pending = history.get(key);
    if (!pending) {
      pending = getCandles(asset, range).catch((error) => {
        history.delete(key);
        throw error;
      });
      history.set(key, pending);
    }
    try {
      const candles = await pending;
      if (version !== request) return;
      const last = candles.length - 1;
      dayInput.max = last;
      dayInput.value = last;
      let drawnHeight;
      let inspect;
      let low;
      let high;

      function renderChart() {
        const stretch = loan && matchMedia("(min-width: 761px)").matches;
        const height = stretch && frame.clientWidth
          ? Math.max(188, Math.round(480 * frame.clientHeight / frame.clientWidth))
          : loan ? 188 : 152;
        if (height === drawnHeight) return;
        drawnHeight = height;

        const drawing = drawPrices(asset, candles, height);
        const { x, y, start, end } = drawing;
        ({ low, high } = drawing);
        plot.innerHTML = drawing.markup;
        const svg = plot.querySelector("svg");
        const line = svg.querySelector(".price-marker-line");
        const dot = svg.querySelector(".price-marker-dot");

        inspect = (index) => {
          const candle = candles[index];
          dayInput.value = index;
          const label = `${dayLabel.format(candle.time)} · ${usd.format(candle.close)}`;
          readout.textContent = label;
          dayInput.setAttribute("aria-valuetext", label);
          line.setAttribute("x1", x(index));
          line.setAttribute("x2", x(index));
          dot.setAttribute("cx", x(index));
          dot.setAttribute("cy", y(candle.close));
        };

        svg.addEventListener("pointermove", (event) => {
          if (event.pointerType === "touch") return;
          const matrix = svg.getScreenCTM();
          if (!matrix) return;
          const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
          const index = Math.round((point.x - start) * last / (end - start));
          inspect(Math.min(last, Math.max(0, index)));
        });
        inspect(Number(dayInput.value));
      }

      renderChart();
      redrawChart = renderChart;
      dayInput.oninput = () => inspect(Number(dayInput.value));
      dayInput.disabled = false;
      inspector.dataset.ready = "true";
      if (summary) {
        const change = candles[last].close / candles[0].close - 1;
        periodLow.textContent = usd.format(low);
        periodHigh.textContent = usd.format(high);
        periodChange.textContent = percent.format(change);
        periodChange.dataset.direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
        summary.dataset.ready = "true";
      }
      plot.setAttribute("aria-busy", "false");
      status.hidden = true;
    } catch {
      if (version !== request) return;
      plot.setAttribute("aria-busy", "false");
      status.dataset.state = "error";
      status.textContent = "Price history unavailable.";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "chart-retry";
      retry.textContent = "Try again";
      retry.addEventListener("click", () => {
        shownKey = "";
        refresh();
      });
      status.append(" ", retry);
    }
  }

  picker?.addEventListener("click", ({ target }) => {
    const button = target.closest("button[data-market-asset]");
    if (!button || button.dataset.marketAsset === chosen) return;
    chosen = button.dataset.marketAsset;
    picker.querySelectorAll("button").forEach((item) => {
      item.setAttribute("aria-pressed", String(item === button));
    });
    const destination = new URL(replayLink.href);
    destination.searchParams.set("asset", chosen);
    replayLink.href = destination;
    replayLink.firstChild.textContent = `Replay ${chosen} `;
    refresh();
  });
  if (loan) {
    loan.addEventListener("input", () => refresh());
    document.addEventListener("DOMContentLoaded", () => refresh(), { once: true });
  } else {
    refresh();
    setInterval(() => {
      if (!document.hidden) refresh(true);
    }, REFRESH);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refresh(true);
    });
  }
}

if (typeof document !== "undefined") {
  document.querySelectorAll("[data-price-chart]").forEach(mountPriceChart);
  const steps = document.querySelectorAll("#replay-flow > li");
  if (
    steps.length &&
    "IntersectionObserver" in window &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("flow-active");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.25 });
    steps.forEach((step) => observer.observe(step));
  }
}
