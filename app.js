const CONTRACT_ADDRESS = "0x2d844f0beAb485e327fDf1C20938303318441F2E";
const BSC_CHAIN_ID = 56;

const CONTRACT_ABI = [
  "function accounts(address,address) view returns (uint256 totalInvested,uint256 totalEarned,uint256 principalWithdrawn,uint256 pendingIncome,uint256 totalIncomeWithdrawn,uint256 lastIncomeWithdrawTime,uint256 depositCount)",
  "function users(address) view returns (bool isRegistered,string name,string mobile,address referrer,bool isHeld,bool isBlocked,uint256 roiRateOverride,uint256 holdStart,uint256 holdEnd)",
  "function deposits(address,address,uint256) view returns (uint256 original,uint256 accrualBase,uint256 roiRate,uint256 earned,uint256 startTime,uint256 lastClaimTime,bool isActive)",
  "function getAllowedTokens() view returns (address[] active)",
  "function getClaimableIncome(address,address) view returns (uint256 pending,uint256 unclaimedRoi,uint256 total)",
  "function getPendingROI(address,address) view returns (uint256)",
  "function getRemainingPrincipal(address,address) view returns (uint256)",
  "function getUpline(address) view returns (address[] chain)",
  "function globalRoiRate() view returns (uint256)",
  "function globalHold() view returns (bool)",
  "function globalHoldStart() view returns (uint256)",
  "function globalHoldEnd() view returns (uint256)",
  "function globalBlock() view returns (bool)",
  "function isWithdrawOpen() view returns (bool)",
  "function withdrawalFeePct() view returns (uint256)",
  "function investmentFeePct() view returns (uint256)",
  "function withdrawWindowStart() view returns (uint256)",
  "function withdrawWindowEnd() view returns (uint256)",
  "function totalUsers() view returns (uint256)",
  "function admin() view returns (address)",
  "function feeWallet() view returns (address)",
  "function levelIncomePermille() view returns (uint256)",
  "function addToken(address _token)",
  "function removeToken(address _token)",
  "function setInvestmentFee(uint256 _pct)",
  "function setWithdrawalFee(uint256 _pct)",
  "function setLevelIncomePermille(uint256 _permille)",
  "function setGlobalHold(bool _hold)",
  "function setGlobalBlock(bool _block)",
  "function setWithdrawalWindow(uint256 _start,uint256 _end)",
  "function setGlobalRoiRate(uint256 _rate)",
  "function setUserRoiRate(address _user,uint256 _rate)",
  "function setUserHold(address _user,bool _hold)",
  "function setUserBlock(address _user,bool _block)",
  "function signUp(string _name,string _mobile,address _referrer)",
  "function invest(address _token,uint256 _amount)",
  "function claimROI(address _token)",
  "function withdrawIncome(address _token)",
  "function withdrawPrincipal(address _token,uint256 _amount)",
  "function accrueFor(address _user,address _token)"
];

const ERC20_ABI = [
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)"
];

let provider;
let signer;
let contract;
let readContract;
let account;
let tokenCache = new Map();
let connecting = false;
let registered = null;

const $ = (id) => document.getElementById(id);

function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").classList.remove("show"), 3500);
}

function shortAddress(address) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatUnits(value, decimals = 18, digits = 4) {
  try {
    const number = Number(ethers.utils.formatUnits(value, decimals));
    return number.toLocaleString("en-US", { maximumFractionDigits: digits });
  } catch {
    return "0";
  }
}

function dateFromTimestamp(value) {
  const seconds = Number(value.toString());
  if (!Number.isSafeInteger(seconds) || seconds < 0) {
    throw new Error("The withdrawal timestamp is outside the supported range.");
  }
  const date = new Date(seconds * 1000);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("The withdrawal timestamp is outside the supported date range.");
  }
  return date;
}

function localDateTimeValue(date) {
  const year = date.getFullYear();
  if (year < 0 || year > 9999) {
    throw new Error("The withdrawal date cannot be displayed in the date picker.");
  }
  const pad = (value) => String(value).padStart(2, "0");
  return `${String(year).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function timestampFromLocalDateTime(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) {
    throw new Error("Enter valid withdrawal start and end dates.");
  }
  const normalized = value.length === 16 ? `${value}:00` : value;
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime()) || localDateTimeValue(date) !== normalized) {
    throw new Error("Enter a valid local date and time; times skipped by a clock change are invalid.");
  }
  if (date.getTime() < 0) {
    throw new Error("Withdrawal dates must be at or after the Unix epoch.");
  }
  for (const days of [-1, 1]) {
    const nearby = new Date(date.getTime() + days * 86400000);
    const offsetDifference = nearby.getTimezoneOffset() - date.getTimezoneOffset();
    if (offsetDifference !== 0) {
      const alternative = new Date(date.getTime() + offsetDifference * 60000);
      if (localDateTimeValue(alternative) === normalized) {
        throw new Error("That local time occurs twice during a clock change. Choose an unambiguous time.");
      }
    }
  }
  return Math.floor(date.getTime() / 1000);
}

function withdrawalSchedule(start, end) {
  const options = { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" };
  const format = (value) => dateFromTimestamp(value).toLocaleString(undefined, options);
  return `${format(start)} – ${format(end)} (your local time)`;
}

async function switchToBsc() {
  await window.ethereum.request({
    method: "wallet_switchEthereumChain",
    params: [{ chainId: "0x38" }]
  }).catch(async (error) => {
    if (error.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: "0x38",
          chainName: "BNB Smart Chain",
          nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
          rpcUrls: ["https://bsc-dataseed.binance.org/"],
          blockExplorerUrls: ["https://bscscan.com"]
        }]
      });
    } else {
      throw error;
    }
  });
}

async function getToken(address) {
  if (!address) return null;
  if (tokenCache.has(address.toLowerCase())) return tokenCache.get(address.toLowerCase());
  const token = new ethers.Contract(address, ERC20_ABI, provider);
  const [symbol, decimals] = await Promise.all([token.symbol(), token.decimals()]);
  const result = { address, symbol, decimals, contract: token };
  tokenCache.set(address.toLowerCase(), result);
  return result;
}

async function initReadProvider() {
  provider = new ethers.providers.JsonRpcProvider("https://bsc-dataseed.binance.org/");
  readContract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, provider);
  await loadGlobalData();
  await loadAllowedTokens();
}

async function loadGlobalData() {
  try {
    const [roi, withdrawStart, withdrawEnd, withdrawalFee, totalUsers, withdrawOpen] =
      await Promise.all([
        readContract.globalRoiRate(),
        readContract.withdrawWindowStart(),
        readContract.withdrawWindowEnd(),
        readContract.withdrawalFeePct(),
        readContract.totalUsers(),
        readContract.isWithdrawOpen()
      ]);

    $("globalRoi").textContent = `${roi.toString()}%`;
    $("withdrawalFee").textContent = `${withdrawalFee.toString()}%`;
    $("totalUsers").textContent = totalUsers.toString();
    const status = withdrawOpen ? "Open now" : "Closed";
    const schedule = withdrawalSchedule(withdrawStart, withdrawEnd);
    $("withdrawWindow").textContent = status;
    $("withdrawWindowSchedule").textContent = schedule;
    $("withdrawalWindowInfo").textContent = `${status}. ${schedule}`;
  } catch (error) {
    console.warn(error);
    $("withdrawWindow").textContent = "Unavailable";
    $("withdrawWindowSchedule").textContent = "Unable to load withdrawal dates.";
    $("withdrawalWindowInfo").textContent = "Unable to load the withdrawal window.";
  }
}

async function loadAllowedTokens() {
  try {
    const addresses = await readContract.getAllowedTokens();
    const tokens = await Promise.all(addresses.map(getToken));
    for (const selectId of ["tokenSelect", "investTokenSelect", "incomeTokenSelect", "principalTokenSelect"]) {
      const select = $(selectId);
      select.innerHTML = tokens.map((token, index) =>
        `<option value="${token.address}" ${index === 0 ? "selected" : ""}>${token.symbol}</option>`
      ).join("");
    }
    if (tokens.length) {
      await refreshAccount();
      await refreshWalletToken();
    }
  } catch (error) {
    console.error(error);
    for (const selectId of ["tokenSelect", "investTokenSelect", "incomeTokenSelect", "principalTokenSelect"]) {
      $(selectId).innerHTML = '<option value="">No active tokens</option>';
    }
  }
}

async function connectWallet() {
  if (!window.ethereum) {
    toast("Install MetaMask or another compatible wallet.");
    window.open("https://metamask.io/download/", "_blank", "noopener");
    return;
  }

  if (connecting) return;
  connecting = true;
  $("connectButton").disabled = true;
  isAdmin = false;
  $("adminControls").disabled = true;
  updateAdminVisibility();
  try {
    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    if (!accounts.length) throw new Error("No wallet account was selected.");
    const chainId = await window.ethereum.request({ method: "eth_chainId" });
    if (Number(chainId) !== BSC_CHAIN_ID) await switchToBsc();
    if (Number(await window.ethereum.request({ method: "eth_chainId" })) !== BSC_CHAIN_ID) {
      throw new Error("Switch your wallet to BNB Smart Chain to continue.");
    }

    provider = new ethers.providers.Web3Provider(window.ethereum);
    signer = provider.getSigner();
    account = await signer.getAddress();
    contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
    readContract = contract;
    tokenCache.clear();

    $("connectButton").textContent = shortAddress(account);
    $("connectButton").classList.add("connected");
    $("investButton").disabled = false;
    $("withdrawIncomeButton").disabled = false;
    $("withdrawPrincipalButton").disabled = false;
    $("noticeText").textContent = `Connected as ${shortAddress(account)} on BNB Smart Chain.`;

    await checkAdminAccess();
    await loadUserInfo();
    await loadGlobalData();
    await loadAllowedTokens();
  } catch (error) {
    handleError(error);
  } finally {
    connecting = false;
    $("connectButton").disabled = false;
  }
}

async function refreshAccount() {
  if (!account) return;
  const tokenAddress = $("tokenSelect").value;
  if (!tokenAddress) return;
  const token = await getToken(tokenAddress);
  try {
    const [accountData, claimable, pending, remaining] = await Promise.all([
      readContract.accounts(account, tokenAddress),
      readContract.getClaimableIncome(account, tokenAddress),
      readContract.getPendingROI(account, tokenAddress),
      readContract.getRemainingPrincipal(account, tokenAddress)
    ]);

    $("investedToken").textContent = token.symbol;
    $("totalInvested").textContent = formatUnits(accountData.totalInvested, token.decimals);
    $("totalEarned").textContent = formatUnits(accountData.totalEarned, token.decimals);
    $("claimableIncome").textContent = formatUnits(claimable.total, token.decimals);
    $("pendingRoi").textContent = formatUnits(pending, token.decimals);
    $("remainingPrincipal").textContent = formatUnits(remaining, token.decimals);
    $("principalWithdrawn").textContent = formatUnits(accountData.principalWithdrawn, token.decimals);
    $("incomeWithdrawn").textContent = formatUnits(accountData.totalIncomeWithdrawn, token.decimals);
    $("depositCount").textContent = accountData.depositCount.toString();
    $("availableIncome").textContent = formatUnits(claimable.total, token.decimals);
    $("availablePrincipal").textContent = formatUnits(remaining, token.decimals);
    $("claimRoiButton").disabled = claimable.total.isZero();
  } catch (error) {
    console.warn(error);
  }
}

async function refreshWalletToken() {
  if (!account) return;
  const tokenAddress = $("investTokenSelect").value;
  if (!tokenAddress) return;
  const token = await getToken(tokenAddress);
  const erc20 = new ethers.Contract(tokenAddress, ERC20_ABI, signer);
  const [balance, fee] = await Promise.all([
    erc20.balanceOf(account),
    readContract.investmentFeePct()
  ]);
  $("walletBalance").textContent = `${formatUnits(balance, token.decimals)} ${token.symbol}`;
  $("investmentFee").textContent = `${fee.toString()}%`;
  await refreshAccount();
}

async function loadUserInfo() {
  if (!account) return;
  try {
    const user = await readContract.users(account);
    registered = user.isRegistered;
    $("signupButton").disabled = registered;
    $("signupStatus").textContent = registered
      ? "This wallet is already registered."
      : "Wallet connected. Complete the form to register.";
    if (registered) {
      $("welcomeName").textContent = `, ${user.name || "Investor"}`;
    } else {
      $("welcomeName").textContent = "";
    }
  } catch (error) {
    registered = null;
    $("signupButton").disabled = true;
    $("signupStatus").textContent = "Could not check registration. Reconnect your wallet and try again.";
    handleError(error);
  }
  try {
    const chain = await readContract.getUpline(account);
    if (chain.length) {
      $("uplineText").innerHTML = chain.map((address, index) =>
        `<strong>Level ${index + 1}</strong> ${shortAddress(address)}`
      ).join("<br>");
    } else {
      $("uplineText").textContent = "No upline has been assigned.";
    }
  } catch (error) {
    console.warn(error);
    $("uplineText").textContent = "Unable to load your upline.";
  }
}

async function signUp() {
  if (!contract || registered !== false) {
    toast(registered ? "This wallet is already registered." : "Connect your wallet and check registration first.");
    return;
  }
  const name = $("signupName").value.trim();
  const mobile = $("signupMobile").value.trim();
  const referrerInput = $("signupReferrer").value.trim();

  if (!name || !mobile) {
    toast("Enter your name and mobile number.");
    return;
  }
  if (referrerInput && !ethers.utils.isAddress(referrerInput)) {
    toast("Enter a valid referrer wallet address.");
    return;
  }

  try {
    setBusy($("signupButton"), true);
    const [chainId, accounts] = await Promise.all([
      window.ethereum.request({ method: "eth_chainId" }),
      window.ethereum.request({ method: "eth_accounts" })
    ]);
    if (Number(chainId) !== BSC_CHAIN_ID || !accounts[0] || accounts[0].toLowerCase() !== account.toLowerCase()) {
      throw new Error("Wallet account or network changed. Reconnect your wallet.");
    }
    const referrer = referrerInput || ethers.constants.AddressZero;
    const tx = await contract.signUp(name, mobile, referrer);
    $("signupStatus").textContent = "Registration submitted. Waiting for confirmation...";
    toast("Registration submitted. Waiting for confirmation...");
    await tx.wait();
    registered = true;
    toast("Registration confirmed.");
    await loadUserInfo();
  } catch (error) {
    $("signupStatus").textContent = "Registration was not confirmed. Please try again.";
    handleError(error);
  } finally {
    setBusy($("signupButton"), registered !== false);
  }
}

async function invest() {
  if (!contract) return;
  const tokenAddress = $("investTokenSelect").value;
  const amountInput = $("investAmount").value;
  if (!tokenAddress || !amountInput || Number(amountInput) <= 0) {
    toast("Choose a token and enter an amount.");
    return;
  }

  try {
    setBusy($("investButton"), true);
    const token = await getToken(tokenAddress);
    const amount = ethers.utils.parseUnits(amountInput, token.decimals);
    const erc20 = new ethers.Contract(tokenAddress, ERC20_ABI, signer);
    const allowance = await erc20.allowance(account, CONTRACT_ADDRESS);

    if (allowance.lt(amount)) {
      const approval = await erc20.approve(CONTRACT_ADDRESS, ethers.constants.MaxUint256);
      toast("Approval submitted. Waiting for confirmation...");
      await approval.wait();
    }

    const tx = await contract.invest(tokenAddress, amount);
    toast("Investment submitted. Waiting for confirmation...");
    await tx.wait();
    toast("Investment confirmed.");
    $("investAmount").value = "";
    await refreshWalletToken();
  } catch (error) {
    handleError(error);
  } finally {
    setBusy($("investButton"), false);
  }
}

async function claimRoi() {
  if (!contract) return;
  const tokenAddress = $("tokenSelect").value;
  try {
    setBusy($("claimRoiButton"), true);
    const tx = await contract.claimROI(tokenAddress);
    toast("ROI claim submitted...");
    await tx.wait();
    toast("ROI claimed successfully.");
    await refreshAccount();
  } catch (error) {
    handleError(error);
  } finally {
    setBusy($("claimRoiButton"), false);
  }
}

async function withdrawIncome() {
  if (!contract) return;
  const tokenAddress = $("incomeTokenSelect").value;
  try {
    setBusy($("withdrawIncomeButton"), true);
    const tx = await contract.withdrawIncome(tokenAddress);
    toast("Income withdrawal submitted...");
    await tx.wait();
    toast("Income withdrawn successfully.");
    await refreshAccount();
  } catch (error) {
    handleError(error);
  } finally {
    setBusy($("withdrawIncomeButton"), false);
  }
}

async function withdrawPrincipal() {
  if (!contract) return;
  const tokenAddress = $("principalTokenSelect").value;
  const amountInput = $("principalAmount").value;
  if (!amountInput || Number(amountInput) <= 0) {
    toast("Enter a principal amount.");
    return;
  }
  try {
    setBusy($("withdrawPrincipalButton"), true);
    const token = await getToken(tokenAddress);
    const amount = ethers.utils.parseUnits(amountInput, token.decimals);
    const tx = await contract.withdrawPrincipal(tokenAddress, amount);
    toast("Principal withdrawal submitted...");
    await tx.wait();
    toast("Principal withdrawn successfully.");
    $("principalAmount").value = "";
    await refreshAccount();
  } catch (error) {
    handleError(error);
  } finally {
    setBusy($("withdrawPrincipalButton"), false);
  }
}

function setBusy(button, busy) {
  button.disabled = busy;
  button.dataset.busy = busy ? "true" : "false";
}

function handleError(error) {
  console.error(error);
  const message =
    error?.reason ||
    error?.data?.message ||
    error?.error?.message ||
    error?.message ||
    "Transaction failed.";
  toast(message.length > 180 ? `${message.slice(0, 180)}...` : message);
}

let isAdmin = false;
let userControlAddress = null;

function updateAdminVisibility() {
  $("adminSection").classList.toggle("active", isAdmin && $("dashboardSection").classList.contains("active"));
}

async function checkAdminAccess() {
  isAdmin = false;
  $("adminControls").disabled = true;
  updateAdminVisibility();
  if (!account || !contract) {
    return;
  }

  try {
    const [adminAddress, chainId, accounts] = await Promise.all([
      readContract.admin(),
      window.ethereum.request({ method: "eth_chainId" }),
      window.ethereum.request({ method: "eth_accounts" })
    ]);
    isAdmin = Number(chainId) === BSC_CHAIN_ID && Boolean(accounts[0]) &&
      accounts[0].toLowerCase() === account.toLowerCase() &&
      adminAddress.toLowerCase() === account.toLowerCase();
    updateAdminVisibility();
    $("adminStatus").textContent = isAdmin ? "Admin access enabled" : "Access denied";
    $("adminStatus").classList.toggle("denied", !isAdmin);
    if (isAdmin) await loadAdminData();
  } catch (error) {
    isAdmin = false;
    updateAdminVisibility();
    $("adminStatus").textContent = "Unable to verify access";
    $("adminStatus").classList.add("denied");
    handleError(error);
  }
}

async function loadAdminData() {
  if (!isAdmin) return;
  $("adminControls").disabled = true;
  try {
    const [
      globalHold,
      globalBlock,
      globalRoi,
      investmentFee,
      withdrawalFee,
      levelIncome,
      withdrawalStart,
      withdrawalEnd
    ] = await Promise.all([
      readContract.globalHold(),
      readContract.globalBlock(),
      readContract.globalRoiRate(),
      readContract.investmentFeePct(),
      readContract.withdrawalFeePct(),
      readContract.levelIncomePermille(),
      readContract.withdrawWindowStart(),
      readContract.withdrawWindowEnd()
    ]);

    setToggle("globalHoldButton", globalHold);
    setToggle("globalBlockButton", globalBlock);
    $("globalRoiInput").value = globalRoi.toString();
    $("investmentFeeInput").value = investmentFee.toString();
    $("withdrawalFeeInput").value = withdrawalFee.toString();
    $("levelIncomeInput").value = levelIncome.toString();
    $("withdrawStartInput").value = localDateTimeValue(dateFromTimestamp(withdrawalStart));
    $("withdrawEndInput").value = localDateTimeValue(dateFromTimestamp(withdrawalEnd));
    $("adminStatus").textContent = "Admin access enabled";
    $("adminControls").disabled = false;
  } catch (error) {
    $("adminStatus").textContent = "Unable to load settings. Refresh to retry.";
    handleError(error);
  }
}

function setToggle(buttonId, value) {
  const button = $(buttonId);
  button.dataset.value = value ? "true" : "false";
  button.textContent = value ? "Disable" : "Enable";
  button.classList.toggle("primary-button", value);
  button.classList.toggle("secondary-button", !value);
}

async function executeAdminAction(button, message, action) {
  if (!isAdmin) {
    toast("Only the contract admin wallet can perform this action.");
    return;
  }
  try {
    setBusy(button, true);
    const [chainId, accounts, adminAddress] = await Promise.all([
      window.ethereum.request({ method: "eth_chainId" }),
      window.ethereum.request({ method: "eth_accounts" }),
      readContract.admin()
    ]);
    if (Number(chainId) !== BSC_CHAIN_ID || !accounts[0] ||
        accounts[0].toLowerCase() !== account.toLowerCase() ||
        adminAddress.toLowerCase() !== account.toLowerCase()) {
      isAdmin = false;
      $("adminControls").disabled = true;
      updateAdminVisibility();
      throw new Error("Admin account or network changed. Reconnect your wallet.");
    }
    const tx = await action();
    toast(`${message} Waiting for confirmation...`);
    await tx.wait();
    toast(`${message} confirmed.`);
    await loadAdminData();
    await loadGlobalData();
    if ($("adminUserAddress").value) await loadUserControlState();
  } catch (error) {
    handleError(error);
  } finally {
    setBusy(button, false);
    if ((button === $("holdUserButton") || button === $("blockUserButton")) && !userControlAddress) {
      button.disabled = true;
    }
  }
}

function requireAddress(inputId, label) {
  const value = $(inputId).value.trim();
  if (!ethers.utils.isAddress(value)) {
    toast(`Enter a valid ${label}.`);
    return null;
  }
  return value;
}

async function loadUserControlState() {
  if (!isAdmin) return;
  userControlAddress = null;
  $("holdUserButton").disabled = true;
  $("blockUserButton").disabled = true;
  const address = requireAddress("adminUserAddress", "user wallet");
  if (!address) return;
  const user = await readContract.users(address);
  if ($("adminUserAddress").value.trim().toLowerCase() !== address.toLowerCase()) return;
  userControlAddress = address.toLowerCase();
  setToggle("holdUserButton", user.isHeld);
  setToggle("blockUserButton", user.isBlocked);
  $("holdUserButton").textContent = user.isHeld ? "Release User" : "Hold User";
  $("blockUserButton").textContent = user.isBlocked ? "Unblock User" : "Block User";
  $("holdUserButton").disabled = false;
  $("blockUserButton").disabled = false;
}

function setSection(sectionName) {
  document.querySelectorAll(".nav-item").forEach((item) =>
    item.classList.toggle("active", item.dataset.section === sectionName)
  );
  document.querySelectorAll(".page-section").forEach((section) =>
    section.classList.toggle("active", section.id === `${sectionName}Section`)
  );
  updateAdminVisibility();
  document.querySelector(".sidebar").classList.remove("open");
}

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => setSection(item.dataset.section));
});
document.querySelector(".menu-button").addEventListener("click", () =>
  document.querySelector(".sidebar").classList.toggle("open")
);

$("connectButton").addEventListener("click", connectWallet);
$("refreshAdminButton").addEventListener("click", checkAdminAccess);
$("refreshButton").addEventListener("click", async () => {
  await loadGlobalData();
  await refreshAccount();
  await refreshWalletToken();
  toast("Dashboard refreshed.");
});
$("signupButton").addEventListener("click", signUp);
$("investButton").addEventListener("click", invest);
$("claimRoiButton").addEventListener("click", claimRoi);
$("withdrawIncomeButton").addEventListener("click", withdrawIncome);
$("withdrawPrincipalButton").addEventListener("click", withdrawPrincipal);

$("tokenSelect").addEventListener("change", refreshAccount);
$("incomeTokenSelect").addEventListener("change", refreshAccount);
$("principalTokenSelect").addEventListener("change", refreshAccount);
$("investTokenSelect").addEventListener("change", refreshWalletToken);

$("maxInvestButton").addEventListener("click", async () => {
  if (!account) return toast("Connect your wallet first.");
  const tokenAddress = $("investTokenSelect").value;
  if (!tokenAddress) return;
  const token = await getToken(tokenAddress);
  const erc20 = new ethers.Contract(tokenAddress, ERC20_ABI, signer);
  const balance = await erc20.balanceOf(account);
  $("investAmount").value = ethers.utils.formatUnits(balance, token.decimals);
});

$("addTokenButton").addEventListener("click", () => {
  const address = requireAddress("adminTokenAddress", "token address");
  if (address) executeAdminAction($("addTokenButton"), "Token addition", () => contract.addToken(address));
});
$("removeTokenButton").addEventListener("click", () => {
  const address = requireAddress("adminTokenAddress", "token address");
  if (address) executeAdminAction($("removeTokenButton"), "Token removal", () => contract.removeToken(address));
});
$("saveInvestmentFeeButton").addEventListener("click", () => {
  const value = $("investmentFeeInput").value;
  if (value === "") return toast("Enter an investment fee.");
  executeAdminAction($("saveInvestmentFeeButton"), "Investment fee update", () => contract.setInvestmentFee(value));
});
$("saveWithdrawalFeeButton").addEventListener("click", () => {
  const value = $("withdrawalFeeInput").value;
  if (value === "") return toast("Enter a withdrawal fee.");
  executeAdminAction($("saveWithdrawalFeeButton"), "Withdrawal fee update", () => contract.setWithdrawalFee(value));
});
$("saveLevelIncomeButton").addEventListener("click", () => {
  const value = $("levelIncomeInput").value;
  if (value === "") return toast("Enter a level income permille.");
  executeAdminAction($("saveLevelIncomeButton"), "Level income update", () => contract.setLevelIncomePermille(value));
});
$("globalHoldButton").addEventListener("click", () => {
  const nextValue = $("globalHoldButton").dataset.value !== "true";
  executeAdminAction($("globalHoldButton"), "Global hold update", () => contract.setGlobalHold(nextValue));
});
$("globalBlockButton").addEventListener("click", () => {
  const nextValue = $("globalBlockButton").dataset.value !== "true";
  executeAdminAction($("globalBlockButton"), "Global block update", () => contract.setGlobalBlock(nextValue));
});
$("saveWithdrawalWindowButton").addEventListener("click", () => {
  try {
    const start = timestampFromLocalDateTime($("withdrawStartInput").value);
    const end = timestampFromLocalDateTime($("withdrawEndInput").value);
    if (end < start) return toast("Withdrawal end must not be before start.");
    return executeAdminAction($("saveWithdrawalWindowButton"), "Withdrawal window update", () =>
      contract.setWithdrawalWindow(start, end)
    );
  } catch (error) {
    handleError(error);
  }
});
$("saveGlobalRoiButton").addEventListener("click", () => {
  const value = $("globalRoiInput").value;
  if (value === "") return toast("Enter a global ROI rate.");
  executeAdminAction($("saveGlobalRoiButton"), "Global ROI update", () => contract.setGlobalRoiRate(value));
});
$("setMonthlyRoiButton").addEventListener("click", () =>
  executeAdminAction($("setMonthlyRoiButton"), "8% monthly ROI update", () => contract.setGlobalRoiRate(8))
);
$("saveUserRoiButton").addEventListener("click", () => {
  const address = requireAddress("userRoiAddress", "user wallet");
  const value = $("userRoiInput").value;
  if (!address) return;
  if (value === "") return toast("Enter a user ROI rate.");
  executeAdminAction($("saveUserRoiButton"), "User ROI update", () => contract.setUserRoiRate(address, value));
});
$("adminUserAddress").addEventListener("change", () => {
  loadUserControlState().catch(handleError);
});
$("adminUserAddress").addEventListener("input", () => {
  userControlAddress = null;
  $("holdUserButton").disabled = true;
  $("blockUserButton").disabled = true;
});
$("holdUserButton").addEventListener("click", () => {
  const address = requireAddress("adminUserAddress", "user wallet");
  if (!address) return;
  const nextValue = $("holdUserButton").dataset.value !== "true";
  executeAdminAction($("holdUserButton"), "User hold update", () => contract.setUserHold(address, nextValue));
});
$("blockUserButton").addEventListener("click", () => {
  const address = requireAddress("adminUserAddress", "user wallet");
  if (!address) return;
  const nextValue = $("blockUserButton").dataset.value !== "true";
  executeAdminAction($("blockUserButton"), "User block update", () => contract.setUserBlock(address, nextValue));
});

if (window.ethereum) {
  window.ethereum.on("accountsChanged", () => {
    if (!connecting) window.location.reload();
  });
  window.ethereum.on("chainChanged", () => {
    if (!connecting) window.location.reload();
  });
}

initReadProvider().catch((error) => {
  console.error(error);
  toast("Could not load contract data. Check BNB RPC access.");
});
