# Quantum readiness

This document examines the SW3 contracts on `master` for attacks by a quantum computer. It lists each cryptographic primitive that the contracts use. For each primitive, it tells if the primitive is safe, what fails if it is not safe, and what must change.

The scope is the contracts that `master` deploys on Gnosis Chain and Sepolia:

- `ERC20SimpleSwap` (`contracts/ERC20SimpleSwap.sol`), the chequebook
- `SimpleSwapFactory` (`contracts/SimpleSwapFactory.sol`)
- `PriceOracle` (`contracts/PriceOracle.sol`)
- `Ownable` (`contracts/access/Ownable.sol`)

The BZZ token contract is not in this repository. It is not in the scope.

## 1. Summary

The hash function is safe. The signatures are not safe.

| Primitive                                                        | Where                                                       | Status           | Change needed                        |
| ---------------------------------------------------------------- | ----------------------------------------------------------- | ---------------- | ------------------------------------ |
| keccak256                                                        | All contracts                                               | Safe             | No                                   |
| ECDSA signatures of cheques (issuer)                             | `ERC20SimpleSwap._cashChequeInternal`                       | Fails            | Yes, with a Swarm protocol change    |
| ECDSA signatures of cash-out and timeout approvals (beneficiary) | `ERC20SimpleSwap.cashCheque`, `setCustomHardDepositTimeout` | Fails            | Yes, with a Swarm protocol change    |
| ECDSA keys of Ethereum accounts (`msg.sender`, issuer, owner)    | All contracts                                               | Fails            | Yes, but the chain must change first |
| 160-bit contract addresses from `CREATE2`                        | `SimpleSwapFactory.deploySimpleSwap`                        | Safe in practice | No, but see section 4.2              |

All failures come from elliptic-curve cryptography. The contracts do not use a hash in a way that a quantum computer breaks.

## 2. Terms

- **Quantum computer.** In this document, a large, error-corrected machine that can run the two algorithms below. Such a machine does not exist today.
- **Shor's algorithm.** A quantum algorithm that computes a private key from its public key on an elliptic curve. It breaks all elliptic-curve signatures. A larger curve does not help.
- **Grover's algorithm.** A quantum algorithm that makes a brute-force search faster. A search of 2^n values takes about 2^(n/2) steps.
- **Hash function.** A function that maps data of any length to a fixed-length value, the hash. The contracts use one hash function: keccak256, with a 256-bit output.
- **Preimage.** An input that gives a specified hash.
- **Collision.** Two different inputs that give the same hash.
- **ECDSA on secp256k1.** The signature scheme of Ethereum accounts. `ECDSA.recover` gets the signer address from a signature and a message hash. Each signature discloses the public key of the signer.
- **EIP-712.** A standard for the signature of typed data. The signer signs a hash of the data and of a domain (name, version, chain ID).
- **Post-quantum signature.** A signature scheme that Shor does not break. Examples are hash-based schemes (SPHINCS+) and lattice-based schemes (ML-DSA, also called Dilithium).
- **Chequebook.** One `ERC20SimpleSwap` contract. It holds the BZZ of one Bee node, the issuer.
- **Issuer.** The address that writes cheques from a chequebook. In Bee, it is the Ethereum address of the node.
- **Beneficiary.** The address that receives the value of a cheque.
- **Cheque.** An off-chain message that the issuer signs. It gives the cumulative amount that the chequebook owes to a beneficiary. The beneficiary cashes the cheque on chain.
- **Hard deposit.** An amount in the chequebook that the issuer reserves for one beneficiary. The issuer can decrease it only after a timeout.
- **Swarm handshake.** The first message exchange between two Bee nodes. Each node signs its address, so the handshake discloses the public key of the node.

## 3. How a quantum computer attacks each kind of primitive

**Hash functions.** Only Grover applies. Grover halves the security level in bits. keccak256 keeps about 128 bits of preimage security. Collision search gets less speedup than preimage search. For keccak256, collision security stays above 2^85 in theory and near 2^128 in practice. Both levels are safe.

**Elliptic-curve signatures.** Shor applies. When the public key is known, Shor computes the private key. The only fix is a different signature scheme.

## 4. What is safe and needs no change

### 4.1 keccak256

All uses of keccak256 keep the full 256-bit output. With Grover, each use keeps about 128 bits of security.

| Use                      | Location                                                | Property that the use needs                                      |
| ------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------- |
| EIP-712 type hashes      | `contracts/ERC20SimpleSwap.sol:53`, `:55`, `:59`, `:63` | None (fixed labels)                                              |
| EIP-712 domain separator | `contracts/ERC20SimpleSwap.sol:83`                      | Collision                                                        |
| EIP-712 digest           | `contracts/ERC20SimpleSwap.sol:102`                     | Collision and second preimage                                    |
| Cheque hash              | `contracts/ERC20SimpleSwap.sol:415`                     | Collision and second preimage                                    |
| Cash-out hash            | `contracts/ERC20SimpleSwap.sol:431`                     | Collision and second preimage                                    |
| Timeout hash             | `contracts/ERC20SimpleSwap.sol:451`                     | Collision and second preimage                                    |
| `CREATE2` salt           | `contracts/SimpleSwapFactory.sol:40`                    | None (the salt only makes the address different for each sender) |

The signed data also has good replay protection. Each hash includes the chequebook address, and the domain includes the chain ID. A quantum computer does not change this.

### 4.2 Contract addresses from `CREATE2`

`SimpleSwapFactory.deploySimpleSwap` makes the address of a chequebook from a hash of the sender and a salt. An Ethereum address has only 160 bits. A collision search between a `CREATE2` address and the address of a private key costs about 2^80 steps without a quantum computer. In theory, a quantum computer decreases this cost.

With such a collision, a malicious issuer controls a chequebook address also as an account. The issuer can then move the BZZ out of the chequebook with a token approval, and the hard deposits are not safe. But a quantum computer also gives the issuer key itself (section 5), so this attack adds no new risk. The quantum collision algorithms also need very large quantum memory. No change is needed now.

### 4.3 Payment logic

The checks of `paidOut`, `totalPaidOut`, the hard deposits and the timeouts use only integer arithmetic and time. They need no change.

## 5. What fails and what must change

The list is in order of impact, the highest first.

### 5.1 Issuer key: cheques and chequebook funds

**Location.** `_cashChequeInternal` (`contracts/ERC20SimpleSwap.sol:165`) checks the issuer signature of a cheque. `withdraw`, `increaseHardDeposit` and `prepareDecreaseHardDeposit` check `msg.sender == issuer`.

**Attack.** The issuer is the Ethereum key of the Bee node. The Swarm handshake discloses the public key of each node to each peer. Each cheque and each transaction of the issuer also discloses it. Shor computes the private key.

**Result.**

- The attacker signs a cheque with a very large `cumulativePayout` for an address that it controls. Then it cashes the cheque and takes all liquid funds of the chequebook.
- The attacker calls `withdraw` as the issuer and takes all liquid funds.
- After the timeout, the attacker decreases the hard deposits and takes those funds too.
- The attacker gets all other assets of the node account, and the node identity in Swarm.

**What must change.**

1. Bee must sign cheques with a post-quantum signature scheme.
2. The chequebook must check that scheme in place of `ECDSA.recover`.
3. The chequebook must store a post-quantum public key, or a hash of it, for the issuer.

The issuer of a chequebook cannot change. `init` sets it one time, and no function changes it. Thus a move to a post-quantum key needs a new chequebook for each node. Plan a new chequebook version, and a migration for each node.

Post-quantum signatures are large. ML-DSA signatures are about 2.4 KB. SPHINCS+ signatures are about 8 to 50 KB. `cashCheque` can check two signatures, so its gas cost increases much. Measure this cost before a selection.

### 5.2 Beneficiary key: cash-out and timeout approvals

**Location.** `cashCheque` (`contracts/ERC20SimpleSwap.sol:255`) and `setCustomHardDepositTimeout` (`contracts/ERC20SimpleSwap.sol:382`) check a beneficiary signature. `cashChequeBeneficiary` uses `msg.sender` as the beneficiary.

**Attack.** The beneficiary is also the Ethereum key of a Bee node. Its public key is public, as in section 5.1. Shor computes the private key.

**Result.**

- The attacker cashes the cheques of the victim and sends the value to an address that it controls. The attacker needs a cheque that the victim did not cash. Old cheques on chain do not help, because cheques are cumulative. But with the node key, the attacker can act as the victim node and receive new cheques from its peers.
- The attacker approves a short hard deposit timeout for the victim. Then the issuer can remove the hard deposit of the victim fast.

**What must change.** The same change as section 5.1: a post-quantum signature in Bee and a new check in the chequebook for the beneficiary signatures.

### 5.3 Ethereum accounts

**Location.** `PriceOracle` uses `Ownable`. The chequebook uses `msg.sender` for the issuer and the beneficiary.

**Attack.** An account discloses its public key in its first transaction. Shor computes the private key.

**Result.**

| Account                | What the attacker gets                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| Owner of `PriceOracle` | The swap price (`updatePrice`), the cheque value deduction (`updateChequeValueDeduction`) and the ownership |
| Issuer                 | All funds of the chequebook (section 5.1)                                                                   |
| Beneficiary            | All cheques that the victim did not cash (section 5.2)                                                      |

**What must change.** The fix is at the chain level, in Gnosis Chain and Ethereum. The contracts can prepare now:

1. Keep the `PriceOracle` owner in a multisig whose owner keys have not sent a transaction. An address that never signed does not disclose its public key.
2. Give the chequebook a way to move to a new issuer address, or a clear migration to a new chequebook.

## 6. Checklist

Use this list to examine `master` and each new change for quantum readiness.

1. Find each use of `ecrecover`, `ECDSA.recover` and `recoverEIP712`. Each one fails against a quantum computer.
2. Find each new elliptic-curve primitive: precompiles `0x06`, `0x07` and `0x08` (BN254), BLS12-381 precompiles, and Groth16 or KZG verifiers. Each one fails against a quantum computer.
3. Make sure that each hash in a security check has a full 256-bit output.
4. Make sure that each signed message includes the chequebook address and the chain ID, so that a signature is valid in one place only.
5. Make sure that each owner and issuer address can move to a new address.
6. Do not make a key or an owner address permanent in a new contract.

## 7. Recommendations

1. Do not change keccak256. It is safe.
2. Start a Swarm protocol discussion about post-quantum cheques. Include the gas cost of `cashCheque` with two larger signatures (sections 5.1 and 5.2).
3. Plan a new chequebook version that can change its issuer key, and a migration path for each node (section 5.1).
4. Keep the `PriceOracle` owner in a multisig with owner keys that have not signed a transaction (section 5.3).
5. Watch the Gnosis Chain and Ethereum plans for post-quantum accounts (section 5.3).
