import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const SCALE = 10n ** 18n;
const UNIT_PER_CENT = SCALE / 100n;
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const REPAY_EVENT = "0x389e27ea94aedf26289e40e5e4ce90ce09a1cdcf0cf56c10ecefe5b2784fe7a5";

export function parseUnits(value) {
  if (!/^\d+(?:\.\d{1,18})?$/.test(value ?? "")) {
    throw new Error("Enter a nonnegative decimal with at most 18 decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(18, "0"));
}

export function assess(position, { trigger, target, now }) {
  const { debt, weighted, health, cap, expiry } = position;
  if (debt === 0n) return { decision: "refuse", reason: "no-debt" };
  if (expiry <= now) return { decision: "refuse", reason: "budget-expired" };
  if (health < SCALE) return { decision: "refuse", reason: "already-below-threshold" };
  if (health > trigger) return { decision: "wait", reason: "above-trigger" };
  const shortfall = debt - weighted * SCALE / target;
  const amount = (shortfall + UNIT_PER_CENT - 1n) / UNIT_PER_CENT * UNIT_PER_CENT;
  if (amount <= 0n || amount >= debt) return { decision: "refuse", reason: "no-partial-repayment" };
  if (amount > cap) return { decision: "refuse", reason: "over-cap", amount };
  return { decision: "candidate", reason: "target-reachable", amount };
}

function decimal(value) {
  const whole = value / SCALE;
  const fraction = (value % SCALE).toString().padStart(18, "0").replace(/0+$/, "");
  return fraction ? whole + "." + fraction : whole.toString();
}

function cast(rpc, args) {
  const env = { ...process.env, NO_COLOR: "1" };
  delete env.KNOWSTA_MODEL_API_KEY;
  const result = spawnSync("cast", [...args, "--rpc-url", rpc], {
    encoding: "utf8",
    timeout: 90_000,
    stdio: ["ignore", "pipe", "pipe"],
    env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || "Cast failed.");
  return result.stdout.trim();
}

function words(raw, count) {
  if (!/^0x[0-9a-f]+$/i.test(raw) || raw.length !== 2 + count * 64) {
    throw new Error("Unexpected ABI result from the market.");
  }
  return Array.from({ length: count }, (_, index) =>
    BigInt("0x" + raw.slice(2 + 64 * index, 66 + 64 * index)));
}

async function askModel(position, candidate, policy) {
  const endpoint = process.env.KNOWSTA_MODEL_URL;
  const model = process.env.KNOWSTA_MODEL_NAME;
  const apiKey = process.env.KNOWSTA_MODEL_API_KEY;
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname)) {
    throw new Error("Use HTTPS or a local model endpoint.");
  }
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}),
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_completion_tokens: 128,
      messages: [
        {
          role: "system",
          content: "You are reviewing a testnet lending position. Return exactly REPAY or WAIT. Favor REPAY when the requested payment restores the target and delay would leave the position vulnerable to another small drop. Favor WAIT when the current buffer is substantial and the payment would consume nearly all the authorized budget. Never output transaction arguments.",
        },
        {
          role: "user",
          content: json({
            currentHealth: decimal(position.health),
            healthAfterAnotherFivePercentDrop: decimal(position.health * 95n / 100n),
            trigger: decimal(policy.trigger),
            target: decimal(policy.target),
            proposedAmount: decimal(candidate.amount),
            remainingCap: decimal(position.cap),
          }),
        },
      ],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("Model request failed with status " + response.status + ".");
  const payload = await response.json();
  const action = payload.choices?.[0]?.message?.content?.trim();
  if (action !== "REPAY" && action !== "WAIT") throw new Error("Invalid model decision.");
  return { action, model };
}

function json(value) {
  return JSON.stringify(value, (_, entry) => typeof entry === "bigint" ? entry.toString() : entry, 2);
}

async function run() {
  const { values } = parseArgs({
    options: {
      market: { type: "string" },
      borrower: { type: "string" },
      trigger: { type: "string", default: "1.15" },
      target: { type: "string", default: "1.20" },
      job: { type: "string" },
      execute: { type: "boolean" },
      local: { type: "boolean" },
    },
  });
  const { market, borrower, execute, local } = values;
  if (!ADDRESS.test(market ?? "") || !ADDRESS.test(borrower ?? "")) {
    throw new Error("Pass --market and --borrower as EVM addresses.");
  }
  if (execute && !/^[\w.-]{1,80}$/.test(values.job ?? "")) {
    throw new Error("An execution requires a unique --job identifier.");
  }
  const trigger = parseUnits(values.trigger);
  const target = parseUnits(values.target);
  if (trigger < SCALE || target <= trigger || target > 10n * SCALE) {
    throw new Error("Require 1.00 <= trigger < target <= 10.00.");
  }
  const rpc = local ? "http://127.0.0.1:8545" : "https://testnet.hashio.io/api";
  const chainId = local ? "31337" : "296";
  if (cast(rpc, ["chain-id"]) !== chainId) throw new Error("Unexpected network.");
  const read = () => {
    const block = cast(rpc, ["block-number"]);
    const [debt, weighted, health, cap, expiry, price] = words(cast(rpc, [
      "call", market, "snapshot(address)", borrower, "--block", block,
    ]), 6);
    return { debt, weighted, health, cap, expiry, price, block };
  };
  const before = read();
  const now = BigInt(Math.floor(Date.now() / 1000));
  const candidate = assess(before, { trigger, target, now });
  const evidence = { chainId, market, borrower, before, trigger, target, candidate };
  if (candidate.decision !== "candidate") return console.log(json(evidence));

  if (!process.env.KNOWSTA_MODEL_URL || !process.env.KNOWSTA_MODEL_NAME) {
    if (execute) throw new Error("Execution requires a configured model endpoint and model name.");
    return console.log(json({ ...evidence, execution: "preview; model not configured" }));
  }
  const modelDecision = await askModel(before, candidate, { trigger, target });
  if (!execute || modelDecision.action === "WAIT") {
    return console.log(json({ ...evidence, modelDecision, execution: "no transaction" }));
  }

  const keystore = process.env.KNOWSTA_TESTNET_KEYSTORE;
  const passwordFile = process.env.KNOWSTA_TESTNET_PASSWORD_FILE;
  if (!keystore || !passwordFile) throw new Error("Configure the dedicated encrypted testnet keystore.");
  const latest = read();
  const refreshed = assess(latest, { trigger, target, now: BigInt(Math.floor(Date.now() / 1000)) });
  if (refreshed.decision !== "candidate" || refreshed.amount !== candidate.amount ||
      latest.debt !== before.debt || latest.price !== before.price) {
    throw new Error("The position changed after review. Run a new preview.");
  }
  const job = "0x" + createHash("sha256").update(
    [chainId, market.toLowerCase(), borrower.toLowerCase(), values.job].join(":"),
  ).digest("hex");
  mkdirSync(new URL("./evidence/", import.meta.url), { recursive: true });
  const journal = new URL("./evidence/" + job + ".json", import.meta.url);
  writeFileSync(journal, json({ ...evidence, job, modelDecision, status: "preparing transaction" }), { flag: "wx" });
  const hash = cast(rpc, [
    "send", market, "agentRepay(address,uint256,bytes32,uint256,uint256)",
    borrower, candidate.amount.toString(), job, latest.debt.toString(), latest.price.toString(),
    "--keystore", keystore, "--password-file", passwordFile, "--legacy", "--async",
  ]);
  if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Unexpected transaction hash.");
  const submitted = { ...evidence, job, modelDecision, hash, status: "submitted" };
  writeFileSync(journal, json(submitted));
  const receipt = JSON.parse(cast(rpc, ["receipt", hash, "--json"]));
  if (BigInt(receipt.status) !== 1n) throw new Error("Repayment reverted. Review the submitted transaction.");
  const event = receipt.logs.find((log) => log.address.toLowerCase() === market.toLowerCase() &&
    log.topics[0] === REPAY_EVENT && log.topics[3] === job &&
    log.topics[1]?.slice(-40) === borrower.toLowerCase().slice(2));
  if (!event) throw new Error("Receipt does not contain the expected repayment event.");
  const [amount, healthBefore, healthAfter] = words(event.data, 3);
  const confirmed = {
    ...submitted,
    status: "confirmed",
    event: { amount, healthBefore, healthAfter },
    ...(local ? {} : { explorer: "https://hashscan.io/testnet/transaction/" + hash }),
  };
  writeFileSync(journal, json(confirmed));
  console.log(json(confirmed));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
