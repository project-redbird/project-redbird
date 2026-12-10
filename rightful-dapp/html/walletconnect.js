import { createAppKit } from "https://esm.sh/@reown/appkit@1.8.23";
import { EthersAdapter } from "https://esm.sh/@reown/appkit-adapter-ethers@1.8.23";
import { defineChain } from "https://esm.sh/@reown/appkit@1.8.23/networks";

/*
 * Reown AppKit / WalletConnect mobile connector — PRODUCTION CLEANUP BUILD H.
 *
 * IMPORTANT: The proven Build G connection/signing handshake is intentionally
 * unchanged. This revision only makes the visible diagnostics concise and
 * keeps the displayed Reown connection state synchronized with the provider.
 */

const DIAG_KEY = "rightful_reown_diagnostics_v1";
const MAX_DIAG_LINES = 50;

function safeValue(value) {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      code: value.code,
      stack: value.stack
    };
  }

  if (value && typeof value === "object") {
    const copy = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === "provider") {
        copy.provider = item ? `[provider ${item.constructor?.name || typeof item}]` : null;
      } else if (typeof item !== "function") {
        copy[key] = item;
      }
    }
    return copy;
  }

  return value;
}

function stringify(value) {
  try {
    return JSON.stringify(safeValue(value));
  } catch {
    return String(value);
  }
}

function readLines() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DIAG_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLines(lines) {
  try {
    localStorage.setItem(DIAG_KEY, JSON.stringify(lines.slice(-MAX_DIAG_LINES)));
  } catch {
    // Diagnostics must never interfere with wallet connection.
  }
}

function renderDiagnostics() {
  const logElement = document.getElementById("reownDiagnosticLog");
  if (logElement) {
    const lines = readLines();
    logElement.textContent = lines.length ? lines.join("\n") : "No Reown events yet.";
    logElement.scrollTop = logElement.scrollHeight;
  }
}

function diag(label, value) {
  const timestamp = new Date().toLocaleTimeString();
  const suffix = arguments.length > 1 ? ` ${stringify(value)}` : "";
  const line = `${timestamp}  ${label}${suffix}`;
  const lines = readLines();
  lines.push(line);
  writeLines(lines);
  renderDiagnostics();
  console.log(`[Rightful Reown] ${label}`, value ?? "");
}

function setReownState(text) {
  const element = document.getElementById("reownState");
  if (element) { element.hidden = true; element.textContent = text; }
}

function clearDiagnostics() {
  try { localStorage.removeItem(DIAG_KEY); } catch {}
  renderDiagnostics();
  diag("DIAGNOSTICS CLEARED");
}

window.RightfulReownDiagnostics = {
  log: diag,
  clear: clearDiagnostics,
  render: renderDiagnostics
};

renderDiagnostics();
diag("PAGE/MODULE LOADED", {
  href: window.location.href,
  visibility: document.visibilityState,
  userAgent: navigator.userAgent
});

const projectId =
  window.REOWN_PROJECT_ID ||
  (typeof REOWN_PROJECT_ID !== "undefined" ? REOWN_PROJECT_ID : "");

await window.RightfulRPC.ready();
const selectedRpcUrl = window.RightfulRPC.getSelectedUrl();
if(!selectedRpcUrl)throw Error("No enabled RPC");

diag("RPC CONFIG", { rpcUrl: selectedRpcUrl });

const blockdag = defineChain({
  id: 1404,
  caipNetworkId: "eip155:1404",
  chainNamespace: "eip155",
  name: "BlockDAG Community Branch",
  nativeCurrency: {
    decimals: 18,
    name: "BlockDAG",
    symbol: "BDAG"
  },
  rpcUrls: {
    default: {
      http: [selectedRpcUrl]
    }
  },
  blockExplorers: {
    default: {
      name: "Community East Explorer",
      url: "https://explorer.east.bdag-us.org"
    }
  }
});

let modal = null;

function configured() {
  return projectId && projectId !== "REPLACE_WITH_REOWN_PROJECT_ID";
}

diag("PROJECT CONFIG", {
  configured: Boolean(configured()),
  projectIdPresent: Boolean(projectId),
  projectIdTail: projectId ? projectId.slice(-6) : ""
});

if (configured()) {
  try {
    diag("CREATE APPKIT BEGIN", { chain: "eip155:1404", origin: window.location.origin });

    modal = createAppKit({
      adapters: [new EthersAdapter()],
      networks: [blockdag],
      defaultNetwork: blockdag,
      customRpcUrls: {
        "eip155:1404": [
          { url: selectedRpcUrl }
        ]
      },
      projectId,
      metadata: {
        name: "Rightful",
        description: "Rightful entitlement portal",
        url: window.location.origin,
        icons: []
      },
      themeMode: "dark",
      debug: false,
      features: {
        analytics: false,
        email: false,
        socials: []
      }
    });

    setReownState("Reown ready — wallet not connected");
    diag("CREATE APPKIT SUCCESS", {
      state: modal?.getState?.(),
      chainId: modal?.getChainId?.(),
      isConnected: modal?.getIsConnected?.(),
      error: modal?.getError?.()
    });

    if (typeof modal?.subscribeEvents === "function") {
      modal.subscribeEvents(event => {
        const data = event?.data || event;
        const eventName = data?.event || data?.type || "event";
        const properties = data?.properties || {};

        // Reown emits the same analytics snapshot repeatedly while a page is
        // open. Keep only connection milestones useful in production support.
        if (["MODAL_OPEN", "SELECT_WALLET", "CONNECT_SUCCESS", "MODAL_CLOSE"].includes(eventName)) {
          diag(`REOWN ${eventName}`, {
            connected: properties.connected,
            wallet: properties.name,
            platform: properties.platform,
            method: properties.method,
            address: data?.address
          });
        }
      });
    }


    if (typeof modal?.subscribeProvider === "function") {
      modal.subscribeProvider(state => {
        const summary = {
          provider: state?.provider ? `[provider ${state.provider.constructor?.name || typeof state.provider}]` : null,
          providerType: state?.providerType,
          address: state?.address,
          error: state?.error ? safeValue(state.error) : null,
          chainId: state?.chainId,
          isConnected: state?.isConnected
        };
        diag("PROVIDER STATE", summary);
        instrumentProvider(state?.provider, "subscribeProvider");
        const connected = Boolean(state?.provider && state?.address);
        setReownState(
          connected
            ? `Connected: ${state.address} / chain ${state.chainId ?? "?"}`
            : state?.error
              ? `Reown error: ${state.error.message || String(state.error)}`
              : "Reown ready — wallet not connected"
        );
      });
    }

    if (typeof modal?.subscribeProviders === "function") {
      modal.subscribeProviders(providers => {
        const eip155Provider = providers?.eip155 || null;
        if (eip155Provider) {
          diag("EVM PROVIDER READY", {
            address: modal?.getAddress?.(),
            chainId: modal?.getChainId?.()
          });
          instrumentProvider(eip155Provider, "subscribeProviders");
          const address = modal?.getAddress?.();
          if (address) {
            setReownState(`Connected: ${address} / chain ${modal?.getChainId?.() ?? "?"}`);
          }
        }
      });
    }
  } catch (error) {
    setReownState(`Reown initialization failed: ${error?.message || error}`);
    diag("CREATE APPKIT FAILED", error);
  }
} else {
  setReownState("Reown project ID is missing");
  diag("APPKIT NOT CREATED — PROJECT ID MISSING");
}

function snapshot(reason) {
  diag(`SNAPSHOT ${reason}`, {
    visibility: document.visibilityState,
    hasModal: Boolean(modal),
    modalState: modal?.getState?.(),
    address: modal?.getAddress?.(),
    chainId: modal?.getChainId?.(),
    isConnected: modal?.getIsConnected?.(),
    providerType: modal?.getWalletProviderType?.(),
    hasProvider: Boolean(modal?.getWalletProvider?.()),
    error: modal?.getError?.() ? safeValue(modal.getError()) : null,
    walletInfo: modal?.getWalletInfo?.()
  });
}

document.addEventListener("visibilitychange", () => {
  // Only log the return to the browser; backgrounding to the wallet is expected.
  if (document.visibilityState === "visible") {
    diag("BROWSER RETURNED", {
      connected: Boolean(currentProvider() && modal?.getAddress?.()),
      address: modal?.getAddress?.(),
      chainId: modal?.getChainId?.()
    });
  }
});
window.addEventListener("pageshow", event => {
  if (event.persisted) {
    diag("BROWSER RESTORED", {
      connected: Boolean(currentProvider() && modal?.getAddress?.()),
      address: modal?.getAddress?.(),
      chainId: modal?.getChainId?.()
    });
  }
});
window.addEventListener("error", event => diag("WINDOW ERROR", { message: event.message, filename: event.filename, lineno: event.lineno }));
window.addEventListener("unhandledrejection", event => diag("UNHANDLED REJECTION", event.reason));

function currentProvider() {
  const directProvider = modal?.getWalletProvider?.() || null;
  if (directProvider) return directProvider;

  const providers = modal?.getProviders?.();
  return providers?.eip155 || null;
}

let instrumentedProvider = null;

function instrumentProvider(provider, reason = "unknown") {
  if (!provider || provider === instrumentedProvider) return;
  instrumentedProvider = provider;

  diag("WC PROVIDER ATTACHED", {
    reason,
    constructor: provider?.constructor?.name || typeof provider,
    hasOn: typeof provider?.on === "function",
    hasRequest: typeof provider?.request === "function"
  });

  if (typeof provider?.on !== "function") return;

  const events = [
    "display_uri",
    "connect",
    "disconnect",
    "session_event",
    "session_update",
    "session_delete",
    "accountsChanged",
    "chainChanged",
    "message",
    "error"
  ];

  for (const eventName of events) {
    try {
      provider.on(eventName, payload => {
        diag(`WC PROVIDER EVENT ${eventName}`, payload);
      });
    } catch (error) {
      diag(`WC PROVIDER LISTENER FAILED ${eventName}`, error);
    }
  }
}

async function waitForProvider(timeoutMs = 120000) {
  const existing = currentProvider();
  if (existing) {
    instrumentProvider(existing, "waitForProvider existing");
    diag("WAIT PROVIDER — EXISTING PROVIDER FOUND");
    return existing;
  }

  diag("WAIT PROVIDER — LISTENING", { timeoutMs });

  return await new Promise((resolve, reject) => {
    let done = false;
    let unsubscribeProvider = null;
    let intervalId = null;
    let timeoutId = null;

    const cleanup = () => {
      if (typeof unsubscribeProvider === "function") unsubscribeProvider();
      if (intervalId !== null) clearInterval(intervalId);
      if (timeoutId !== null) clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", checkConnection);
      window.removeEventListener("focus", checkConnection);
      window.removeEventListener("pageshow", checkConnection);
    };

    const finish = provider => {
      if (done || !provider) return;
      done = true;
      const address = modal?.getAddress?.();
      const chainId = modal?.getChainId?.();
      diag("WALLET CONNECTED", {
        providerType: modal?.getWalletProviderType?.(),
        address,
        chainId
      });
      if (address) {
        setReownState(`Connected: ${address} / chain ${chainId ?? "?"}`);
      }
      cleanup();
      resolve(provider);
    };

    function checkConnection(event) {
      const provider = currentProvider();
      if (event) {
        diag("WAIT PROVIDER — RETURN CHECK", {
          event: event.type,
          visibility: document.visibilityState,
          hasProvider: Boolean(provider),
          isConnected: modal?.getIsConnected?.(),
          address: modal?.getAddress?.(),
          error: modal?.getError?.() ? safeValue(modal.getError()) : null
        });
      }
      finish(provider);
    }

    if (typeof modal?.subscribeProvider === "function") {
      unsubscribeProvider = modal.subscribeProvider(state => {
        instrumentProvider(state?.provider, "waitForProvider subscription");
        diag("WAIT PROVIDER SUBSCRIPTION", {
          hasProvider: Boolean(state?.provider),
          providerType: state?.providerType,
          address: state?.address,
          error: state?.error ? safeValue(state.error) : null,
          chainId: state?.chainId,
          isConnected: state?.isConnected
        });
        finish(state?.provider || currentProvider());
      });
    }

    document.addEventListener("visibilitychange", checkConnection);
    window.addEventListener("focus", checkConnection);
    window.addEventListener("pageshow", checkConnection);

    intervalId = setInterval(() => finish(currentProvider()), 250);

    timeoutId = setTimeout(() => {
      if (done) return;
      done = true;
      diag("WAIT PROVIDER — TIMEOUT", {
        state: modal?.getState?.(),
        address: modal?.getAddress?.(),
        chainId: modal?.getChainId?.(),
        isConnected: modal?.getIsConnected?.(),
        providerType: modal?.getWalletProviderType?.(),
        hasProvider: Boolean(currentProvider()),
        error: modal?.getError?.() ? safeValue(modal.getError()) : null,
        lastEvent: modal?.getEvent?.()
      });
      cleanup();
      reject(new Error(
        "Wallet connection timed out. Return to Rightful and inspect the Reown diagnostic log."
      ));
    }, timeoutMs);

    checkConnection();
  });
}

async function connect() {
  diag("CONNECT() CALLED");
  snapshot("BEFORE CONNECT");

  if (!configured()) {
    const error = new Error("WalletConnect is not configured. Add the Reown project ID to config.js.");
    diag("CONNECT ABORT — NOT CONFIGURED", error);
    throw error;
  }

  if (!modal) {
    const error = new Error("Reown AppKit is not initialized.");
    diag("CONNECT ABORT — NO MODAL", error);
    throw error;
  }

  const existing = currentProvider();
  if (existing) {
    diag("CONNECT — EXISTING PROVIDER RETURNED");
    return existing;
  }

  const providerPromise = waitForProvider();

  try {
    diag("MODAL.OPEN CONNECT BEGIN", { namespace: "eip155" });
    await modal.open({
      view: "Connect",
      namespace: "eip155"
    });
    diag("MODAL.OPEN CONNECT RESOLVED", modal?.getState?.());
  } catch (error) {
    diag("MODAL.OPEN CONNECT FAILED", error);
    throw error;
  }

  try {
    const provider = await providerPromise;
    const address = modal?.getAddress?.();
    const chainId = modal?.getChainId?.();
    diag("CONNECT COMPLETE", {
      address,
      chainId,
      providerType: modal?.getWalletProviderType?.()
    });
    if (address) {
      setReownState(`Connected: ${address} / chain ${chainId ?? "?"}`);
    }
    return provider;
  } catch (error) {
    diag("CONNECT() PROVIDER WAIT FAILED", error);
    throw error;
  }
}


function launchConnectedWalletForRequest() {
  if (!modal) {
    throw new Error("Reown AppKit is not initialized.");
  }

  if (!currentProvider()) {
    throw new Error("WalletConnect session is not connected. Connect the BDAG source wallet first.");
  }

  const walletInfo = modal.getWalletInfo?.();
  const redirect = walletInfo?.redirect || {};

  // For an existing WalletConnect session we do NOT reopen AppKit's Connect
  // view; those wallet choices are intentionally disabled once connected.
  // Instead, send the pending request through the existing provider and open
  // the already-connected wallet. Universal links are preferred on mobile
  // because they preserve the normal browser <-> wallet app handoff better
  // than forcing a second WalletConnect pairing.
  const launchUrl = redirect.universal || redirect.native;

  if (!launchUrl) {
    throw new Error("Reown did not provide a launch URL for the connected wallet.");
  }

  diag("STEP 2 LAUNCH CONNECTED WALLET", {
    wallet: walletInfo?.name || "unknown",
    launchUrl,
    providerType: modal.getWalletProviderType?.(),
    address: modal.getAddress?.(),
    chainId: modal.getChainId?.()
  });

  window.location.href = launchUrl;
  return true;
}

async function disconnect() {
  diag("DISCONNECT() CALLED");
  if (!modal) return;

  if (typeof modal.disconnect === "function") {
    await modal.disconnect();
    diag("DISCONNECT COMPLETE");
    setReownState("Reown ready — wallet not connected");
    return;
  }

  await modal.adapter?.connectionControllerClient?.disconnect?.();
  diag("DISCONNECT COMPLETE");
  setReownState("Reown ready — wallet not connected");
}

window.RightfulWalletConnect = {
  connect,
  launchConnectedWalletForRequest,
  disconnect,
  getAddress: () => modal?.getAddress?.() || ""
};

diag("GLOBAL CONNECTOR EXPOSED", { available: Boolean(window.RightfulWalletConnect) });
