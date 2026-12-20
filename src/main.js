import { Web3 } from "web3";
import abi from "./InvestmentPlatform.json" with { type: "json" };
import "./styles.css";

const CONTRACT_ADDRESS = "0x31E6390780342E8AA4C0b6C6DdD6D468FB815492";
const RPC_URL = "https://bsc-dataseed.binance.org/";
const USDT_ADDRESS = "0x55d398326f99059fF775485246999027B3197955";
const GC_ADDRESS = "0x5C0D286F3812Da7f6bd766b7AAdadC7059938de8";

const erc20Abi = [
  { name: "decimals", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { name: "symbol", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ name: "account", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "allowance", type: "function", stateMutability: "view", inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }], outputs: [{ type: "uint256" }] },
  { name: "approve", type: "function", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
];

const readWeb3 = new Web3(RPC_URL);
const contract = new readWeb3.eth.Contract(abi, CONTRACT_ADDRESS);
let walletWeb3;
let account = null;

document.querySelector("#app").innerHTML = `
  <aside class="sidebar">
    <a class="brand" href="#" aria-label="DexMitra home">
      <span class="brand-mark">D</span>
      <span>DexMitra</span>
    </a>
    <nav>
      <button class="nav-item active" data-section="overview"><span>◫</span> Overview</button>
      <button class="nav-item" data-section="invest"><span>＋</span> Invest</button>
      <button class="nav-item" data-section="deposits"><span>▤</span> Deposits</button>
      <button class="nav-item" data-section="withdraw"><span>↗</span> Withdraw</button>
    </nav>
    <div class="sidebar-foot">
      <span class="status-dot"></span>
      BNB Smart Chain
      <small>Network live</small>
    </div>
  </aside>

  <main class="main">
    <header class="topbar">
      <div>
        <p class="eyebrow">DASHBOARD</p>
        <h1 id="pageTitle">Good morning</h1>
      </div>
      <button id="connectWallet" class="wallet-button">
        <span class="wallet-icon">◉</span>
        <span id="walletLabel">Connect wallet</span>
      </button>
    </header>

    <section id="overview" class="page-section active">
      <div class="hero">
        <div>
          <p class="hero-label">TOTAL PORTFOLIO VALUE</p>
          <h2 id="portfolioValue">$0.00</h2>
          <p class="hero-meta"><span id="accountStatus">Wallet not connected</span></p>
        </div>
        <button class="primary-button" data-go="invest">New investment</button>
      </div>

      <div class="stats-grid">
        <article class="stat-card"><div class="stat-icon gold">◆</div><div><p>Net principal</p><h3 id="netPrincipal">$0.00</h3></div></article>
        <article class="stat-card"><div class="stat-icon blue">↗</div><div><p>Total income</p><h3 id="totalIncome">$0.00</h3></div></article>
        <article class="stat-card"><div class="stat-icon purple">▥</div><div><p>Deposits</p><h3 id="depositCount">0</h3></div></article>
        <article class="stat-card"><div class="stat-icon green">◎</div><div><p>Current ROI</p><h3 id="effectiveRoi">—</h3></div></article>
      </div>

      <div class="content-grid">
        <article class="panel">
          <div class="panel-heading"><div><p class="eyebrow">PLATFORM</p><h3>Market information</h3></div><span class="live-chip">LIVE</span></div>
          <div class="market-row"><span>GC token</span><code id="gcAddress">${GC_ADDRESS}</code></div>
          <div class="market-row"><span>USDT token</span><code id="usdtAddress">${USDT_ADDRESS}</code></div>
          <div class="market-row"><span>Minimum investment</span><strong id="minInvestment">Loading...</strong></div>
          <div class="market-row"><span>Global ROI</span><strong id="globalRoi">Loading...</strong></div>
        </article>

        <article class="panel">
          <div class="panel-heading"><div><p class="eyebrow">ACTIVITY</p><h3>Recent deposits</h3></div></div>
          <div id="recentDeposits" class="empty-state">
            <div class="empty-icon">▤</div>
            <p>No deposits found</p>
            <small>Connect a wallet to view activity</small>
          </div>
        </article>
      </div>
    </section>

    <section id="invest" class="page-section">
      <div class="section-heading"><div><p class="eyebrow">CREATE POSITION</p><h2>New investment</h2></div></div>
      <div class="form-layout">
        <article class="panel form-panel">
          <label>Payment token</label>
          <div class="token-select"><span class="usdt-mark">₮</span><div><strong>USDT</strong><small>BEP-20</small></div><span class="balance" id="usdtBalance">Balance: —</span></div>
          <label for="investmentAmount">Investment amount</label>
          <div class="amount-field"><input id="investmentAmount" type="number" min="100" step="0.01" placeholder="0.00" /><span>USDT</span></div>
          <div class="reference-row"><span>Available balance</span><strong id="availableBalance">Connect wallet</strong></div>
          <div class="reference-row"><span>Minimum investment</span><strong id="minInvestmentForm">Loading...</strong></div>
          <label for="referenceText">Reference (optional)</label>
          <input id="referenceText" class="text-field" type="text" maxlength="100" placeholder="e.g. Investment batch 1" />
          <button id="investButton" class="primary-button full">Connect wallet</button>
          <p id="transactionStatus" class="transaction-status"></p>
        </article>
        <article class="panel info-panel">
          <p class="eyebrow">CONTRACT OVERVIEW</p>
          <h3>DexMitra platform</h3>
          <div class="contract-address"><span>Contract</span><code id="contractAddress">${CONTRACT_ADDRESS}</code></div>
          <div class="info-note"><span>i</span><p>Blockchain transactions are permanent. Review token and amount details in your wallet before confirming.</p></div>
        </article>
      </div>
    </section>

    <section id="deposits" class="page-section">
      <div class="section-heading"><div><p class="eyebrow">POSITIONS</p><h2>My deposits</h2></div><button class="secondary-button" data-go="invest">New investment</button></div>
      <article class="panel"><div id="depositTable" class="table-wrap"><div class="empty-state"><div class="empty-icon">▤</div><p>No deposits available</p><small>Connect a wallet to load your positions</small></div></div></article>
    </section>

    <section id="withdraw" class="page-section">
      <div class="section-heading"><div><p class="eyebrow">LIQUIDITY</p><h2>Withdrawal</h2></div></div>
      <div class="form-layout">
        <article class="panel form-panel">
          <div class="reference-row"><span>Available principal</span><strong id="withdrawPrincipal">$0.00</strong></div>
          <div class="reference-row"><span>Withdrawal fee</span><strong id="withdrawFee">Loading...</strong></div>
          <label for="withdrawAmount">Withdrawal amount</label>
          <div class="amount-field"><input id="withdrawAmount" type="number" min="0" step="0.01" placeholder="0.00" /><span>USDT</span></div>
          <label for="withdrawReason">Reason</label>
          <input id="withdrawReason" class="text-field" type="text" maxlength="100" placeholder="Optional reason" />
          <button id="withdrawButton" class="primary-button full">Connect wallet</button>
          <p id="withdrawStatus" class="transaction-status"></p>
        </article>
        <article class="panel info-panel">
          <p class="eyebrow">WITHDRAWAL WINDOW</p>
          <h3 id="withdrawWindow">Loading schedule...</h3>
          <div class="info-note"><span>i</span><p>Withdrawal requests may require approval and remain subject to the platform's global schedule.</p></div>
        </article>
      </div>
    </section>
  </main>
`;

function formatBig(value, decimals = 18, fractionDigits = 2) {
  try {
    const text = value.toString();
    const digits = text.padStart(decimals + 1, "0");
    const whole = digits.slice(0, -decimals);
    const fraction = digits.slice(-decimals).replace(/0+$/, "").slice(0, fractionDigits);
    return fraction ? `${whole}.${fraction}` : whole;
  } catch {
    return "0";
  }
}

function formatUsd(value) {
  const number = Number(value);
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(number);
}

async function loadPlatformData() {
  try {
    const [minRaw, bpsRaw, roiRaw, withdrawalEnabled, startRaw, endRaw] = await Promise.all([
      contract.methods.MIN_INVESTMENT().call(),
      contract.methods.BPS().call(),
      contract.methods.globalRoiBps().call(),
      contract.methods.globalWithdrawalEnabled().call(),
      contract.methods.globalWithdrawalStart().call(),
      contract.methods.globalWithdrawalEnd().call(),
    ]);
    const min = formatBig(minRaw, 18, 2);
    const bps = Number(bpsRaw);
    const roi = Number(roiRaw) / bps * 100;
    document.querySelector("#minInvestment").textContent = `${min} USDT`;
    document.querySelector("#minInvestmentForm").textContent = `${min} USDT`;
    document.querySelector("#globalRoi").textContent = `${roi.toFixed(2)}%`;
    document.querySelector("#effectiveRoi").textContent = `${roi.toFixed(2)}%`;
    const start = Number(startRaw);
    const end = Number(endRaw);
    const windowText = withdrawalEnabled
      ? start && end
        ? `${new Date(start * 1000).toLocaleDateString()} - ${new Date(end * 1000).toLocaleDateString()}`
        : "Enabled"
      : "Currently disabled";
    document.querySelector("#withdrawWindow").textContent = windowText;
  } catch (error) {
    document.querySelector("#minInvestment").textContent = "Unavailable";
    document.querySelector("#minInvestmentForm").textContent = "Unavailable";
    console.error(error);
  }
}

async function connectWallet() {
  if (!window.ethereum) {
    setStatus("transactionStatus", "Install MetaMask or another BNB-compatible wallet.", "error");
    window.open("https://metamask.io/download/", "_blank", "noopener");
    return;
  }
  try {
    await window.ethereum.request({ method: "eth_requestAccounts" });
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x38" }] }).catch(async (error) => {
      if (error.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: "0x38", chainName: "BNB Smart Chain", nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 }, rpcUrls: ["https://bsc-dataseed.binance.org/"], blockExplorerUrls: ["https://bscscan.com"] }],
        });
      } else if (error.code !== 4001) throw error;
    });
    walletWeb3 = new Web3(window.ethereum);
    [account] = await walletWeb3.eth.getAccounts();
    document.querySelector("#walletLabel").textContent = `${account.slice(0, 6)}...${account.slice(-4)}`;
    document.querySelector("#accountStatus").textContent = "Wallet connected";
    document.querySelector("#investButton").textContent = "Approve & invest";
    document.querySelector("#withdrawButton").textContent = "Request withdrawal";
    await loadWalletData();
  } catch (error) {
    setStatus("transactionStatus", error.shortMessage || error.message || "Unable to connect wallet.", "error");
  }
}

async function loadWalletData() {
  if (!account) return;
  try {
    const walletContract = new walletWeb3.eth.Contract(abi, CONTRACT_ADDRESS);
    const usdt = new walletWeb3.eth.Contract(erc20Abi, USDT_ADDRESS);
    const [principalRaw, depositIds, effectiveRoi, feeRaw, balanceRaw] = await Promise.all([
      walletContract.methods.getAvailablePrincipal(account).call(),
      walletContract.methods.getUserDeposits(account).call(),
      walletContract.methods.getEffectiveRoi(account).call(),
      walletContract.methods.getEffectiveWithdrawalFee(account).call(),
      usdt.methods.balanceOf(account).call(),
    ]);
    const principal = formatBig(principalRaw, 18, 4);
    const balance = formatBig(balanceRaw, 18, 4);
    const fee = Number(feeRaw) / 100;
    document.querySelector("#netPrincipal").textContent = formatUsd(principal);
    document.querySelector("#portfolioValue").textContent = formatUsd(principal);
    document.querySelector("#withdrawPrincipal").textContent = formatUsd(principal);
    document.querySelector("#withdrawFee").textContent = `${fee.toFixed(2)}%`;
    document.querySelector("#availableBalance").textContent = `${balance} USDT`;
    document.querySelector("#usdtBalance").textContent = `Balance: ${balance}`;
    document.querySelector("#depositCount").textContent = depositIds.length;
    document.querySelector("#effectiveRoi").textContent = `${(Number(effectiveRoi) / 100).toFixed(2)}%`;
    await loadDeposits(depositIds, walletContract);
  } catch (error) {
    console.error(error);
  }
}

async function loadDeposits(ids, walletContract) {
  if (!ids.length) return;
  const deposits = await Promise.all(ids.slice(-10).reverse().map(async (id) => walletContract.methods.getDeposit(id).call()));
  let totalIncome = 0;
  const rows = deposits.map((item) => {
    const principal = Number(formatBig(item.netPrincipal, 18, 4));
    const income = Number(formatBig(item.totalIncome, 18, 4));
    totalIncome += income;
    return `<div class="deposit-row"><div><span class="deposit-status ${item.closed ? "closed" : ""}">${item.closed ? "Closed" : "Active"}</span><strong>#${item.id}</strong></div><div><small>Principal</small><strong>${formatUsd(principal)}</strong></div><div><small>Income</small><strong>${formatUsd(income)}</strong></div></div>`;
  });
  document.querySelector("#totalIncome").textContent = formatUsd(totalIncome);
  document.querySelector("#recentDeposits").innerHTML = rows.slice(0, 4).join("");
  document.querySelector("#depositTable").innerHTML = `<div class="deposit-list">${rows.join("")}</div>`;
}

function setStatus(id, message, type = "") {
  const element = document.querySelector(`#${id}`);
  element.textContent = message;
  element.className = `transaction-status ${type}`;
}

async function invest() {
  if (!account) return connectWallet();
  const amountInput = document.querySelector("#investmentAmount");
  const amount = amountInput.value;
  if (!amount || Number(amount) <= 0) return setStatus("transactionStatus", "Enter an investment amount.", "error");
  const amountWei = walletWeb3.utils.toWei(amount, "ether");
  const walletContract = new walletWeb3.eth.Contract(abi, CONTRACT_ADDRESS);
  const usdt = new walletWeb3.eth.Contract(erc20Abi, USDT_ADDRESS);
  try {
    setStatus("transactionStatus", "Waiting for allowance confirmation...");
    const allowance = await usdt.methods.allowance(account, CONTRACT_ADDRESS).call();
    if (BigInt(allowance) < BigInt(amountWei)) {
      const approveTx = await usdt.methods.approve(CONTRACT_ADDRESS, amountWei).send({ from: account });
      setStatus("transactionStatus", `Approval confirmed: ${approveTx.transactionHash.slice(0, 12)}...`);
    }
    setStatus("transactionStatus", "Waiting for investment confirmation...");
    const reference = document.querySelector("#referenceText").value || "";
    const tx = await walletContract.methods.createDeposit(USDT_ADDRESS, amountWei, reference).send({ from: account });
    setStatus("transactionStatus", `Investment submitted: ${tx.transactionHash.slice(0, 12)}...`, "success");
    await loadWalletData();
  } catch (error) {
    setStatus("transactionStatus", error.shortMessage || error.message || "Transaction failed.", "error");
  }
}

async function requestWithdrawal() {
  if (!account) return connectWallet();
  const amount = document.querySelector("#withdrawAmount").value;
  if (!amount || Number(amount) <= 0) return setStatus("withdrawStatus", "Enter a withdrawal amount.", "error");
  try {
    setStatus("withdrawStatus", "Waiting for withdrawal confirmation...");
    const walletContract = new walletWeb3.eth.Contract(abi, CONTRACT_ADDRESS);
    const reason = document.querySelector("#withdrawReason").value || "";
    const tx = await walletContract.methods.requestWithdrawal(walletWeb3.utils.toWei(amount, "ether"), reason).send({ from: account });
    setStatus("withdrawStatus", `Request submitted: ${tx.transactionHash.slice(0, 12)}...`, "success");
  } catch (error) {
    setStatus("withdrawStatus", error.shortMessage || error.message || "Transaction failed.", "error");
  }
}

function showSection(section) {
  document.querySelectorAll(".page-section").forEach((item) => item.classList.toggle("active", item.id === section));
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.section === section));
  const names = { overview: "Good morning", invest: "Invest", deposits: "Deposits", withdraw: "Withdraw" };
  document.querySelector("#pageTitle").textContent = names[section] || "Dashboard";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelector("#connectWallet").addEventListener("click", connectWallet);
document.querySelector("#investButton").addEventListener("click", invest);
document.querySelector("#withdrawButton").addEventListener("click", requestWithdrawal);
document.querySelectorAll(".nav-item").forEach((item) => item.addEventListener("click", () => showSection(item.dataset.section)));
document.querySelectorAll("[data-go]").forEach((item) => item.addEventListener("click", () => showSection(item.dataset.go)));

if (window.ethereum) {
  window.ethereum.on("accountsChanged", (accounts) => {
    account = accounts[0] || null;
    if (!account) window.location.reload();
  });
  window.ethereum.on("chainChanged", () => window.location.reload());
}

loadPlatformData();
