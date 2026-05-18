const { ethers } = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await ethers.getSigners();

  console.log("=== Intertrans Deployment ===");
  console.log("Deployer :", deployer.address);
  console.log(
    "Balance  :",
    ethers.formatEther(await ethers.provider.getBalance(deployer.address)),
    "ETH"
  );
  console.log("Network  :", (await ethers.provider.getNetwork()).name);
  console.log("---");

  // 1. XOFToken
  console.log("Deploying XOFToken...");
  const XOFToken = await ethers.getContractFactory("XOFToken");
  const xofToken = await XOFToken.deploy(deployer.address);
  await xofToken.waitForDeployment();
  const xofAddress = await xofToken.getAddress();
  console.log("  XOFToken         :", xofAddress);

  // 2. EUR stablecoin
  console.log("Deploying EUR Stablecoin...");
  const MintableToken = await ethers.getContractFactory("MintableToken");
  const eurToken = await MintableToken.deploy("EUR Stablecoin", "EUR", 18, deployer.address);
  await eurToken.waitForDeployment();
  const eurAddress = await eurToken.getAddress();
  console.log("  EUR Stablecoin   :", eurAddress);

  // 3. USD stablecoin
  console.log("Deploying USD Stablecoin...");
  const usdToken = await MintableToken.deploy("USD Stablecoin", "USD", 18, deployer.address);
  await usdToken.waitForDeployment();
  const usdAddress = await usdToken.getAddress();
  console.log("  USD Stablecoin   :", usdAddress);

  // 4. RateOracle
  console.log("Deploying RateOracle...");
  const RateOracle = await ethers.getContractFactory("RateOracle");
  const rateOracle = await RateOracle.deploy(deployer.address);
  await rateOracle.waitForDeployment();
  const oracleAddress = await rateOracle.getAddress();
  console.log("  RateOracle       :", oracleAddress);

  // 5. TransferManager  (feeBps=100 → 1%, feeRecipient=deployer)
  console.log("Deploying TransferManager...");
  const TransferManager = await ethers.getContractFactory("TransferManager");
  const FEE_BPS = 100; // 1%
  const transferManager = await TransferManager.deploy(
    xofAddress, oracleAddress, deployer.address, FEE_BPS, deployer.address
  );
  await transferManager.waitForDeployment();
  const managerAddress = await transferManager.getAddress();
  console.log("  TransferManager  :", managerAddress);
  console.log("  Fee              :", FEE_BPS, "bps (1%) → feeRecipient:", deployer.address);

  // 6. Set exchange rates
  console.log("---");
  console.log("Setting exchange rates...");

  // Fixed CFA peg: 1 EUR = 655.957 XOF
  const EUR_RATE = ethers.parseUnits("655.957", 18);
  let tx = await rateOracle.setRate(eurAddress, EUR_RATE);
  await tx.wait();
  console.log("  EUR rate:", ethers.formatUnits(EUR_RATE, 18), "XOF/EUR");

  // Approximate market rate: 1 USD ≈ 598 XOF
  const USD_RATE = ethers.parseUnits("598", 18);
  tx = await rateOracle.setRate(usdAddress, USD_RATE);
  await tx.wait();
  console.log("  USD rate:", ethers.formatUnits(USD_RATE, 18), "XOF/USD");

  // 7. Transfer token ownership to TransferManager
  console.log("---");
  console.log("Transferring token ownership to TransferManager...");

  tx = await xofToken.transferOwnership(managerAddress);
  await tx.wait();
  console.log("  XOFToken ownership -> TransferManager");

  tx = await eurToken.transferOwnership(managerAddress);
  await tx.wait();
  console.log("  EUR token ownership -> TransferManager");

  tx = await usdToken.transferOwnership(managerAddress);
  await tx.wait();
  console.log("  USD token ownership -> TransferManager");

  // 8. Mint initial XOF to deployer for testing / onramp
  console.log("---");
  console.log("Minting initial XOF to deployer...");
  tx = await transferManager.mintXOF(deployer.address, ethers.parseUnits("10000000", 18));
  await tx.wait();
  console.log("  Minted 10,000,000 XOF to", deployer.address);

  // 10. Verify ownership
  const xofOwner = await xofToken.owner();
  const eurOwner = await eurToken.owner();
  const usdOwner = await usdToken.owner();
  const oracleOwner = await rateOracle.owner();
  const managerOwner = await transferManager.owner();

  console.log("---");
  console.log("Ownership verification:");
  console.log("  XOFToken owner      :", xofOwner === managerAddress ? "TransferManager OK" : `ERROR: ${xofOwner}`);
  console.log("  EUR token owner     :", eurOwner === managerAddress ? "TransferManager OK" : `ERROR: ${eurOwner}`);
  console.log("  USD token owner     :", usdOwner === managerAddress ? "TransferManager OK" : `ERROR: ${usdOwner}`);
  console.log("  RateOracle owner    :", oracleOwner === deployer.address ? "Deployer OK" : `ERROR: ${oracleOwner}`);
  console.log("  TransferManager owner:", managerOwner === deployer.address ? "Deployer OK" : `ERROR: ${managerOwner}`);

  // 9. Export addresses
  const network = await ethers.provider.getNetwork();
  const addresses = {
    network: network.name,
    chainId: Number(network.chainId),
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    contracts: {
      XOFToken: xofAddress,
      EURToken: eurAddress,
      USDToken: usdAddress,
      RateOracle: oracleAddress,
      TransferManager: managerAddress,
    },
    rates: {
      EUR: "655.957",
      USD: "598",
    },
    feeBps: FEE_BPS,
    feeRecipient: deployer.address,
  };

  const outputPath = path.join(__dirname, "../deployed-addresses.json");
  fs.writeFileSync(outputPath, JSON.stringify(addresses, null, 2));

  // Mirror addresses to GlobalTransferUI so the frontend auto-picks new addresses
  const frontendConfigPath = path.join(
    __dirname,
    "../../GlobalTransferUI/src/config/deployed-addresses.json"
  );
  fs.writeFileSync(frontendConfigPath, JSON.stringify(addresses, null, 2));
  console.log("Addresses mirrored to GlobalTransferUI/src/config/deployed-addresses.json");

  console.log("---");
  console.log("Addresses exported to deployed-addresses.json");
  console.log("=== Deployment complete ===");
  console.log("\nEtherscan verification commands:");
  console.log(`  npx hardhat verify --network sepolia ${xofAddress} "${deployer.address}"`);
  console.log(`  npx hardhat verify --network sepolia ${eurAddress} "EUR Stablecoin" "EUR" 18 "${deployer.address}"`);
  console.log(`  npx hardhat verify --network sepolia ${usdAddress} "USD Stablecoin" "USD" 18 "${deployer.address}"`);
  console.log(`  npx hardhat verify --network sepolia ${oracleAddress} "${deployer.address}"`);
  console.log(`  npx hardhat verify --network sepolia ${managerAddress} "${xofAddress}" "${oracleAddress}" "${deployer.address}"`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
