// Usage: npx hardhat run scripts/mint-xof.js --network sepolia
// Mints XOF to a given address using TransferManager.mintXOF() (owner-only)
const { ethers } = require("hardhat");
const addresses = require("../deployed-addresses.json");

const RECIPIENT = process.env.RECIPIENT || addresses.deployer;
const AMOUNT    = process.env.AMOUNT    || "10000000"; // 10M XOF default

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deployer :", deployer.address);
  console.log("Recipient:", RECIPIENT);
  console.log("Amount   :", AMOUNT, "XOF");

  const TransferManager = await ethers.getContractAt(
    "TransferManager",
    addresses.contracts.TransferManager
  );

  const tx = await TransferManager.mintXOF(RECIPIENT, ethers.parseUnits(AMOUNT, 18));
  await tx.wait();
  console.log("Minted! Tx:", tx.hash);

  const XOFToken = await ethers.getContractAt("XOFToken", addresses.contracts.XOFToken);
  const balance = await XOFToken.balanceOf(RECIPIENT);
  console.log("New balance:", ethers.formatUnits(balance, 18), "XOF");
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
