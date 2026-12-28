import { useState } from "react";
import { NavLink, Route, Routes } from "react-router-dom";
import { AmmoraBadge } from "./components/AmmoraBadge";
import { Walkthrough } from "./components/Walkthrough";
import { formatTokenAmount, shortAddress } from "./lib/format";
import { CreatePage } from "./pages/CreatePage";
import { DiscoverPage } from "./pages/DiscoverPage";
import { GraduationPage } from "./pages/GraduationPage";
import { TokenPage } from "./pages/TokenPage";
import { useWallet } from "./wallet";

export function App() {
  const wallet = useWallet();
  const [walkthrough, setWalkthrough] = useState(false);
  const [chooser, setChooser] = useState(false);

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="brand-mark" />
          <span>
            NusaPump
            <small>GIWA Sepolia Launchpad</small>
          </span>
        </NavLink>
        <nav>
          <NavLink to="/">Discover</NavLink>
          <NavLink to="/create">Create</NavLink>
          <NavLink to="/graduation">Graduation</NavLink>
          <button type="button" className="linkish" onClick={() => setWalkthrough(true)}>
            Walkthrough
          </button>
        </nav>
        <div className="wallet-cluster">
          <AmmoraBadge compact />
          {wallet.address ? (
            <>
              <div className="wallet-meta">
                <strong>{shortAddress(wallet.address)}</strong>
                <span>
                  {formatTokenAmount(wallet.ethBalance ?? 0n, 18)} ETH ·{" "}
                  {formatTokenAmount(wallet.wethBalance ?? 0n, 18)} WETH
                </span>
              </div>
              {!wallet.isGiwa ? (
                <button type="button" className="primary" onClick={() => void wallet.switchToGiwa()}>
                  Switch to GIWA
                </button>
              ) : (
                <span className="pill ok">GIWA 91342</span>
              )}
              <button type="button" className="ghost" onClick={wallet.disconnect}>
                Disconnect
              </button>
            </>
          ) : (
            <button type="button" className="primary" onClick={() => setChooser(true)}>
              Connect wallet
            </button>
          )}
        </div>
      </header>

      {!wallet.address ? (
        <div className="banner">
          Read-only browse is on. Connect a wallet to create tokens or sign a reviewed trade.
        </div>
      ) : null}
      {wallet.address && !wallet.isGiwa ? (
        <div className="banner warn">
          Wallet is on chain {wallet.chainId ?? "unknown"}. Switch to GIWA Sepolia (91342) to sign.
          <button type="button" className="primary" onClick={() => void wallet.switchToGiwa()}>
            Add / switch network
          </button>
        </div>
      ) : null}
      {wallet.error ? <div className="banner warn">{wallet.error}</div> : null}

      <main>
        <Routes>
          <Route path="/" element={<DiscoverPage />} />
          <Route path="/create" element={<CreatePage />} />
          <Route path="/graduation" element={<GraduationPage />} />
          <Route path="/token/:address" element={<TokenPage />} />
        </Routes>
      </main>

      <footer className="footer">
        <div>
          <strong>NusaPump</strong>
          <p>GIWA Sepolia testnet launchpad. Transactions stay in preview until you confirm.</p>
        </div>
        <AmmoraBadge />
      </footer>

      <Walkthrough open={walkthrough} onClose={() => setWalkthrough(false)} />

      {chooser ? (
        <div className="modal-backdrop" onClick={() => setChooser(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>Connect a browser wallet</h2>
            <div className="stack">
              {(wallet.wallets.length ? wallet.wallets : [{ id: "injected", name: "Browser wallet" }]).map(
                (item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setChooser(false);
                      void wallet.connect(item.id);
                    }}
                  >
                    {item.name}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
