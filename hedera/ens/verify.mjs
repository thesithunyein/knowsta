import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createPublicClient, http, isAddress, verifyMessage } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

const HASH = /^0x[0-9a-f]{64}$/i;

export async function verifyProof(envelope, expectedSigner) {
  if (!isAddress(expectedSigner) || typeof envelope?.payload !== "string" ||
      !/^0x[0-9a-f]{130}$/i.test(envelope?.signature)) {
    throw new Error("Invalid proof envelope or expected signer.");
  }
  const digest = createHash("sha256").update(envelope.payload).digest("hex");
  const message = "Knowsta Hedera testnet repayment evidence v1 SHA256:" + digest;
  if (!await verifyMessage({ address: expectedSigner, message, signature: envelope.signature })) {
    throw new Error("The proof signature does not match the expected signer.");
  }
  const proof = JSON.parse(envelope.payload);
  if (proof.schema !== "knowsta-hedera-testnet-proof-v1" ||
      proof.agent?.toLowerCase() !== expectedSigner.toLowerCase() ||
      proof.repayment?.chainId !== "296" ||
      !HASH.test(proof.repayment?.hash ?? "")) {
    throw new Error("The signed payload is not a Knowsta testnet repayment proof.");
  }
  return proof;
}

async function discover(input) {
  const name = normalize(input);
  const client = createPublicClient({
    chain: sepolia,
    transport: http(
      process.env.KNOWSTA_SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com",
      { timeout: 10_000, retryCount: 1 },
    ),
  });
  const [signer, endpoint] = await Promise.all([
    client.getEnsAddress({ name }),
    client.getEnsText({ name, key: "agent-endpoint[web]" }),
  ]);
  if (!signer || !endpoint) throw new Error("The ENS name needs an address and an agent web endpoint.");
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("The ENS endpoint must be an HTTPS URL without embedded credentials.");
  }
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error("The ENS endpoint returned HTTP " + response.status + ".");
  const proof = await verifyProof(await response.json(), signer);
  return { name, endpoint, signer, proof };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const name = process.argv[2];
  if (!name || process.argv.length !== 3) {
    console.error("Usage: node hedera/ens/verify.mjs <agent-name.eth>");
    process.exitCode = 1;
  } else {
    discover(name).then(
      (result) => console.log(JSON.stringify(result, null, 2)),
      (error) => {
        console.error(error.shortMessage ?? error.message);
        process.exitCode = 1;
      },
    );
  }
}
