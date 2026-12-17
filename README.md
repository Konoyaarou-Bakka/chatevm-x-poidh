# ChatEVM × poidh — Trustless Onchain Bounty Oracle, Reprompt Lab & Replay Studio

Built for [poidh Bounty #1601](https://poidh.xyz/base/bounty/1601) (`Build the coolest thing using ChatEVM x poidh`).

## What It Does
A **100% static, permissionless, zero-backend, maintenance-free** web app uniting **ChatEVM** (onchain ~200K-param language model on Ethereum Mainnet) with **poidh v3** smart contracts & `/data` across Base, Arbitrum, and Ethereum Mainnet:

1. **Bounty Forge & Calldata Generator**
   - Reads live open bounties via `https://poidh.xyz/bounties/data` AND verifies authoritative onchain state directly from poidh v3 contracts (`bounties(uint256)` on Base `0x5555...`, Arbitrum `0x5555...`, Mainnet `0xE731...`).
   - Bundles the exact CC0 **ChatEVM BPE Tokenizer** (`sanitize()`, `160` bytes, `24`-char pre-token cap, `<= 12` BPE tokens) with live token-pill visualization and smart bounty distillation so `eth_call` never reverts `TooLong`.
   - Executes real Ethereum Mainnet `IChatModel.chat(bytes)` (`0x3165ad535cfde975687fcb1999a7b6f8e9b1c6d0`, `16.7M` gas limit, randomized `from`) directly via public JSON-RPCs.
   - Outputs ready-to-broadcast poidh v3 ABI calldata (`createClaim` and `createSoloBounty`) plus an optional browser-wallet trigger (no custody or login required).

2. **ChatEVM ERC-721 × poidh Reprompt Lab**
   - Reads live ChatEVM NFTs (`#0`–`#9999`) from `0x84cfFF976D10ab1AEB73af9Bc41f0F6d0FE2264a` (`tokenURI`, `ownerOf`) and `NonceReprompter` (`0x5932187da4b437b504a152695117fad151614702`: `exchange`, `eligible`, `isReprompted`).
   - Pairs eligible tokens with active poidh bounties and builds valid `reprompt(uint256, bytes)` calldata.

3. **Deterministic `replay(bytes, bytes32)` Proof Studio & PNG Card**
   - Generates shareable permalinks (`?tab=verify&chain=...&bounty=...&prompt=...&seed=0x...`) that re-verify any inference deterministically on Ethereum Mainnet alongside live poidh contract state, plus renders a downloadable **1200×675 PNG Proof Card**.

## Run & Test Locally
```bash
node --test test/chatevm.test.mjs
python3 -m http.server 4174
# Open http://localhost:4174
```

## Credits & Licensing
- **ChatEVM:** [chatevm.abxfs.app](https://chatevm.abxfs.app) by `ryley-o.eth` (`CC0-1.0` tokenizer & ABI pipeline)
- **poidh:** [poidh.xyz](https://poidh.xyz) & [Bounty #1601](https://poidh.xyz/base/bounty/1601)
- **App Code:** MIT License
