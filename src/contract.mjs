import { Web3 } from "web3";
import investmentPlatformAbi from "./InvestmentPlatform.json" with { type: "json" };

export const contractAddress =
  "0x31E6390780342E8AA4C0b6C6DdD6D468FB815492";
export const bscRpcUrl =
  "https://bsc-dataseed.binance.org/";

export function createInvestmentPlatformContract(provider = bscRpcUrl) {
  const web3 = new Web3(provider);
  return {
    web3,
    contract: new web3.eth.Contract(investmentPlatformAbi, contractAddress),
  };
}
