type Props = {
  open: boolean;
  onClose: () => void;
};

export function Walkthrough({ open, onClose }: Props) {
  if (!open) return null;
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(event) => event.stopPropagation()}>
        <header>
          <p className="eyebrow">Testnet Walkthrough</p>
          <h2>Launch and trade on GIWA Sepolia</h2>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </header>
        <ol>
          <li>
            <strong>Add GIWA Sepolia.</strong> Connect MetaMask or Rabby, then use Switch to GIWA.
            Chain ID is <code>91342</code>, RPC <code>https://sepolia-rpc.giwa.io</code>, explorer{" "}
            <code>https://sepolia-explorer.giwa.io</code>.
          </li>
          <li>
            <strong>Get testnet ETH.</strong> Use the official faucet at{" "}
            <a href="https://faucet.giwa.io" target="_blank" rel="noreferrer">
              faucet.giwa.io
            </a>{" "}
            or the Nodit faucet at{" "}
            <a href="https://faucet.lambda256.io/giwa-sepolia" target="_blank" rel="noreferrer">
              faucet.lambda256.io/giwa-sepolia
            </a>
            . Keep some ETH for gas. Curve buys spend WETH, so wrap ETH from the trade panel.
          </li>
          <li>
            <strong>Create a token.</strong> Open Create, enter a name and symbol, keep the default
            1.5% trading fee if it is listed, then Preview. Review the config registration, creation
            fee, and predicted addresses before Confirm.
          </li>
          <li>
            <strong>Preview a curve trade.</strong> Open a token from Discover, or paste{" "}
            <code>0xd7Ccf9487F19406B9FA463Ce561bCFdd7fD249E0</code>, enter a buy or sell amount, and
            Preview. Check expected output, minimum received, fee split, and price impact. Confirm
            only after that review. The wallet signature is requested after Confirm.
          </li>
        </ol>
      </aside>
    </div>
  );
}
