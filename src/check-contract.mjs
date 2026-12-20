import { createInvestmentPlatformContract } from "./contract.mjs";

const { contract } = createInvestmentPlatformContract();

const [gcToken, usdtToken, minInvestment, bps] = await Promise.all([
  contract.methods.GC_TOKEN().call(),
  contract.methods.USDT_TOKEN().call(),
  contract.methods.MIN_INVESTMENT().call(),
  contract.methods.BPS().call(),
]);

console.log(JSON.stringify({
  contractAddress: contract.options.address,
  gcToken,
  usdtToken,
  minInvestment: minInvestment.toString(),
  bps: bps.toString(),
}, null, 2));
