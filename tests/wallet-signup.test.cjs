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
    elements[match[1]] = {
      value: "",
      textContent: "",
      innerHTML: "",
      disabled: match[0] === 'id="signupButton"',
      dataset: {},
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener() {}
    };
  }
  const adminNav = { hidden: true };
  let chainId = options.chainId || "0x38";
  let currentWallet = wallet;
  let isRegistered = Boolean(options.registered);
  let reloads = 0;
  let transaction;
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
    async globalRoiRate() { return number; }
    async withdrawWindowStart() { return number; }
    async withdrawWindowEnd() { return number; }
    async withdrawalFeePct() { return number; }
    async totalUsers() { return number; }
    async isWithdrawOpen() { return false; }
    async getAllowedTokens() { return []; }
    async users() {
      if (options.userReadError) throw new Error("User lookup failed");
      return { isRegistered, name: "Test" };
    }
    async getUpline() { return []; }
    async admin() { return otherWallet; }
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
      querySelector: (selector) => selector === ".admin-nav" ? adminNav : { addEventListener() {}, classList: { toggle() {}, remove() {} } },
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
