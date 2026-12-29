const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const script = fs.readFileSync(path.join(root, "app.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const wallet = "0x1111111111111111111111111111111111111111";
const otherWallet = "0x2222222222222222222222222222222222222222";
const zeroAddress = "0x0000000000000000000000000000000000000000";

function setup(options = {}) {
  const elements = {};
  for (const match of html.matchAll(/id="([^"]+)"/g)) {
    const classes = new Set(match[1] === "dashboardSection" ? ["active"] : []);
    const handlers = {};
    elements[match[1]] = {
      value: "",
      textContent: "",
      innerHTML: "",
      disabled: match[0] === 'id="signupButton"',
      dataset: {},
      classList: {
        add: (value) => classes.add(value),
        remove: (value) => classes.delete(value),
        contains: (value) => classes.has(value),
        toggle(value, enabled) {
          if (enabled === undefined ? !classes.has(value) : enabled) classes.add(value);
          else classes.delete(value);
        }
      },
      addEventListener: (event, handler) => { handlers[event] = handler; },
      dispatch: (event) => handlers[event]()
    };
  }
  let chainId = options.chainId || "0x38";
  let currentWallet = wallet;
  let isRegistered = Boolean(options.registered);
  let reloads = 0;
  let transaction;
  let globalRoi = 5;
  let withdrawalStart = options.withdrawalStart || 0;
  let withdrawalEnd = options.withdrawalEnd || 0;
  const listeners = {};
  const ethereum = {
    on(name, callback) { listeners[name] = callback; },
    async request({ method, params }) {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [currentWallet];
      if (method === "eth_chainId") return chainId;
      if (method === "wallet_switchEthereumChain") {
        chainId = params[0].chainId;
        listeners.chainChanged(chainId);
        return null;
      }
      throw new Error(`Unexpected wallet method: ${method}`);
    }
  };
  const number = { toString: () => "0" };
  class Contract {
    async globalRoiRate() { return { toString: () => String(globalRoi) }; }
    async globalHold() { return false; }
    async globalBlock() { return false; }
    async investmentFeePct() { return number; }
    async levelIncomePermille() { return number; }
    async withdrawWindowStart() { return { toString: () => String(withdrawalStart) }; }
    async withdrawWindowEnd() { return { toString: () => String(withdrawalEnd) }; }
    async withdrawalFeePct() { return number; }
    async totalUsers() { return number; }
    async isWithdrawOpen() { return false; }
    async getAllowedTokens() { return []; }
    async users() {
      if (options.userReadError) throw new Error("User lookup failed");
      return { isRegistered, name: "Test" };
    }
    async getUpline() { return []; }
    async admin() {
      if (options.adminReadError) throw new Error("Admin lookup failed");
      return options.admin ? wallet : otherWallet;
    }
    async setInvestmentFee(value) {
      transaction = ["setInvestmentFee", value];
      return { wait: async () => {} };
    }
    async setGlobalRoiRate(value) {
      transaction = ["setGlobalRoiRate", value];
      if (options.rejectTransaction) throw new Error("Transaction rejected");
      return { wait: async () => { globalRoi = value; } };
    }
    async setWithdrawalWindow(start, end) {
      transaction = ["setWithdrawalWindow", start, end];
      if (options.rejectTransaction) throw new Error("Transaction rejected");
      return { wait: async () => { withdrawalStart = start; withdrawalEnd = end; } };
    }
    async signUp(...args) {
      transaction = args;
      if (options.rejectTransaction) throw new Error("Transaction rejected");
      return { wait: async () => { isRegistered = true; } };
    }
  }
  class Web3Provider {
    getSigner() { return { getAddress: async () => currentWallet }; }
  }
  const context = vm.createContext({
    document: {
      getElementById: (id) => elements[id],
      querySelector: () => ({ addEventListener() {}, classList: { toggle() {}, remove() {} } }),
      querySelectorAll: () => []
    },
    window: { ethereum, location: { reload() { reloads += 1; } }, open() {} },
    ethers: {
      Contract,
      providers: { Web3Provider, JsonRpcProvider: class {} },
      constants: { AddressZero: zeroAddress },
      utils: { isAddress: (value) => /^0x[0-9a-f]{40}$/i.test(value) }
    },
    console, setTimeout, clearTimeout
  });
  vm.runInContext(script, context);
  return {
    elements,
    run: (expression) => vm.runInContext(expression, context),
    setWallet: (value) => { currentWallet = value; },
    getTransaction: () => transaction,
    getReloads: () => reloads
  };
}

test("connects after a network switch and submits registration", async () => {
  const app = setup({ chainId: "0x1" });
  await app.run("connectWallet()");
  assert.equal(app.getReloads(), 0);
  assert.equal(app.elements.signupButton.disabled, false);
  app.elements.signupName.value = "Test";
  app.elements.signupMobile.value = "123";
  await app.run("signUp()");
  assert.deepEqual(Array.from(app.getTransaction()), ["Test", "123", zeroAddress]);
  assert.equal(app.elements.signupButton.disabled, true);
  assert.match(app.elements.signupStatus.textContent, /already registered/);
});

test("registered and unverifiable wallets cannot submit registration", async () => {
  for (const options of [{ registered: true }, { userReadError: true }]) {
    const app = setup(options);
    await app.run("connectWallet()");
    assert.equal(app.elements.signupButton.disabled, true);
    await app.run("signUp()");
    assert.equal(app.getTransaction(), undefined);
  }
});

test("rejects a changed account before sending a registration", async () => {
  const app = setup();
  await app.run("connectWallet()");
  app.elements.signupName.value = "Test";
  app.elements.signupMobile.value = "123";
  app.setWallet(otherWallet);
  await app.run("signUp()");
  assert.equal(app.getTransaction(), undefined);
  assert.match(app.elements.toast.textContent, /changed/);
});

test("a rejected registration remains available to retry", async () => {
  const app = setup({ rejectTransaction: true });
  await app.run("connectWallet()");
  app.elements.signupName.value = "Test";
  app.elements.signupMobile.value = "123";
  await app.run("signUp()");
  assert.equal(app.elements.signupButton.disabled, false);
  assert.match(app.elements.signupStatus.textContent, /not confirmed/);
});

test("admin controls are shown only on the dashboard for the verified admin", async () => {
  for (const options of [{}, { adminReadError: true }]) {
    const app = setup(options);
    await app.run("connectWallet()");
    assert.equal(app.elements.adminSection.classList.contains("active"), false);
    assert.equal(app.elements.adminControls.disabled, true);
  }
  const app = setup({ admin: true });
  assert.equal(app.elements.adminSection.classList.contains("active"), false);
  await app.run("connectWallet()");
  assert.equal(app.elements.adminSection.classList.contains("active"), true);
  assert.equal(app.elements.adminControls.disabled, false);
  app.elements.dashboardSection.classList.remove("active");
  app.run("updateAdminVisibility()");
  assert.equal(app.elements.adminSection.classList.contains("active"), false);
});

test("admin transactions recheck the wallet and use the admin ABI", async () => {
  const app = setup({ admin: true });
  await app.run("connectWallet()");
  const methods = app.run("CONTRACT_ABI").filter((entry) => entry.includes("function "));
  for (const method of [
    "levelIncomePermille", "addToken", "removeToken", "setInvestmentFee",
    "setWithdrawalFee", "setLevelIncomePermille", "setGlobalHold", "setGlobalBlock",
    "setWithdrawalWindow", "setGlobalRoiRate", "setUserRoiRate", "setUserHold", "setUserBlock"
  ]) {
    assert.ok(methods.some((entry) => entry.startsWith(`function ${method}(`)), `${method} missing from ABI`);
  }
  await app.run('executeAdminAction($("saveInvestmentFeeButton"), "Fee update", () => contract.setInvestmentFee("5"))');
  assert.deepEqual(Array.from(app.getTransaction()), ["setInvestmentFee", "5"]);

  const changed = setup({ admin: true });
  await changed.run("connectWallet()");
  changed.setWallet(otherWallet);
  await changed.run('executeAdminAction($("saveInvestmentFeeButton"), "Fee update", () => contract.setInvestmentFee("5"))');
  assert.equal(changed.getTransaction(), undefined);
  assert.equal(changed.elements.adminSection.classList.contains("active"), false);
});

test("the 8% monthly action updates the displayed rate only after confirmation", async () => {
  const app = setup({ admin: true });
  await app.run("connectWallet()");
  assert.equal(app.elements.globalRoi.textContent, "5%");
  await app.elements.setMonthlyRoiButton.dispatch("click");
  assert.deepEqual(Array.from(app.getTransaction()), ["setGlobalRoiRate", 8]);
  assert.equal(app.elements.globalRoi.textContent, "8%");

  const rejected = setup({ admin: true, rejectTransaction: true });
  await rejected.run("connectWallet()");
  await rejected.elements.setMonthlyRoiButton.dispatch("click");
  assert.equal(rejected.elements.globalRoi.textContent, "5%");

  const nonAdmin = setup();
  await nonAdmin.run("connectWallet()");
  await nonAdmin.elements.setMonthlyRoiButton.dispatch("click");
  assert.equal(nonAdmin.getTransaction(), undefined);
  assert.equal(nonAdmin.elements.globalRoi.textContent, "5%");
});

test("withdrawal dates round-trip through local time and update after confirmation", async () => {
  const previousZone = process.env.TZ;
  process.env.TZ = "Asia/Kolkata";
  try {
    const app = setup({ admin: true, withdrawalStart: 1800000001, withdrawalEnd: 1800003601 });
    await app.run("connectWallet()");
    assert.equal(app.elements.withdrawStartInput.value, "2027-01-15T13:30:01");
    assert.equal(app.elements.withdrawEndInput.value, "2027-01-15T14:30:01");
    assert.match(app.elements.withdrawalWindowInfo.textContent, /Closed\..*local time/);

    app.elements.withdrawStartInput.value = "2027-01-15T15:00:01";
    app.elements.withdrawEndInput.value = "2027-01-15T16:00:01";
    await app.elements.saveWithdrawalWindowButton.dispatch("click");
    assert.deepEqual(Array.from(app.getTransaction()), ["setWithdrawalWindow", 1800005401, 1800009001]);
    assert.equal(app.elements.withdrawStartInput.value, "2027-01-15T15:00:01");
    assert.match(app.elements.withdrawWindowSchedule.textContent, /2027/);
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
});

test("withdrawal date validation rejects invalid, reversed, and ambiguous local times", async () => {
  const previousZone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    const app = setup({ admin: true });
    await app.run("connectWallet()");
    for (const [start, end] of [
      ["", "2027-01-15T16:00"],
      ["2027-01-15T16:00", "2027-01-15T15:00"],
      ["2027-03-14T02:30", "2027-03-14T04:00"],
      ["2027-11-07T01:30", "2027-11-07T03:00"]
    ]) {
      app.elements.withdrawStartInput.value = start;
      app.elements.withdrawEndInput.value = end;
      await app.elements.saveWithdrawalWindowButton.dispatch("click");
      assert.equal(app.getTransaction(), undefined);
      assert.ok(app.elements.toast.textContent);
    }
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
});

test("a rejected withdrawal window transaction leaves the displayed schedule unchanged", async () => {
  const app = setup({ admin: true, rejectTransaction: true, withdrawalStart: 1800000001, withdrawalEnd: 1800003601 });
  await app.run("connectWallet()");
  const previous = app.elements.withdrawWindowSchedule.textContent;
  app.elements.withdrawStartInput.value = "2028-01-15T10:30";
  app.elements.withdrawEndInput.value = "2028-01-15T11:30";
  await app.elements.saveWithdrawalWindowButton.dispatch("click");
  assert.equal(app.elements.withdrawWindowSchedule.textContent, previous);
  assert.match(app.elements.toast.textContent, /rejected/i);
});
