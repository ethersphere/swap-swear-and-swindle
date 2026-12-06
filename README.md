# SW3 contracts

Contracts for Swap, Swear and Swindle.

**Please note that all contracts within this repository are considered highly experimental and may cause loss of funds if used in production.**

The `master` branch only contains the `SimpleSwap` contract for now. Everything else (full `Swap`, `Swear` and `Swindle`) can be found in the `experimental` branch.

## Quantum readiness

See [docs/QUANTUM_READINESS.md](docs/QUANTUM_READINESS.md) for what a quantum computer breaks in these contracts, what is safe, and what must change.

## Tests

This is a hardhat project using the truffle plugin (for tests as this used to be truffle-based). You can run tests using `yarn test`.

```sh
yarn
yarn test
```

To also generate coverage information use `yarn coverage` instead.

## Fuzzing

This repo also includes Echidna-based, stateful fuzzing for the smart contract suite. The harnesses model multiple actors, exercise state transitions across the swap, factory, and oracle contracts, and check accounting, configuration, non-interference, post-condition, and signature-validation properties.

Fuzz testing repeatedly calls contract functions with randomized inputs and call sequences. Instead of checking a single expected output per test, the harness defines invariants and safety properties that must always hold, and Echidna searches for counterexamples.

This is especially useful for smart contracts because it can uncover edge cases that are easy to miss in example-based tests, including unusual call ordering, boundary values, and state-dependent failures.

### Run The Echidna Suite

The runner uses Docker and the official Echidna image, so you do not need a local Echidna install.

```sh
yarn echidna
```

The runner compiles on the host, deletes stale `artifacts/build-info`, auto-discovers every harness in `contracts/echidna/*Echidna.sol`, and gives each harness its own corpus under `echidna/corpus/by-contract/<HarnessName>/`. Keeping per-harness corpora separate prevents one contract's call shapes from diluting another contract's learning.

For fast smoke runs, target a single harness and trim the campaign budget:

```sh
ECHIDNA_CONTRACT=SimpleSwapFactorySystemEchidna \
ECHIDNA_TEST_LIMIT=5000 \
ECHIDNA_SEQ_LEN=120 \
yarn echidna
```

For longer campaigns, the runner supports these overrides:

```sh
ECHIDNA_IMAGE=ghcr.io/crytic/echidna/echidna:latest yarn echidna
ECHIDNA_DOCKER_PLATFORM=linux/amd64 yarn echidna
ECHIDNA_CONTRACT=ERC20SimpleSwapEchidna yarn echidna
ECHIDNA_TEST_LIMIT=20000 ECHIDNA_SEQ_LEN=200 yarn echidna
ECHIDNA_WORKERS=8 yarn echidna
ECHIDNA_MAX_TIME_DELAY=32 ECHIDNA_MAX_BLOCK_DELAY=32 yarn echidna
```

The harnesses live in `contracts/echidna/` and share the base Echidna config in `echidna/echidna.yaml`. Repo-specific notes on each harness live in `echidna/README.md`.

CI runs the full Echidna campaign on every pull request. See [echidna/README.md](./echidna/README.md#ci).

## Linting

This repo currently uses `solhint` as linter. It can be called through yarn:

```sh
yarn lint
```

## Go-bindings

To generate go bindings use

```sh
yarn abigen
```

This will generate the bindings in the `bindings/` directory. Suitable versions of `solc` and `abigen` have to be installed for this to work.
Alternatively this can also be done through docker:

```sh
docker build -t sw3 -f Dockerfile.abigen .
docker run -v $(pwd)/bindings:/sw3/bindings sw3 yarn abigen
```

In addition to the file from `abigen` this will also generate a go file that includes the runtime bytecode.

The go bindings are automatically generated on every release git tag and the pushed to the [ethersphere/go-sw3-abi](https://github.com/ethersphere/go-sw3-abi) repository.

## Deployments

Swap is deployed on the following networks:

| Network | Factory                                                                                                                | Token                                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Ethereum | -                                                                                                                      | [0x19062190B1925b5b6689D7073fDfC8c2976EF8Cb](https://etherscan.io/address/0x19062190b1925b5b6689d7073fdfc8c2976ef8cb)            |
| Gnosis    | [0xc2d5a532cf69aa9a1378737d8ccdef884b6e7420](https://gnosisscan.io/address/0xC2d5A532cf69AA9A1378737D8ccDEF884B6E7420) | [0xdbf3ea6f5bee45c02255b2c26a16f300502f68da (bridged)](https://gnosisscan.io/address/0xdbf3ea6f5bee45c02255b2c26a16f300502f68da) |

## Test Deployments

Swap is deployed on the following testnets:

| Network | Factory                                                                                                                       | Token                                                                                                                         |
| ------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Sepolia | [0x0fF044F6bB4F684a5A149B46D7eC03ea659F98A1](https://sepolia.etherscan.io/address/0x0fF044F6bB4F684a5A149B46D7eC03ea659F98A1) | [0x543dDb01Ba47acB11de34891cD86B675F04840db](https://sepolia.etherscan.io/address/0x543dDb01Ba47acB11de34891cD86B675F04840db) |

## Overview

### SimpleSwap

`SimpleSwap` is a chequebook-style contract with support hard deposits.

#### Cheques

The issuer can issue cheques. Those are a signed piece of data containing the swap address, a beneficiary, and a cumulative amount. If the beneficiary wishes to cash the cheque it needs to be sent to the contract using the `cashChequeBeneficiary` function. Alternatively anyone else can also cash the cheque using `cashCheque` provided they have a signature from the beneficiary. In that case they might also get a portion of the payout as a fee. If there is not enough liquid balance in the contract part of the cheque might bounce (whether the full cheque was paid out should be verified through the `ChequeCashed` event). Later the beneficiary can try cashing again to get the remaining amount.

#### Hard Deposit

The issuer can lock a certain amount of the balance to a specific beneficiary (`increaseHardDeposit`) to give solvency guarantees up to the amount of the hard deposit. Decreasing a hard deposit is a two step process: First it needs to be prepared (`prepareDecreaseHardDeposit`) to start a security delay, which the beneficiary can use to cash the outstanding cheques. Afterwards the deposit can be decreased (`decreaseHardDeposit`).
The balance not covered by hard deposits can be withdrawn by the issuer at any time.

### Data Formats

#### Signatures

For signing purposes the chequebook uses EIP-712 Ethereum typed structured data hashing and signing. The `EIP712Domain` domain name is `Chequebook` in version `1.0`. The `chainId` field is used, the `verifyingContract` and `salt` fields are omitted.

#### Cheques

| Field            | Type    | Description                    |
| ---------------- | ------- | ------------------------------ |
| swap             | address |  the swap contract this is for |
| beneficiary      | address |  beneficiary of the cheque     |
| cumulativePayout | uint256 | cumulative amount              |

#### CashOut

| Field         | Type    | Description                                    |
| ------------- | ------- | ---------------------------------------------- |
| swap          | address |  the swap contract this is for                 |
| sender        | address | the address allowed to submit this cheque      |
| requestPayout | uint256 | the maximum amount that should be paid out     |
| recipient     | address | the target of the payment                      |
| calleePayout  | uint256 | amount of the payout that should go the caller |

#### CustomHardDepositDecreaseTimeout

| Field           | Type    | Description                      |
| --------------- | ------- | -------------------------------- |
| swap            | address |  the swap contract this is for   |
| beneficiary     | address |  beneficiary of the hard deposit |
| decreaseTimeout | uint256 | new timeout                      |

#### Factory

`SimpleSwap` has an accompanying factory contract `SimpleSwapFactory`. Deploying through the factory guarantees that the `SimpleSwap` contract was deployed with the correct init code.

## Swap

`Swap` is `SimpleSwap` extended with support for promissory notes. You can find it in the `experimental` branch.

## Swear and Swindle

`Swear` and `Swindle` are the contracts for the trial system of sw3. You can find them in the `experimental` branch.


# Price-Oracle contracts

This repo also contains the contracts and tests for the swarm S3 price oracle.

## Deployments

| Network | Address                                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Gnosis    | [0x0FDc5429C50e2a39066D8A94F3e2D2476fcc3b85](https://gnosisscan.io/address/0x0FDc5429C50e2a39066D8A94F3e2D2476fcc3b85#code)        |
| Sepolia | [0xe821533d30A4250e50812Aa060EEb2E8Ef3D98f6](https://sepolia.etherscan.io/address/0xe821533d30A4250e50812Aa060EEb2E8Ef3D98f6#code) |


## Go-bindings

The go bindings are automatically generated on every release git tag and the pushed to the [ethersphere/go-price-oracle-abi](https://github.com/ethersphere/go-price-oracle-abi) repository.


## Releasing for S3 and Oracle

To release a new stable version, tag the commit without the `-rcX` suffix.
For example, to release `v0.4.0`, execute the following command: `git tag v0.4.0 && git push origin v0.4.0`.
This will generate Golang source code for the smart contracts and publish it to the [`ethersphere/go-sw3-abi/`](https://github.com/ethersphere/go-sw3-abi/) repository and https://github.com/ethersphere/go-price-oracle-abi


DONT DO TAGS with RC in it, as currently script is naming the files with those and Bee Node compile cant handle file names with RC in the name.


### Deployments for S3 and Oracle

#### Method

All deployments and Tests are fully dependant on Hardhat Deploy library https://github.com/wighawag/hardhat-deploy and follow best practices used there

##### Prerequisites

Feel free to use public RPCs but if you want extra security and speed, feel free to use Infura, Alchemy or any other private RPC and add full path with your KEY to .env file

##### Steps

1. Run `yarn hardhat compile` to get all the contracts compiled.
2. Run `yarn hardhat test` to run all the tests.
3. Configure `.env` file
   - Set your `WALLET_SECRET` in the `.env` file.
   - Set your `INFURA_TOKEN` in the `.env` file.
4. To deploy all contracts and set roles:
   - Mainnet: `yarn hardhat deploy --network mainnet`
   - Testnet: `yarn hardhat deploy --network testnet`

