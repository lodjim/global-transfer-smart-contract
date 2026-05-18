const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");

// ─── Fixtures ──────────────────────────────────────────────────────────────────

/**
 * Deploys the full system exactly as the deploy script does.
 * loadFixture snapshots EVM state and restores it before each test.
 */
async function deployFullSystemFixture() {
  const [owner, alice, bob, carol] = await ethers.getSigners();

  const XOFToken = await ethers.getContractFactory("XOFToken");
  const xofToken = await XOFToken.deploy(owner.address);
  await xofToken.waitForDeployment();

  const MintableToken = await ethers.getContractFactory("MintableToken");
  const eurToken = await MintableToken.deploy("EUR Stablecoin", "EUR", 18, owner.address);
  await eurToken.waitForDeployment();
  const usdToken = await MintableToken.deploy("USD Stablecoin", "USD", 18, owner.address);
  await usdToken.waitForDeployment();

  const RateOracle = await ethers.getContractFactory("RateOracle");
  const rateOracle = await RateOracle.deploy(owner.address);
  await rateOracle.waitForDeployment();

  const TransferManager = await ethers.getContractFactory("TransferManager");
  const transferManager = await TransferManager.deploy(
    await xofToken.getAddress(),
    await rateOracle.getAddress(),
    owner.address
  );
  await transferManager.waitForDeployment();

  const EUR_RATE = ethers.parseUnits("655.957", 18);
  const USD_RATE = ethers.parseUnits("598", 18);
  await rateOracle.setRate(await eurToken.getAddress(), EUR_RATE);
  await rateOracle.setRate(await usdToken.getAddress(), USD_RATE);

  const managerAddress = await transferManager.getAddress();
  await xofToken.transferOwnership(managerAddress);
  await eurToken.transferOwnership(managerAddress);
  await usdToken.transferOwnership(managerAddress);

  return { xofToken, eurToken, usdToken, rateOracle, transferManager, EUR_RATE, USD_RATE, owner, alice, bob, carol };
}

/**
 * Same as above but mints 10,000 XOF to alice BEFORE ownership transfer,
 * so alice can initiate transfers in tests.
 */
async function deployWithPreMintedXOFFixture() {
  const [owner, alice, bob, carol] = await ethers.getSigners();

  const XOFToken = await ethers.getContractFactory("XOFToken");
  const xofToken = await XOFToken.deploy(owner.address);
  await xofToken.waitForDeployment();

  const MintableToken = await ethers.getContractFactory("MintableToken");
  const eurToken = await MintableToken.deploy("EUR Stablecoin", "EUR", 18, owner.address);
  await eurToken.waitForDeployment();
  const usdToken = await MintableToken.deploy("USD Stablecoin", "USD", 18, owner.address);
  await usdToken.waitForDeployment();

  const RateOracle = await ethers.getContractFactory("RateOracle");
  const rateOracle = await RateOracle.deploy(owner.address);
  await rateOracle.waitForDeployment();

  const TransferManager = await ethers.getContractFactory("TransferManager");
  const transferManager = await TransferManager.deploy(
    await xofToken.getAddress(),
    await rateOracle.getAddress(),
    owner.address
  );
  await transferManager.waitForDeployment();

  const EUR_RATE = ethers.parseUnits("655.957", 18);
  const USD_RATE = ethers.parseUnits("598", 18);
  await rateOracle.setRate(await eurToken.getAddress(), EUR_RATE);
  await rateOracle.setRate(await usdToken.getAddress(), USD_RATE);

  // Mint BEFORE transferring ownership
  const ALICE_XOF = ethers.parseUnits("10000", 18);
  await xofToken.connect(owner).mint(alice.address, ALICE_XOF);

  const managerAddress = await transferManager.getAddress();
  await xofToken.transferOwnership(managerAddress);
  await eurToken.transferOwnership(managerAddress);
  await usdToken.transferOwnership(managerAddress);

  return { xofToken, eurToken, usdToken, rateOracle, transferManager, EUR_RATE, USD_RATE, ALICE_XOF, owner, alice, bob, carol };
}

// ─── XOFToken (MintableToken) ─────────────────────────────────────────────────

describe("XOFToken", function () {
  // Use standalone deployment for direct mint/burn tests (owner still holds token)
  async function standaloneTokenFixture() {
    const [owner, alice] = await ethers.getSigners();
    const XOFToken = await ethers.getContractFactory("XOFToken");
    const token = await XOFToken.deploy(owner.address);
    await token.waitForDeployment();
    return { token, owner, alice };
  }

  it("deploys with correct name, symbol, and decimals", async function () {
    const { token } = await loadFixture(standaloneTokenFixture);
    expect(await token.name()).to.equal("XOF Token");
    expect(await token.symbol()).to.equal("XOF");
    expect(await token.decimals()).to.equal(18);
  });

  it("starts with zero total supply", async function () {
    const { token } = await loadFixture(standaloneTokenFixture);
    expect(await token.totalSupply()).to.equal(0n);
  });

  it("owner can mint tokens to any address", async function () {
    const { token, owner, alice } = await loadFixture(standaloneTokenFixture);
    const amount = ethers.parseUnits("1000", 18);
    await token.connect(owner).mint(alice.address, amount);
    expect(await token.balanceOf(alice.address)).to.equal(amount);
    expect(await token.totalSupply()).to.equal(amount);
  });

  it("owner can burn tokens from any address", async function () {
    const { token, owner, alice } = await loadFixture(standaloneTokenFixture);
    const amount = ethers.parseUnits("1000", 18);
    await token.connect(owner).mint(alice.address, amount);
    await token.connect(owner).burn(alice.address, amount);
    expect(await token.balanceOf(alice.address)).to.equal(0n);
    expect(await token.totalSupply()).to.equal(0n);
  });

  it("non-owner cannot mint", async function () {
    const { token, alice } = await loadFixture(standaloneTokenFixture);
    await expect(
      token.connect(alice).mint(alice.address, ethers.parseUnits("100", 18))
    ).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount");
  });

  it("non-owner cannot burn", async function () {
    const { token, owner, alice } = await loadFixture(standaloneTokenFixture);
    await token.connect(owner).mint(alice.address, ethers.parseUnits("100", 18));
    await expect(
      token.connect(alice).burn(alice.address, ethers.parseUnits("100", 18))
    ).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount");
  });

  it("burn reverts when balance is insufficient", async function () {
    const { token, owner, alice } = await loadFixture(standaloneTokenFixture);
    await expect(
      token.connect(owner).burn(alice.address, ethers.parseUnits("1", 18))
    ).to.be.revertedWithCustomError(token, "ERC20InsufficientBalance");
  });
});

// ─── RateOracle ───────────────────────────────────────────────────────────────

describe("RateOracle", function () {
  it("stores rate correctly after setRate", async function () {
    const { rateOracle, eurToken, EUR_RATE } = await loadFixture(deployFullSystemFixture);
    expect(await rateOracle.getRate(await eurToken.getAddress())).to.equal(EUR_RATE);
  });

  it("getRate returns 0 for an unregistered token", async function () {
    const { rateOracle } = await loadFixture(deployFullSystemFixture);
    const unknown = ethers.Wallet.createRandom().address;
    expect(await rateOracle.getRate(unknown)).to.equal(0n);
  });

  it("setRate emits RateUpdated with correct arguments", async function () {
    const { rateOracle, owner } = await loadFixture(deployFullSystemFixture);
    const fakeToken = ethers.Wallet.createRandom().address;
    const newRate = ethers.parseUnits("1000", 18);
    await expect(rateOracle.connect(owner).setRate(fakeToken, newRate))
      .to.emit(rateOracle, "RateUpdated")
      .withArgs(fakeToken, newRate);
  });

  it("owner can update an existing rate", async function () {
    const { rateOracle, owner, eurToken } = await loadFixture(deployFullSystemFixture);
    const updatedRate = ethers.parseUnits("660", 18);
    await rateOracle.connect(owner).setRate(await eurToken.getAddress(), updatedRate);
    expect(await rateOracle.getRate(await eurToken.getAddress())).to.equal(updatedRate);
  });

  it("non-owner cannot set a rate", async function () {
    const { rateOracle, alice } = await loadFixture(deployFullSystemFixture);
    const fakeToken = ethers.Wallet.createRandom().address;
    await expect(
      rateOracle.connect(alice).setRate(fakeToken, ethers.parseUnits("100", 18))
    ).to.be.revertedWithCustomError(rateOracle, "OwnableUnauthorizedAccount");
  });

  it("setRate reverts on zero address", async function () {
    const { rateOracle, owner } = await loadFixture(deployFullSystemFixture);
    await expect(
      rateOracle.connect(owner).setRate(ethers.ZeroAddress, ethers.parseUnits("100", 18))
    ).to.be.revertedWith("RateOracle: zero address");
  });
});

// ─── TransferManager ──────────────────────────────────────────────────────────

describe("TransferManager", function () {
  describe("Deployment", function () {
    it("stores correct xofToken and rateOracle addresses", async function () {
      const { transferManager, xofToken, rateOracle } = await loadFixture(deployFullSystemFixture);
      expect(await transferManager.xofToken()).to.equal(await xofToken.getAddress());
      expect(await transferManager.rateOracle()).to.equal(await rateOracle.getAddress());
    });

    it("TransferManager is the owner of all tokens after setup", async function () {
      const { transferManager, xofToken, eurToken, usdToken } = await loadFixture(deployFullSystemFixture);
      const managerAddress = await transferManager.getAddress();
      expect(await xofToken.owner()).to.equal(managerAddress);
      expect(await eurToken.owner()).to.equal(managerAddress);
      expect(await usdToken.owner()).to.equal(managerAddress);
    });
  });

  describe("initiateTransfer — success", function () {
    it("burns XOF from sender and mints correct EUR amount to recipient", async function () {
      const { transferManager, xofToken, eurToken, alice, bob } =
        await loadFixture(deployWithPreMintedXOFFixture);

      const amountXOF = ethers.parseUnits("655.957", 18); // exactly 1 EUR
      const expectedEUR = ethers.parseUnits("1", 18);

      const aliceXOFBefore = await xofToken.balanceOf(alice.address);

      await transferManager.connect(alice).initiateTransfer(
        bob.address, amountXOF, await eurToken.getAddress()
      );

      expect(await xofToken.balanceOf(alice.address)).to.equal(aliceXOFBefore - amountXOF);
      expect(await eurToken.balanceOf(bob.address)).to.equal(expectedEUR);
    });

    it("burns XOF from sender and mints correct USD amount to recipient", async function () {
      const { transferManager, xofToken, usdToken, alice, bob } =
        await loadFixture(deployWithPreMintedXOFFixture);

      const amountXOF = ethers.parseUnits("5980", 18); // 10 USD worth
      const expectedUSD = ethers.parseUnits("10", 18);

      await transferManager.connect(alice).initiateTransfer(
        bob.address, amountXOF, await usdToken.getAddress()
      );

      expect(await usdToken.balanceOf(bob.address)).to.equal(expectedUSD);
      expect(await xofToken.balanceOf(alice.address)).to.equal(
        ethers.parseUnits("10000", 18) - amountXOF
      );
    });

    it("emits TransferInitiated and TransferCompleted events with correct args", async function () {
      const { transferManager, eurToken, alice, bob } =
        await loadFixture(deployWithPreMintedXOFFixture);

      const amountXOF = ethers.parseUnits("655.957", 18);
      const expectedEUR = ethers.parseUnits("1", 18);
      const eurAddress = await eurToken.getAddress();

      const tx = transferManager.connect(alice).initiateTransfer(bob.address, amountXOF, eurAddress);

      await expect(tx)
        .to.emit(transferManager, "TransferInitiated")
        .withArgs(alice.address, bob.address, amountXOF, eurAddress);

      await expect(tx)
        .to.emit(transferManager, "TransferCompleted")
        .withArgs(bob.address, expectedEUR, eurAddress);
    });

    it("XOF total supply decreases and target supply increases correctly", async function () {
      const { transferManager, xofToken, eurToken, alice, bob } =
        await loadFixture(deployWithPreMintedXOFFixture);

      const amountXOF = ethers.parseUnits("6559.57", 18); // 10 EUR
      const expectedEUR = ethers.parseUnits("10", 18);
      const xofSupplyBefore = await xofToken.totalSupply();

      await transferManager.connect(alice).initiateTransfer(
        bob.address, amountXOF, await eurToken.getAddress()
      );

      expect(await xofToken.totalSupply()).to.equal(xofSupplyBefore - amountXOF);
      expect(await eurToken.totalSupply()).to.equal(expectedEUR);
    });
  });

  describe("initiateTransfer — reverts", function () {
    it("reverts if rate is not set for target token", async function () {
      const { transferManager, alice, bob } = await loadFixture(deployWithPreMintedXOFFixture);
      const unknownToken = ethers.Wallet.createRandom().address;

      await expect(
        transferManager.connect(alice).initiateTransfer(
          bob.address, ethers.parseUnits("100", 18), unknownToken
        )
      ).to.be.revertedWith("TransferManager: rate not set for target token");
    });

    it("reverts if recipient is zero address", async function () {
      const { transferManager, eurToken, alice } = await loadFixture(deployWithPreMintedXOFFixture);

      await expect(
        transferManager.connect(alice).initiateTransfer(
          ethers.ZeroAddress, ethers.parseUnits("655.957", 18), await eurToken.getAddress()
        )
      ).to.be.revertedWith("TransferManager: zero recipient");
    });

    it("reverts if target token is XOF itself", async function () {
      const { transferManager, xofToken, alice, bob } = await loadFixture(deployWithPreMintedXOFFixture);

      await expect(
        transferManager.connect(alice).initiateTransfer(
          bob.address, ethers.parseUnits("100", 18), await xofToken.getAddress()
        )
      ).to.be.revertedWith("TransferManager: cannot transfer to XOF itself");
    });

    it("reverts if amount is below minimum", async function () {
      const { transferManager, eurToken, alice, bob } = await loadFixture(deployWithPreMintedXOFFixture);

      await expect(
        transferManager.connect(alice).initiateTransfer(
          bob.address, 100n, await eurToken.getAddress() // 100 wei << MIN_TRANSFER (1e15)
        )
      ).to.be.revertedWith("TransferManager: amount too small");
    });

    it("reverts if sender has insufficient XOF balance", async function () {
      const { transferManager, eurToken, xofToken, carol, bob } =
        await loadFixture(deployWithPreMintedXOFFixture);
      // carol has 0 XOF

      await expect(
        transferManager.connect(carol).initiateTransfer(
          bob.address, ethers.parseUnits("655.957", 18), await eurToken.getAddress()
        )
      ).to.be.revertedWithCustomError(xofToken, "ERC20InsufficientBalance");
    });
  });

  describe("Reentrancy protection", function () {
    it("TransferManager is deployed with ReentrancyGuard (nonReentrant on initiateTransfer)", async function () {
      // OZ v5 uses ERC-7201 namespaced storage for ReentrancyGuard.
      // The guard's _status is stored at the slot below (NOT at sequential slot 1).
      // NOT_ENTERED = 1 is set by the constructor; reading this slot confirms the guard is live.
      const { transferManager } = await loadFixture(deployFullSystemFixture);
      const REENTRANCY_GUARD_SLOT =
        "0x9b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00";
      const raw = await ethers.provider.getStorage(
        await transferManager.getAddress(),
        REENTRANCY_GUARD_SLOT
      );
      // Status = 1 means NOT_ENTERED (the guard is armed and no call is in progress)
      expect(BigInt(raw)).to.equal(1n);
    });
  });
});
