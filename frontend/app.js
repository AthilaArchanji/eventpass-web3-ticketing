/* Set this to the EventFactory address printed by scripts/deploy.js. */
const FACTORY_ADDRESS = "0xFe224e5d0e3A390683f6ee91d52063053bAcCF60";
const SEPOLIA_CHAIN_ID = 11155111n;
const FACTORY_ABI = [
  "function createEvent(string _name,uint256 _ticketPrice,uint256 _maxTickets,uint256 _maxPerUser) returns (address)",
  "function checkAvailability(address _eventAddress) view returns (uint256)",
  "function validateTicketViaFactory(address _eventAddress,address _attendee)",
  "function toggleEventPauseViaFactory(address _eventAddress)",
  "function getAllEvents() view returns (address[])",
  "event EventCreated(address indexed eventAddress,string name,uint256 ticketPrice,uint256 maxTickets,address indexed organizer)"
];
const TICKET_ABI = [
  "function name() view returns (string)",
  "function organizer() view returns (address)",
  "function ticketPrice() view returns (uint256)",
  "function maxTickets() view returns (uint256)",
  "function ticketsSold() view returns (uint256)",
  "function isPaused() view returns (bool)",
  "function buyTicket() payable",
  "event TicketBought(address indexed eventAddress,address indexed buyer,uint256 remainingTickets)",
  "event TicketValidated(address indexed eventAddress,address indexed attendee)"
];

const connectButton = document.getElementById("connect-wallet");
const walletAddress = document.getElementById("wallet-address");
const networkStatus = document.getElementById("network-status");
const eventsList = document.getElementById("events-list");
const feed = document.getElementById("activity-feed");
const toast = document.getElementById("toast");
let provider;
let signer;
let factory;
let toastTimeout;
const subscribedEvents = new Set();
const knownEvents = new Set();

function showToast(message, isError = false) {
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("visible");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("visible"), 4200);
}

function shorten(address) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function addActivity(message, icon = "↗") {
  const empty = feed.querySelector(".feed-empty");
  if (empty) empty.remove();
  const item = document.createElement("div");
  item.className = "activity-item";
  const symbol = document.createElement("span");
  symbol.className = "activity-icon";
  symbol.textContent = icon;
  const text = document.createElement("p");
  text.textContent = message;
  const time = document.createElement("time");
  time.textContent = new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit"
  });
  item.append(symbol, text, time);
  feed.prepend(item);
  while (feed.children.length > 12) feed.lastElementChild.remove();
}

function requireFactory() {
  if (!window.ethereum || !provider || !factory) {
    throw new Error("Conecte a MetaMask e configure o endereço da Factory primeiro.");
  }
  if (!signer) {
    throw new Error("Conecte a carteira para assinar esta transação.");
  }
}

async function ensureSepolia() {
  const network = await provider.getNetwork();
  if (network.chainId !== SEPOLIA_CHAIN_ID) {
    networkStatus.innerHTML = '<span class="status-dot"></span> Rede incorreta';
    throw new Error("Troque a rede da MetaMask para Sepolia.");
  }
  networkStatus.innerHTML = '<span class="status-dot"></span> Sepolia';
}

async function connectWallet() {
  if (!window.ethereum) {
    throw new Error("MetaMask não encontrada. Instale a extensão para continuar.");
  }
  provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  signer = await provider.getSigner();
  await ensureSepolia();
  walletAddress.textContent = await signer.getAddress();

  if (!ethers.isAddress(FACTORY_ADDRESS)) {
    factory = null;
    showToast("Carteira conectada. Configure FACTORY_ADDRESS após o deploy.");
    connectButton.textContent = "Carteira conectada";
    return;
  }

  factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, signer);
  connectButton.textContent = "Carteira conectada";
  await loadEvents();
  subscribeToFactory();
}

function subscribeToFactory() {
  factory.removeAllListeners("EventCreated");
  factory.on("EventCreated", async (eventAddress, name, ticketPrice, maxTickets, organizer) => {
    addActivity(`Evento "${name}" criado por ${shorten(organizer)}.`, "✳");
    showToast(`Novo evento "${name}" publicado.`);
    await subscribeToTicket(eventAddress);
    await loadEvents();
  });
}

async function subscribeToTicket(address) {
  const normalized = address.toLowerCase();
  if (subscribedEvents.has(normalized)) return;
  const ticket = new ethers.Contract(address, TICKET_ABI, provider);
  ticket.on("TicketBought", async (eventAddress, buyer, remainingTickets) => {
    addActivity(`Ingresso comprado por ${shorten(buyer)} · ${remainingTickets} restantes.`, "↓");
    showToast(`Compra confirmada para ${shorten(buyer)}.`);
    await loadEvents();
  });
  ticket.on("TicketValidated", async (eventAddress, attendee) => {
    addActivity(`Check-in validado para ${shorten(attendee)}.`, "✓");
    showToast(`Check-in confirmado para ${shorten(attendee)}.`);
    await loadEvents();
  });
  subscribedEvents.add(normalized);
}

async function loadEvents() {
  if (!factory) {
    eventsList.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Configure o endereço da Factory e conecte-se à Sepolia para carregar os eventos.";
    eventsList.append(empty);
    return;
  }

  const addresses = await factory.getAllEvents();
  if (addresses.length === 0) {
    eventsList.replaceChildren();
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Nenhum evento publicado ainda. Seja o primeiro organizador!";
    eventsList.append(empty);
    return;
  }

  const cards = await Promise.all(addresses.map(async (address) => {
    const ticket = new ethers.Contract(address, TICKET_ABI, provider);
    const [name, organizer, price, capacity, sold, isPaused, remaining] = await Promise.all([
      ticket.name(),
      ticket.organizer(),
      ticket.ticketPrice(),
      ticket.maxTickets(),
      ticket.ticketsSold(),
      ticket.isPaused(),
      factory.checkAvailability(address)
    ]);
    await subscribeToTicket(address);
    return { address, name, organizer, price, capacity, sold, isPaused, remaining };
  }));

  eventsList.replaceChildren();
  for (const event of cards) {
    const card = document.createElement("article");
    card.className = "event-card";
    const top = document.createElement("div");
    top.className = "event-card-top";
    const tag = document.createElement("span");
    tag.className = `event-tag${event.isPaused ? " paused" : ""}`;
    tag.textContent = event.isPaused ? "VENDAS PAUSADAS" : "INGRESSOS DISPONÍVEIS";
    const remaining = document.createElement("span");
    remaining.className = "event-organizer";
    remaining.textContent = `${event.remaining.toString()} restantes`;
    top.append(tag, remaining);

    const title = document.createElement("h3");
    title.textContent = event.name;
    const meta = document.createElement("div");
    meta.className = "event-meta";
    const price = document.createElement("span");
    price.textContent = "PREÇO";
    const priceValue = document.createElement("strong");
    priceValue.textContent = `${ethers.formatEther(event.price)} ETH`;
    price.append(priceValue);
    const capacity = document.createElement("span");
    capacity.textContent = "LOTES VENDIDOS";
    const capacityValue = document.createElement("strong");
    capacityValue.textContent = `${event.sold.toString()} / ${event.capacity.toString()}`;
    capacity.append(capacityValue);
    meta.append(price, capacity);

    const organizer = document.createElement("p");
    organizer.className = "event-organizer";
    organizer.textContent = `Organizador: ${shorten(event.organizer)}`;
    const contractAddress = document.createElement("div");
    contractAddress.className = "event-contract";
    const addressLabel = document.createElement("span");
    addressLabel.className = "event-contract-label";
    addressLabel.textContent = "CONTRATO DO EVENTO";
    const addressValue = document.createElement("code");
    addressValue.className = "event-contract-value";
    addressValue.textContent = event.address;
    const addressActions = document.createElement("div");
    addressActions.className = "event-contract-actions";
    const copyAddressButton = document.createElement("button");
    copyAddressButton.type = "button";
    copyAddressButton.textContent = "Copiar endereço";
    copyAddressButton.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(event.address);
        showToast("Endereço do contrato copiado.");
      } catch (error) {
        showToast("Não foi possível copiar o endereço. Selecione o texto e copie manualmente.", true);
      }
    });
    const useForAdminButton = document.createElement("button");
    useForAdminButton.type = "button";
    useForAdminButton.textContent = "Usar na portaria";
    useForAdminButton.addEventListener("click", () => {
      const adminAddressInput = document.getElementById("admin-event-address");
      adminAddressInput.value = event.address;
      document.getElementById("check-in").scrollIntoView({ behavior: "smooth" });
      adminAddressInput.focus({ preventScroll: true });
    });
    addressActions.append(copyAddressButton, useForAdminButton);
    contractAddress.append(addressLabel, addressValue, addressActions);

    const buyButton = document.createElement("button");
    buyButton.className = "button button-primary";
    buyButton.type = "button";
    buyButton.textContent = event.isPaused ? "Vendas pausadas" : "Comprar ingresso";
    buyButton.disabled = event.isPaused || event.remaining === 0n;
    buyButton.addEventListener("click", () => buyTicket(event.address, event.price, buyButton));

    card.append(top, title, meta, organizer, contractAddress, buyButton);
    eventsList.append(card);
  }
}

async function buyTicket(address, price, button) {
  try {
    requireFactory();
    await ensureSepolia();
    button.disabled = true;
    const ticket = new ethers.Contract(address, TICKET_ABI, signer);
    const transaction = await ticket.buyTicket({ value: price });
    showToast("Transação enviada. Aguardando confirmação...");
    await transaction.wait();
    showToast("Ingresso comprado com sucesso.");
    await loadEvents();
  } catch (error) {
    showToast(error.shortMessage || error.reason || error.message, true);
  } finally {
    button.disabled = false;
  }
}

document.getElementById("create-event-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    requireFactory();
    await ensureSepolia();
    const name = document.getElementById("event-name").value.trim();
    const price = ethers.parseEther(document.getElementById("ticket-price").value);
    const capacity = BigInt(document.getElementById("ticket-capacity").value);
    const limit = BigInt(document.getElementById("ticket-limit").value);
    if (!name || capacity < 1n || limit < 1n) throw new Error("Preencha os dados do evento corretamente.");

    const transaction = await factory.createEvent(name, price, capacity, limit);
    showToast("Evento enviado para a blockchain...");
    await transaction.wait();
    event.target.reset();
    await loadEvents();
  } catch (error) {
    showToast(error.shortMessage || error.reason || error.message, true);
  }
});

document.getElementById("admin-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    requireFactory();
    await ensureSepolia();
    const eventAddress = document.getElementById("admin-event-address").value.trim();
    const attendee = document.getElementById("attendee-address").value.trim();
    if (!ethers.isAddress(eventAddress) || !ethers.isAddress(attendee)) {
      throw new Error("Informe endereços válidos para o evento e o participante.");
    }
    const transaction = await factory.validateTicketViaFactory(eventAddress, attendee);
    showToast("Check-in enviado para validação...");
    await transaction.wait();
    showToast("Ingresso validado com sucesso.");
    await loadEvents();
  } catch (error) {
    showToast(error.shortMessage || error.reason || error.message, true);
  }
});

document.getElementById("toggle-pause").addEventListener("click", async () => {
  try {
    requireFactory();
    await ensureSepolia();
    const eventAddress = document.getElementById("admin-event-address").value.trim();
    if (!ethers.isAddress(eventAddress)) throw new Error("Informe um endereço válido para o evento.");
    const transaction = await factory.toggleEventPauseViaFactory(eventAddress);
    showToast("Atualizando o status das vendas...");
    await transaction.wait();
    showToast("Status das vendas atualizado.");
    await loadEvents();
  } catch (error) {
    showToast(error.shortMessage || error.reason || error.message, true);
  }
});

connectButton.addEventListener("click", async () => {
  try {
    await connectWallet();
  } catch (error) {
    showToast(error.shortMessage || error.reason || error.message, true);
  }
});

document.getElementById("refresh-events").addEventListener("click", async () => {
  try {
    requireFactory();
    await loadEvents();
  } catch (error) {
    showToast(error.shortMessage || error.reason || error.message, true);
  }
});

if (window.ethereum) {
  window.ethereum.on("accountsChanged", () => window.location.reload());
  window.ethereum.on("chainChanged", () => window.location.reload());
}

if (ethers.isAddress(FACTORY_ADDRESS)) {
  provider = window.ethereum
    ? new ethers.BrowserProvider(window.ethereum)
    : new ethers.JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com");
  factory = new ethers.Contract(FACTORY_ADDRESS, FACTORY_ABI, provider);
  loadEvents().then(subscribeToFactory).catch((error) => {
    console.error("Could not load EventFactory:", error);
    showToast("Não foi possível carregar a Factory. Verifique a rede e o endereço.", true);
  });
}
