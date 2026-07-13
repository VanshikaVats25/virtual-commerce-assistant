const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const storageKey = "assistmart-cart";

const elements = {
  productGrid: document.querySelector("#productGrid"),
  categoryTabs: document.querySelector("#categoryTabs"),
  searchInput: document.querySelector("#searchInput"),
  sortSelect: document.querySelector("#sortSelect"),
  productMetric: document.querySelector("#productMetric"),
  cartMetric: document.querySelector("#cartMetric"),
  cartCount: document.querySelector("#cartCount"),
  cartJump: document.querySelector("#cartJump"),
  cartPanel: document.querySelector("#cartPanel"),
  cartList: document.querySelector("#cartList"),
  cartTotal: document.querySelector("#cartTotal"),
  emptyCart: document.querySelector("#emptyCart"),
  checkoutForm: document.querySelector("#checkoutForm"),
  checkoutButton: document.querySelector("#checkoutButton"),
  orderResult: document.querySelector("#orderResult"),
  trackForm: document.querySelector("#trackForm"),
  trackInput: document.querySelector("#trackInput"),
  trackResult: document.querySelector("#trackResult"),
  assistantForm: document.querySelector("#assistantForm"),
  assistantInput: document.querySelector("#assistantInput"),
  assistantSend: document.querySelector("#assistantSend"),
  messages: document.querySelector("#messages"),
  suggestionChips: document.querySelector("#suggestionChips"),
  assistantProducts: document.querySelector("#assistantProducts"),
  voiceButton: document.querySelector("#voiceButton"),
  speakToggle: document.querySelector("#speakToggle"),
  serverDot: document.querySelector("#serverDot"),
  serverLabel: document.querySelector("#serverLabel"),
  liveMetric: document.querySelector("#liveMetric"),
  liveFeedList: document.querySelector("#liveFeedList"),
};

const state = {
  products: [],
  cart: loadCart(),
  category: "all",
  search: "",
  sort: "featured",
  highlightedIds: new Set(),
  recognition: null,
};

function loadCart() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {};
  } catch {
    return {};
  }
}

function saveCart() {
  localStorage.setItem(storageKey, JSON.stringify(state.cart));
}

function formatMoney(value) {
  return currency.format(value);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function productText(product) {
  return [product.name, product.category, product.description, ...(product.tags || [])].join(" ").toLowerCase();
}

function getCartItemsForApi() {
  return Object.entries(state.cart).map(([productId, quantity]) => ({ productId, quantity }));
}

function getCartDetails() {
  const byId = new Map(state.products.map((product) => [product.id, product]));
  return Object.entries(state.cart)
    .map(([productId, quantity]) => {
      const product = byId.get(productId);
      if (!product) {
        return null;
      }
      return { productId, quantity, product };
    })
    .filter(Boolean);
}

function cartTotal() {
  return getCartDetails().reduce((sum, item) => sum + item.product.price * item.quantity, 0);
}

function cartCount() {
  return Object.values(state.cart).reduce((sum, quantity) => sum + quantity, 0);
}

function addToCart(productId, amount = 1) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) {
    return;
  }
  const nextQuantity = Math.min(product.stock, (state.cart[productId] || 0) + amount);
  state.cart[productId] = Math.max(1, nextQuantity);
  saveCart();
  renderCart();
  addLiveLog(`${product.name} added to cart`);
}

function removeFromCart(productId) {
  delete state.cart[productId];
  saveCart();
  renderCart();
}

function updateCartQuantity(productId, quantity) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) {
    return;
  }
  if (quantity <= 0) {
    removeFromCart(productId);
    return;
  }
  state.cart[productId] = Math.min(product.stock, quantity);
  saveCart();
  renderCart();
}

function renderCategories() {
  const categories = ["all", ...new Set(state.products.map((product) => product.category))];
  elements.categoryTabs.innerHTML = categories
    .map((category) => {
      const active = category.toLowerCase() === state.category;
      return `<button class="${active ? "active" : ""}" type="button" data-category="${escapeHtml(category.toLowerCase())}">${escapeHtml(category === "all" ? "All" : category)}</button>`;
    })
    .join("");
}

function getVisibleProducts() {
  const search = state.search.trim().toLowerCase();
  let products = [...state.products];

  if (state.category !== "all") {
    products = products.filter((product) => product.category.toLowerCase() === state.category);
  }

  if (search) {
    products = products.filter((product) => productText(product).includes(search));
  }

  if (state.sort === "price-low") {
    products.sort((a, b) => a.price - b.price);
  } else if (state.sort === "price-high") {
    products.sort((a, b) => b.price - a.price);
  } else if (state.sort === "rating") {
    products.sort((a, b) => b.rating - a.rating);
  } else {
    products.sort((a, b) => Number(state.highlightedIds.has(b.id)) - Number(state.highlightedIds.has(a.id)) || b.rating - a.rating);
  }

  return products;
}

function renderProducts() {
  const products = getVisibleProducts();
  elements.productMetric.textContent = state.products.length;

  if (!products.length) {
    elements.productGrid.innerHTML = `<div class="empty-products">No products match this search.</div>`;
    return;
  }

  elements.productGrid.innerHTML = products
    .map((product) => {
      const highlighted = state.highlightedIds.has(product.id);
      return `
        <article class="product-card ${highlighted ? "is-highlighted" : ""}" id="product-${escapeHtml(product.id)}">
          <div class="product-media">
            <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}">
            <span class="badge">${escapeHtml(product.badge)}</span>
          </div>
          <div class="product-body">
            <div class="product-meta">
              <span>${escapeHtml(product.category)}</span>
              <span>${escapeHtml(product.rating)} rating</span>
            </div>
            <h3>${escapeHtml(product.name)}</h3>
            <p>${escapeHtml(product.description)}</p>
            <div class="price-row">
              <span class="price">${formatMoney(product.price)}</span>
              <span class="stock">${product.stock} left</span>
            </div>
            <div class="product-actions">
              <button class="primary-action" type="button" data-add="${escapeHtml(product.id)}">Add cart</button>
              <button class="secondary-action" type="button" data-ask="${escapeHtml(product.id)}">Ask</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderCart() {
  const details = getCartDetails();
  const count = cartCount();
  const total = cartTotal();

  elements.cartMetric.textContent = count;
  elements.cartCount.textContent = count;
  elements.cartTotal.textContent = formatMoney(total);
  elements.emptyCart.hidden = details.length > 0;
  elements.checkoutButton.disabled = details.length === 0;

  elements.cartList.innerHTML = details
    .map(({ product, quantity }) => `
      <li class="cart-item">
        <div class="cart-line-top">
          <div>
            <h3>${escapeHtml(product.name)}</h3>
            <small>${formatMoney(product.price)} each</small>
          </div>
          <strong>${formatMoney(product.price * quantity)}</strong>
        </div>
        <div class="cart-line-bottom">
          <div class="cart-quantity" aria-label="Quantity for ${escapeHtml(product.name)}">
            <button type="button" data-cart-action="decrease" data-product-id="${escapeHtml(product.id)}">-</button>
            <span>${quantity}</span>
            <button type="button" data-cart-action="increase" data-product-id="${escapeHtml(product.id)}">+</button>
          </div>
          <button class="remove-button" type="button" data-cart-action="remove" data-product-id="${escapeHtml(product.id)}">Remove</button>
        </div>
      </li>
    `)
    .join("");
}

function addMessage(role, text = "") {
  const row = document.createElement("div");
  row.className = `message ${role}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;
  row.append(bubble);
  elements.messages.append(row);
  elements.messages.scrollTop = elements.messages.scrollHeight;
  return bubble;
}

function renderSuggestions(suggestions = []) {
  elements.suggestionChips.innerHTML = suggestions
    .slice(0, 4)
    .map((suggestion) => `<button type="button" data-suggestion="${escapeHtml(suggestion)}">${escapeHtml(suggestion)}</button>`)
    .join("");
}

function renderAssistantProducts(products = []) {
  elements.assistantProducts.innerHTML = products
    .slice(0, 3)
    .map((product) => `
      <article>
        <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}">
        <div>
          <h3>${escapeHtml(product.name)}</h3>
          <p>${formatMoney(product.price)} | ${escapeHtml(product.category)}</p>
        </div>
        <button type="button" data-assistant-add="${escapeHtml(product.id)}">Add</button>
      </article>
    `)
    .join("");
}

function parseSseBlock(block) {
  const lines = block.split("\n");
  const eventLine = lines.find((line) => line.startsWith("event:"));
  const dataLines = lines.filter((line) => line.startsWith("data:"));
  const event = eventLine ? eventLine.slice(6).trim() : "message";
  const dataText = dataLines.map((line) => line.slice(5).trim()).join("\n");
  return { event, data: dataText ? JSON.parse(dataText) : {} };
}

async function askAssistant(message) {
  addMessage("user", message);
  const bubble = addMessage("assistant", "");
  elements.assistantSend.disabled = true;
  elements.assistantInput.disabled = true;
  let accumulated = "";

  try {
    const response = await fetch("/api/assistant/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, cart: getCartItemsForApi() }),
    });

    if (!response.ok || !response.body) {
      throw new Error("Assistant stream failed");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let streamDone = false;

    while (!streamDone) {
      const { value, done } = await reader.read();
      streamDone = done;
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");

        if (!block) {
          continue;
        }
        const { event, data } = parseSseBlock(block);
        if (event === "token") {
          accumulated += data.text;
          bubble.textContent = accumulated;
          elements.messages.scrollTop = elements.messages.scrollHeight;
        }
        if (event === "result") {
          applyAssistantResult(data);
        }
        if (event === "done" && elements.speakToggle.checked) {
          speak(accumulated);
        }
      }
    }
  } catch (error) {
    bubble.textContent = "The assistant server is not responding. Check that the local server is running.";
  } finally {
    elements.assistantSend.disabled = false;
    elements.assistantInput.disabled = false;
    elements.assistantInput.focus();
  }
}

function applyAssistantResult(result) {
  renderAssistantProducts(result.products || []);
  renderSuggestions(result.suggestions || []);

  for (const action of result.actions || []) {
    if (action.type === "add_to_cart") {
      addToCart(action.productId, action.quantity || 1);
    }
    if (action.type === "remove_from_cart") {
      removeFromCart(action.productId);
    }
    if (action.type === "highlight_products") {
      state.highlightedIds = new Set(action.productIds || []);
      renderProducts();
      scrollToFirstHighlighted();
    }
    if (action.type === "focus_checkout") {
      elements.cartPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

function scrollToFirstHighlighted() {
  const firstId = [...state.highlightedIds][0];
  if (!firstId) {
    return;
  }
  const card = document.querySelector(`#product-${CSS.escape(firstId)}`);
  card?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function speak(text) {
  if (!("speechSynthesis" in window) || !text.trim()) {
    return;
  }
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

async function loadProducts() {
  const response = await fetch("/api/products");
  const data = await response.json();
  state.products = data.products || [];
  renderCategories();
  renderProducts();
  renderCart();
}

function addLiveLog(message) {
  const item = document.createElement("li");
  item.textContent = `${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} - ${message}`;
  elements.liveFeedList.prepend(item);

  while (elements.liveFeedList.children.length > 8) {
    elements.liveFeedList.lastElementChild.remove();
  }
}

function connectLiveEvents() {
  const source = new EventSource("/api/events");

  source.addEventListener("connected", (event) => {
    const data = JSON.parse(event.data);
    elements.serverDot.className = "live-dot connected";
    elements.serverLabel.textContent = "Connected";
    elements.liveMetric.textContent = "Online";
    addLiveLog(data.message);
  });

  source.addEventListener("heartbeat", () => {
    elements.serverDot.className = "live-dot connected";
    elements.serverLabel.textContent = "Connected";
  });

  source.addEventListener("order-created", (event) => {
    const data = JSON.parse(event.data);
    addLiveLog(data.message);
  });

  source.onerror = () => {
    elements.serverDot.className = "live-dot offline";
    elements.serverLabel.textContent = "Reconnecting";
    elements.liveMetric.textContent = "Retrying";
  };
}

async function submitCheckout(event) {
  event.preventDefault();
  const items = getCartItemsForApi();
  if (!items.length) {
    return;
  }

  const customer = Object.fromEntries(new FormData(elements.checkoutForm).entries());
  elements.checkoutButton.disabled = true;

  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer, items }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Checkout failed");
    }

    state.cart = {};
    saveCart();
    renderCart();
    elements.orderResult.hidden = false;
    elements.orderResult.innerHTML = `
      <strong>Order placed: ${escapeHtml(data.order.id)}</strong>
      <span>Total ${formatMoney(data.order.total)} | ETA ${escapeHtml(data.order.eta)}</span>
    `;
    elements.trackInput.value = data.order.id;
    renderTrackedOrder(data.order);
    addMessage("assistant", `Order ${data.order.id} is placed. Ask me to track it anytime.`);
  } catch (error) {
    elements.orderResult.hidden = false;
    elements.orderResult.innerHTML = `<strong>Checkout failed</strong><span>${escapeHtml(error.message)}</span>`;
  } finally {
    elements.checkoutButton.disabled = false;
  }
}

function renderTrackedOrder(order) {
  elements.trackResult.hidden = false;
  elements.trackResult.innerHTML = `
    <strong>${escapeHtml(order.id)}</strong>
    <span>Status: ${escapeHtml(order.status)} | ETA: ${escapeHtml(order.eta)}</span>
    <span>Total: ${formatMoney(order.total)}</span>
  `;
}

async function submitTracker(event) {
  event.preventDefault();
  const orderId = elements.trackInput.value.trim();
  if (!orderId) {
    return;
  }

  elements.trackResult.hidden = false;
  elements.trackResult.innerHTML = "<span>Checking local order records...</span>";

  try {
    const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Order not found");
    }
    renderTrackedOrder(data.order);
  } catch (error) {
    elements.trackResult.innerHTML = `<strong>Order not found</strong><span>${escapeHtml(error.message)}</span>`;
  }
}

function setupVoice() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    elements.voiceButton.disabled = true;
    elements.voiceButton.title = "Voice input is not supported in this browser";
    return;
  }

  state.recognition = new Recognition();
  state.recognition.lang = "en-IN";
  state.recognition.interimResults = false;

  state.recognition.addEventListener("start", () => {
    elements.voiceButton.textContent = "Stop";
  });

  state.recognition.addEventListener("end", () => {
    elements.voiceButton.textContent = "Mic";
  });

  state.recognition.addEventListener("result", (event) => {
    const transcript = event.results[0][0].transcript;
    elements.assistantInput.value = transcript;
    elements.assistantForm.requestSubmit();
  });

  elements.voiceButton.addEventListener("click", () => {
    state.recognition.start();
  });
}

function wireEvents() {
  elements.categoryTabs.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-category]");
    if (!button) {
      return;
    }
    state.category = button.dataset.category;
    state.highlightedIds = new Set();
    renderCategories();
    renderProducts();
  });

  elements.searchInput.addEventListener("input", (event) => {
    state.search = event.target.value;
    renderProducts();
  });

  elements.sortSelect.addEventListener("change", (event) => {
    state.sort = event.target.value;
    renderProducts();
  });

  elements.productGrid.addEventListener("click", (event) => {
    const addButton = event.target.closest("button[data-add]");
    const askButton = event.target.closest("button[data-ask]");
    if (addButton) {
      addToCart(addButton.dataset.add);
    }
    if (askButton) {
      const product = state.products.find((item) => item.id === askButton.dataset.ask);
      if (product) {
        elements.assistantInput.value = `show ${product.name}`;
        elements.assistantForm.requestSubmit();
      }
    }
  });

  elements.cartList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-cart-action]");
    if (!button) {
      return;
    }
    const productId = button.dataset.productId;
    const currentQuantity = state.cart[productId] || 0;
    if (button.dataset.cartAction === "increase") {
      updateCartQuantity(productId, currentQuantity + 1);
    }
    if (button.dataset.cartAction === "decrease") {
      updateCartQuantity(productId, currentQuantity - 1);
    }
    if (button.dataset.cartAction === "remove") {
      removeFromCart(productId);
    }
  });

  elements.assistantProducts.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-assistant-add]");
    if (button) {
      addToCart(button.dataset.assistantAdd);
    }
  });

  elements.suggestionChips.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-suggestion]");
    if (!button) {
      return;
    }
    elements.assistantInput.value = button.dataset.suggestion;
    elements.assistantForm.requestSubmit();
  });

  elements.assistantForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = elements.assistantInput.value.trim();
    if (!message) {
      return;
    }
    elements.assistantInput.value = "";
    askAssistant(message);
  });

  elements.checkoutForm.addEventListener("submit", submitCheckout);
  elements.trackForm.addEventListener("submit", submitTracker);

  elements.cartJump.addEventListener("click", () => {
    elements.cartPanel.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

async function init() {
  wireEvents();
  setupVoice();
  connectLiveEvents();
  addMessage("assistant", "Hi, I can search products, add items, calculate cart totals, place orders, and track local order IDs.");
  renderSuggestions(["Show best sellers", "Show deals under 1500", "Find study desk items"]);
  await loadProducts();
}

init();
