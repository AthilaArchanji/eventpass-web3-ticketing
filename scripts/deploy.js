const { ethers } = require("hardhat");

async function main() {
  const Factory = await ethers.getContractFactory("EventFactory");
  const factory = await Factory.deploy();
  await factory.waitForDeployment();

  console.log("EventFactory deployed at:", await factory.getAddress());
  console.log("Copy this ABI into frontend/app.js:");
  console.log(JSON.stringify(Factory.interface.fragments, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
