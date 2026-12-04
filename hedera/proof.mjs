const unit = 10n ** 18n;
const decimal = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function credits(raw) {
  const scaled = BigInt(raw);
  const whole = scaled / unit;
  const fraction = (scaled % unit).toString().padStart(18, "0").replace(/0+$/, "");
  return `${whole}${fraction ? "." + fraction : ""} credits`;
}

function health(raw) {
  return decimal.format(Number(BigInt(raw)) / Number(unit));
}

const status = document.getElementById("proof-status");

try {
  const response = await fetch(new URL("./repayment.json", import.meta.url));
  if (!response.ok) throw new Error("Receipt unavailable");
  const { payload } = await response.json();
  const proof = JSON.parse(payload);
  const { repayment, refusal } = proof;
  const remaining = BigInt(repayment.before.cap) - BigInt(repayment.event.amount);
  if (
    proof.schema !== "knowsta-hedera-testnet-proof-v1" ||
    repayment.chainId !== "296" ||
    repayment.status !== "confirmed" ||
    remaining !== BigInt(refusal.before.cap) ||
    refusal.candidate.reason !== "over-cap" ||
    BigInt(refusal.candidate.amount) <= remaining
  ) {
    throw new Error("Receipt does not match the recorded cap check");
  }

  const values = {
    cap: credits(repayment.before.cap),
    trigger: health(repayment.trigger),
    target: health(repayment.target),
    health: `${health(repayment.event.healthBefore)} → ${health(repayment.event.healthAfter)}`,
    paid: credits(repayment.event.amount),
    remaining: credits(remaining),
    stressed: health(refusal.before.health),
    needed: credits(refusal.candidate.amount),
    available: credits(refusal.before.cap),
  };
  document.querySelectorAll("[data-proof]").forEach((field) => {
    field.textContent = values[field.dataset.proof];
  });
  document.getElementById("proof-steps").hidden = false;
  status.hidden = true;
} catch {
  status.textContent = "The receipt could not be read here. Use the transaction and source links below.";
}
