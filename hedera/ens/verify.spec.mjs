import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { verifyProof } from "./verify.mjs";

const signed = JSON.parse(await readFile(new URL("../proof/repayment.json", import.meta.url), "utf8"));
const signer = "0x67e23E6Ca720328aE23c3960da345BAD76bd81Af";

test("verifies the proof recorded on Hedera testnet", async () => {
  const proof = await verifyProof(signed, signer);
  assert.equal(proof.agent, signer);
  assert.equal(proof.repayment.status, "confirmed");
  assert.equal(proof.refusal.candidate.reason, "over-cap");
});

test("rejects an altered payload and a different identity", async () => {
  await assert.rejects(verifyProof({ ...signed, payload: signed.payload + " " }, signer), /signature/);
  await assert.rejects(verifyProof(signed, "0x351340ff9C32852608fC6d1E479270845df17102"), /signature/);
});
