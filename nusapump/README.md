# NusaPump — GIWA Sepolia Launchpad

NusaPump is a token launchpad for **GIWA Sepolia** (chain ID `91342`) built with the Ammora TypeScript SDK. Visitors can browse live curves without a wallet. Creating a token, wrapping WETH, trading, and graduating all stay in preview until the user clicks **Confirm**.

Project preferences: `{"name":"NusaPump","preferredOwnerFeePercent":1.5}`

## Requirements

- Node.js 22 or 24
- npm
- A browser wallet such as MetaMask or Rabby for signing

## Local setup

```bash
npm install --save-exact @ammora-protocol/sdk@0.4.4
npm install
npm run dev
```

The app starts at [http://127.0.0.1:5173](http://127.0.0.1:5173).

Production build:

```bash
npm run build
npm run preview
```

## SDK and deployment

This app pins `@ammora-protocol/sdk@0.4.4` and reads the GIWA deployment from the SDK catalog:

- `giwaSepoliaAutoRouteDeploymentCatalog[91342]`
- `giwaSepoliaAutoRouteDeployment`

`getDeploymentCatalog()` is not exported by SDK 0.4.4. NusaPump uses the catalog helpers that this version actually ships.

Launch reads and writes use:

- Config registry `0x6d043014972b87406C4757a5f2d655A24e0b0aF9`
- Launch factory `0x35353a2Dab7426EcCAe6f5FB267702a542ab68fA`
- WETH `0x4200000000000000000000000000000000000006`

New NusaPump policies clone reviewed Config `#15`, then override the trading fee, partner wallet, and leftover receiver. Config `#6` is blocked for new launches.

The preferred owner/trading fee is **1.5%** (`150` bps). If that preset ever fails SDK validation, the Create form shows the supported presets instead.

## Testnet walkthrough

1. **Add GIWA Sepolia.** Connect a wallet and click **Switch to GIWA**. If the network is missing, the app asks the wallet to add:
   - Chain ID: `91342`
   - RPC: `https://sepolia-rpc.giwa.io`
   - Explorer: `https://sepolia-explorer.giwa.io`
   - Currency: ETH
2. **Get testnet ETH.** Use [faucet.giwa.io](https://faucet.giwa.io) or [faucet.lambda256.io/giwa-sepolia](https://faucet.lambda256.io/giwa-sepolia). Keep ETH for gas. Curve buys spend WETH, so wrap ETH from the token trade panel.
3. **Create a token.** Open **Create**, enter a name and symbol, keep the 1.5% fee, then **Preview launch plan**. Review the config registration, creation fee, and fee split. Click **Confirm** only after that review. If a new policy is required, confirm registration first, then confirm token creation.
4. **Preview and confirm a curve trade.** Open a token, enter a buy or sell amount, and click **Preview**. Check expected output, `minimumAmountOut`, fee breakdown, and price impact. Confirm the approval if needed, then confirm the trade.

## App map

- `/` Discover live GIWA launches
- `/create` Create a token from a reviewed launch plan
- `/token/:address` Curve state, quote, buy/sell, wrap, and graduation
- `/graduation` Near-graduation, ready-to-migrate, and graduated boards

Disconnected visitors can use every read-only screen. Wallet connection is requested only after an explicit click.

## Notes

- GIWA Sepolia is a testnet. Do not use this app with real funds.
- The public Ammora Data API does not allow browser CORS, so NusaPump reads launches from GIWA factory `LaunchCreated` events and still supports address lookup.
- A live sample token for reviewers: `0xd7Ccf9487F19406B9FA463Ce561bCFdd7fD249E0`.
- Native ETH pays gas. WETH is the curve quote asset.
