import { verify } from '../../utils/verify';
import { DeployFunction } from 'hardhat-deploy/types';
import { networkConfig } from '../../helper-hardhat-config';

const func: DeployFunction = async function ({ deployments, getNamedAccounts, network }) {
  const { deploy, log } = deployments;
  const { deployer } = await getNamedAccounts();

  // Get block confirmations for the current network
  const waitBlockConfirmations = networkConfig[network.name]?.blockConfirmations || 1;

  log('----------------------------------------------------');
  const deployArgs: string[] = ['0x543ddb01ba47acb11de34891cd86b675f04840db'];
  const factory = await deploy('SimpleSwapFactory', {
    from: deployer,
    args: deployArgs,
    log: true,
    waitConfirmations: waitBlockConfirmations,
  });

  log(`Factory deployed at address ${factory.address}`);

  // Verify the deployment
  if (network.name === 'testnet' && process.env.ETHERSCAN_API_KEY) {
    log('Verifying...');
    await verify(factory.address, deployArgs);
  }
};

func.tags = ['factory'];
export default func;
