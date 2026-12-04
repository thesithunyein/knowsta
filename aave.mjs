const RPC_URL = "https://ethereum-rpc.publicnode.com";
const POOL = "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2";
const DATA_PROVIDER = "0x0a16f2FCC0D44FaE41cc54e079281D84A363bECD";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const STABLES = new Map([
  ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", "USDC"],
  ["0xdac17f958d2ee523a2206206994597c13d831ec7", "USDT"],
  ["0x6b175474e89094c44da98b954eedeac495271d0f", "DAI"],
]);

const SELECTOR = {
  account: "bf92857c", // getUserAccountData(address)
  configuration: "4417a583", // getUserConfiguration(address)
  reserveAddress: "52751797", // getReserveAddressById(uint16)
  userReserve: "28dd2d01", // getUserReserveData(address,address)
};

export const isEthereumAddress = (value) => /^0x[\da-f]{40}$/i.test(value);
const word = (hex) => hex.replace(/^0x/i, "").padStart(64, "0");

function decode(data, count) {
  if (
    typeof data !== "string" ||
    !/^0x(?:[\da-f]{64})+$/i.test(data) ||
    data.length < 2 + count * 64
  ) {
    throw new Error(
      "Aave returned incomplete position data. Try again or enter the values manually.",
    );
  }
  return Array.from({ length: count }, (_, index) =>
    BigInt(`0x${data.slice(2 + index * 64, 66 + index * 64)}`),
  );
}

export function reserveIds(configuration) {
  const collateral = [];
  const debt = [];
  for (let bits = configuration, id = 0; bits > 0n; bits >>= 2n, id++) {
    if (bits & 1n) debt.push(id);
    if (bits & 2n) collateral.push(id);
  }
  return { collateral, debt };
}

export async function ethereumRpc(method, params) {
  const response = await fetch(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new Error(
      "The Ethereum data provider is unavailable. Try again or enter the values manually.",
    );
  const data = await response.json();
  if (data.error || data.result === undefined)
    throw new Error(
      "The Ethereum provider couldn’t read the position. Try again or enter the values manually.",
    );
  return data.result;
}

export async function importAavePosition(address, rpc = ethereumRpc) {
  if (!isEthereumAddress(address))
    throw new Error("Enter an Ethereum address starting with 0x.");
  const block = await rpc("eth_blockNumber", []);
  if (!/^0x[\da-f]+$/i.test(block))
    throw new Error("The Ethereum provider returned an invalid block.");
  const call = (to, selector, ...args) =>
    rpc("eth_call", [
      { to, data: `0x${selector}${args.map(word).join("")}` },
      block,
    ]);
  const [configuration] = decode(
    await call(POOL, SELECTOR.configuration, address),
    1,
  );
  const { collateral, debt } = reserveIds(configuration);
  if (!debt.length)
    throw new Error(
      "This address has no active borrow in Aave V3 on Ethereum.",
    );
  if (collateral.length !== 1 || debt.length !== 1)
    throw new Error(
      "Import supports one WETH collateral reserve and one USDC, USDT, or DAI borrow.",
    );

  const reserveAddress = async (id) => {
    const [raw] = decode(
      await call(POOL, SELECTOR.reserveAddress, id.toString(16)),
      1,
    );
    return `0x${raw.toString(16).padStart(40, "0")}`;
  };
  const [collateralAddress, debtAddress] = await Promise.all([
    reserveAddress(collateral[0]),
    reserveAddress(debt[0]),
  ]);
  const debtAsset = STABLES.get(debtAddress);
  if (collateralAddress !== WETH || !debtAsset)
    throw new Error(
      "Import supports WETH collateral and a single USDC, USDT, or DAI borrow.",
    );

  const [accountRaw, reserveRaw] = await Promise.all([
    call(POOL, SELECTOR.account, address),
    call(DATA_PROVIDER, SELECTOR.userReserve, WETH, address),
  ]);
  const [, debtBase, , thresholdBps, , healthWad] = decode(accountRaw, 6);
  const [wethUnits, , , , , , , , enabled] = decode(reserveRaw, 9);
  const position = {
    collateral: Number(wethUnits) / 1e18,
    debt: Number((debtBase + 999_999n) / 1_000_000n) / 100,
    threshold: Number(thresholdBps) / 100,
    healthFactor: Number(healthWad) / 1e18,
    block: Number(BigInt(block)),
    debtAsset,
  };
  if (
    enabled !== 1n ||
    position.collateral < 1e-8 ||
    position.collateral > 1e9 ||
    position.debt < 0.01 ||
    position.debt > 1e12 ||
    position.threshold < 1 ||
    position.threshold > 100
  ) {
    throw new Error(
      "Aave returned a position outside the replay’s input range. Review the position directly in Aave.",
    );
  }
  return position;
}
