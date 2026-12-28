"use strict";

const disableBrowserAutocomplete = () => {
  document.documentElement.setAttribute("autocomplete", "off");
  document.querySelectorAll("form, input, textarea, select").forEach((element) => {
    element.setAttribute("autocomplete", "off");
  });
};

disableBrowserAutocomplete();
new MutationObserver(disableBrowserAutocomplete).observe(document.documentElement, {
  childList: true,
  subtree: true
});

const DATABASE_ROW_ID = "main-store";
const PAYMENT_METHODS = ["Pix", "Cartão de crédito", "Cartão de débito", "Dinheiro", "Boleto", "A combinar"];
const COLORS = ["#087eff", "#18b8ff", "#67d8ff", "#13d444", "#0758d1", "#b08cff"];
const PRODUCT_EMOJIS = ["📱", "🔋", "🔌", "🛠️", "🛡️", "📦", "⚡", "🔧"];
const SERVICE_ORDER_STATUSES = ["Recebida", "Em análise", "Em diagnóstico", "Aguardando aprovação", "Aprovada", "Aguardando peça", "Em reparo", "Pronta", "Concluída", "Entregue", "Cancelada"];
const DEFAULT_PRICING_SETTINGS = { targetMargin: 50, defaultServiceLaborCost: null };
const QUEVIDRIO_API_URL = "https://www.quevidrio.com/api";
const FILM_RECENT_SEARCHES_KEY = "zoomtech-film-compatibility-recent-searches";
let filmCompatibilityController = null;
let filmCompatibilityTimer = null;
let filmCompatibilityPhones = [];
let filmRecentSearches = [];
let filmRecentSearchesLoaded = false;
let filmRecentSearchesExpanded = false;
const today = new Date();
const dateKey = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const dateTimeLocalValue = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const parseMoney = (value) => {
  let normalized = String(value ?? "").replace(/[^\d.,]/g, "");
  if (!normalized) return NaN;
  const comma = normalized.lastIndexOf(",");
  const dot = normalized.lastIndexOf(".");
  if (comma > dot) normalized = normalized.replace(/\./g, "").replace(",", ".");
  else if (dot > comma && comma !== -1) normalized = normalized.replace(/,/g, "");
  else if (comma !== -1) normalized = normalized.replace(",", ".");
  return Number(normalized);
};
const readMoneyInput = (id) => {
  const raw = document.getElementById(id).value.trim();
  return raw ? parseMoney(raw) : 0;
};
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const isValidCpf = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const calculateDigit = (length) => {
    const sum = Array.from(digits.slice(0, length), (digit, index) => Number(digit) * (length + 1 - index)).reduce((total, value) => total + value, 0);
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  return calculateDigit(9) === Number(digits[9]) && calculateDigit(10) === Number(digits[10]);
};
const normalizeSearchText = (value) => String(value ?? "").trim().toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const formatCpf = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "").slice(0, 11);
  return digits
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d{1,2})$/, "$1.$2.$3-$4");
};
const formatPhone = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "").slice(0, 11);
  if (!digits) return "";
  const areaCode = digits.slice(0, 2);
  if (digits.length <= 2) return `(${areaCode}${digits.length === 2 ? ")" : ""}`;
  const number = digits.slice(2);
  return `(${areaCode}) ${number.length <= 5 ? number : `${number.slice(0, 5)}-${number.slice(5)}`}`;
};
function formatPhoneInput(event) {
  const input = event.currentTarget;
  const digitsBeforeCursor = input.value.slice(0, input.selectionStart).replace(/\D/g, "").length;
  input.value = formatPhone(input.value);
  let cursor = 0;
  let digitsPassed = 0;
  while (cursor < input.value.length && digitsPassed < digitsBeforeCursor) {
    if (/\d/.test(input.value[cursor])) digitsPassed += 1;
    cursor += 1;
  }
  input.setSelectionRange(cursor, cursor);
}
const capitalizeWords = (value) => String(value ?? "").replace(/(^|[\s'-])([a-záàâãéèêíïóôõöúçñ])/giu, (_, separator, letter) => separator + letter.toLocaleUpperCase("pt-BR"));
const productSearchTextCache = new WeakMap();
const getProductSearchText = (product) => {
  const name = String(product.name || "");
  const sku = String(product.sku || "");
  const category = String(product.category || "");
  const cached = productSearchTextCache.get(product);
  if (cached?.name === name && cached.sku === sku && cached.category === category) return cached.text;
  const text = normalizeSearchText(`${name} ${sku} ${category}`);
  productSearchTextCache.set(product, { name, sku, category, text });
  return text;
};
const findProductMatches = (value) => {
  const query = normalizeSearchText(value);
  return query ? state.products.filter((product) => getProductSearchText(product).includes(query)) : state.products;
};
function applyTitleCaseInput(input) {
  const start = input.selectionStart;
  const end = input.selectionEnd;
  const formatted = capitalizeWords(input.value);
  if (formatted === input.value) return;
  input.value = formatted;
  if (start !== null && end !== null) input.setSelectionRange(start, end);
}
function addTitleCaseBehavior(input) {
  input.addEventListener("input", (event) => {
    if (!event.isComposing) applyTitleCaseInput(input);
  });
  input.addEventListener("compositionend", () => applyTitleCaseInput(input));
}
let qrCodeLibraryPromise = null;
function loadQRCodeLibrary() {
  if (typeof globalThis.QRCode === "function") return Promise.resolve(globalThis.QRCode);
  if (!qrCodeLibraryPromise) {
    qrCodeLibraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
      script.async = true;
      script.onload = () => {
        if (typeof globalThis.QRCode !== "function") {
          reject(new Error("Gerador de QR Code indisponível."));
          return;
        }
        resolve(globalThis.QRCode);
      };
      script.onerror = () => reject(new Error("Não foi possível carregar o gerador de QR Code."));
      document.head.appendChild(script);
    }).catch((error) => {
      qrCodeLibraryPromise = null;
      throw error;
    });
  }
  return qrCodeLibraryPromise;
}
const formatPercent = (value) => {
  const digits = String(value ?? "").replace(/[^0-9]/g, "").slice(0, 3);
  if (!digits) return "";
  return `${Math.min(100, Number(digits))}%`;
};
const formatRealInput = (value) => {
  const digits = String(value ?? "").replace(/\D/g, "").slice(0, 12);
  if (!digits) return "";
  return money(Number(digits) / 100);
};
const customerFullAddress = (customer) => customer ? (customer.address || [
  [customer.street, customer.addressNumber].filter(Boolean).join(", "), customer.complement,
  customer.neighborhood, [customer.city, customer.state].filter(Boolean).join(" - "),
  customer.zipCode ? `CEP ${customer.zipCode}` : ""
].filter(Boolean).join(", ")) : "";
const initials = (name) => String(name || "CF").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
const formatDate = (date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00`)).replace(".", "");
const seedData = () => {
  return { products: [], customers: [], sales: [], serviceOrders: [], phoneDeals: [], pricingSettings: { ...DEFAULT_PRICING_SETTINGS }, nextSaleNumber: 1, nextServiceOrderNumber: 1 };
};
let state = seedData();
let supabaseClient = null;
let currentUserFirstName = "";
let saveTimer = null;
let saveQueue = Promise.resolve();
let databaseVersion = null;
let databaseWriteBlocked = false;
let cart = [];
let currentPage = "dashboard";
let selectedProductId = null;
let selectedQuantity = 1;
let selectedSalesCategory = "";
let salesCustomerOptionsSource = null;
let receivedAmount = null;
let saleWarrantyDays = 90;
let toastTimer;
let productImagePromise = Promise.resolve();
let serviceOrderPattern = [];
let customerCepRequestId = 0;
let mfaChallenge = null;
let pixPayment = null;
let pixPollTimer = null;
let pixCreateWarmupPromise = null;
let pixPollInProgress = false;

function applyTheme(theme) {
  const normalizedTheme = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = normalizedTheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", normalizedTheme === "light" ? "#f6f7fb" : "#020815");
  document.querySelectorAll(".theme-toggle").forEach((toggle) => {
    const lightMode = normalizedTheme === "light";
    toggle.setAttribute("aria-label", lightMode ? "Ativar modo escuro" : "Ativar modo claro");
    toggle.setAttribute("title", lightMode ? "Ativar modo escuro" : "Ativar modo claro");
    toggle.querySelector(".theme-toggle-icon").textContent = lightMode ? "☾" : "☀";
  });
  try { localStorage.setItem("zoomtech-theme", normalizedTheme); } catch (_) {}
}

const savedTheme = (() => {
  try { return localStorage.getItem("zoomtech-theme"); } catch (_) { return null; }
})();
applyTheme(savedTheme || document.documentElement.dataset.theme || "dark");
document.querySelectorAll(".theme-toggle").forEach((toggle) => toggle.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
  toast(document.documentElement.dataset.theme === "light" ? "Modo claro ativado." : "Modo escuro ativado.");
}));

function queueStateSave(snapshot) {
  if (databaseWriteBlocked) return;
  saveQueue = saveQueue
    .then(async () => {
      if (databaseWriteBlocked) return;
      const { data, error } = await supabaseClient
        .from("pdv_data")
        .update({ data: snapshot, version: databaseVersion + 1 })
        .eq("id", DATABASE_ROW_ID)
        .eq("version", databaseVersion)
        .select("version")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        databaseWriteBlocked = true;
        toast("Os dados mudaram em outra sessão. Recarregue a página antes de continuar.", "error");
        return;
      }
      databaseVersion = data.version;
    })
    .catch((error) => {
      console.error("Não foi possível salvar os dados no banco:", error);
      databaseWriteBlocked = true;
      toast("Não foi possível sincronizar. Recarregue a página para evitar sobrescrever dados.", "error");
    });
}
function saveState() {
  if (!supabaseClient || !document.body.classList.contains("is-authenticated")) return;
  const snapshot = JSON.parse(JSON.stringify(state));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => queueStateSave(snapshot), 400);
}
function flushStateSave() {
  clearTimeout(saveTimer);
  if (supabaseClient && document.body.classList.contains("is-authenticated")) {
    queueStateSave(JSON.parse(JSON.stringify(state)));
  }
  return saveQueue;
}
function toast(message, type = "success") {
  const region = document.getElementById("toast-region");
  const item = document.createElement("div");
  item.className = `toast${type === "error" ? " error" : ""}`;
  item.textContent = message;
  region.append(item);
  setTimeout(() => item.remove(), 3400);
}
function setPage(name) {
  const page = document.getElementById(`page-${name}`);
  if (!page) return;
  currentPage = name;
  document.querySelector(".app-shell").classList.toggle("sales-mode", name === "sales");
  document.querySelectorAll(".page").forEach((item) => item.classList.toggle("active", item === page));
  document.querySelectorAll(".nav-link").forEach((item) => item.classList.toggle("active", item.dataset.page === name));
  document.getElementById("breadcrumb-current").textContent = { dashboard: "Visão geral", sales: "Vendas", "service-orders": "Ordens de serviço", "phone-deals": "Compra e Venda", products: "Estoque", pricing: "Precificação", "film-compatibility": "Compatibilidade de películas", customers: "Clientes", "hardware-test": "Teste de Hardware", reports: "Relatórios" }[name];
  document.getElementById("sidebar").classList.remove("open");
  if (name === "dashboard") renderDashboard();
  if (name === "sales") {
    renderSales();
    void loadQRCodeLibrary().catch((error) => console.warn("Não foi possível preparar o gerador de QR Code:", error));
    warmPixCreateFunction();
  }
  if (name === "service-orders") renderServiceOrders();
  if (name === "phone-deals") renderPhoneDeals();
  if (name === "products") renderProducts();
  if (name === "pricing") renderPricing(true);
  if (name === "film-compatibility") renderFilmCompatibility();
  if (name === "customers") renderCustomers();
  if (name === "reports") renderReports();
}
function warmPixCreateFunction() {
  if (!supabaseClient || pixCreateWarmupPromise) return;
  pixCreateWarmupPromise = supabaseClient.functions.invoke("pix-create", { method: "GET" })
    .then(({ error }) => {
      if (error) throw error;
    })
    .catch((error) => {
      pixCreateWarmupPromise = null;
      console.warn("Não foi possível preparar a função de cobrança PIX:", error);
    });
}
function renderSalesHeader() {
  const now = new Date();
  document.getElementById("sales-datetime").textContent = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(now);
  document.getElementById("sales-clock").textContent = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(now);
}
function saleDate(sale) {
  return new Date(sale.date);
}
function salesInRange(sales, days) {
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  return sales.filter((sale) => saleDate(sale) >= start && saleDate(sale) <= new Date(today.getTime() + 86400000));
}
function setTodayLabel() {
  document.getElementById("today-label").textContent = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(today).replace(".", "");
  const date = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(today);
  document.querySelector("#page-dashboard .eyebrow").textContent = date.toLocaleUpperCase("pt-BR");
}
function updateGreeting() {
  const hour = new Date().getHours();
  document.getElementById("greeting").textContent = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  document.getElementById("greeting-name").textContent = currentUserFirstName;
}
function renderDashboard() {
  const todaySales = state.sales.filter((sale) => dateKey(saleDate(sale)) === dateKey(today));
  const total = todaySales.reduce((sum, sale) => sum + sale.total, 0);
  const lowStock = state.products.filter((product) => product.kind !== "service" && product.stock <= 5);
  document.getElementById("today-sales").textContent = money(total);
  document.getElementById("today-orders").textContent = String(todaySales.length);
  document.getElementById("average-ticket").textContent = money(todaySales.length ? total / todaySales.length : 0);
  document.getElementById("stock-count").textContent = String(state.products.filter((product) => product.kind !== "service").reduce((sum, product) => sum + product.stock, 0));
  document.getElementById("low-stock-count").textContent = `${lowStock.length} ${lowStock.length === 1 ? "item" : "itens"}`;
  const previous = state.sales.filter((sale) => dateKey(saleDate(sale)) === dateKey(new Date(today.getTime() - 86400000))).reduce((sum, sale) => sum + sale.total, 0);
  const change = previous ? ((total - previous) / previous) * 100 : 0;
  document.getElementById("sales-change").textContent = `${change >= 0 ? "↑" : "↓"} ${Math.abs(change).toFixed(0)}%`;
  document.getElementById("sales-change").className = `trend ${change >= 0 ? "positive" : "warning"}`;
  document.getElementById("orders-foot").textContent = todaySales.length === 1 ? "Venda registrada hoje" : "Vendas registradas hoje";
  renderRecentSales();
  renderLowStock(lowStock);
  renderChart();
  renderPayments();
}
function customerCell(name, email = "") {
  return `<div class="customer-cell"><span class="customer-avatar">${escapeHTML(initials(name))}</span><span><strong class="customer-name">${escapeHTML(name)}</strong>${email ? `<small class="customer-email">${escapeHTML(email)}</small>` : ""}</span></div>`;
}
function renderRecentSales() {
  const recent = [...state.sales].sort((a, b) => saleDate(b) - saleDate(a)).slice(0, 5);
  document.getElementById("recent-sales-body").innerHTML = recent.length ? recent.map((sale) => `<tr data-view-sale="${escapeHTML(sale.id)}" tabindex="0" role="button" aria-label="Ver detalhes da venda ${escapeHTML(sale.number)}"><td>${customerCell(sale.customerName)}</td><td>${escapeHTML(formatDate(dateKey(saleDate(sale))))}</td><td>${escapeHTML(sale.payment)}</td><td><strong>${money(sale.total)}</strong></td><td><span class="status-pill status-success">Concluída</span></td></tr>`).join("") : `<tr><td colspan="5"><div class="empty-state">Nenhuma venda registrada.</div></td></tr>`;
}
function renderLowStock(products = state.products.filter((product) => product.kind !== "service" && product.stock <= 5)) {
  const list = [...products].sort((a, b) => a.stock - b.stock).slice(0, 4);
  document.getElementById("low-stock-list").innerHTML = list.length ? list.map((product) => `<div class="low-stock-item"><span class="product-thumb">${escapeHTML(product.emoji || "📦")}</span><span class="low-stock-info"><strong>${escapeHTML(product.name)}</strong><small>${escapeHTML(product.category)}</small></span><span class="stock-qty">${product.stock} un.</span></div>`).join("") : `<div class="empty-state"><strong>Estoque em dia!</strong>Nenhum produto com estoque baixo.</div>`;
}
function renderChart() {
  const days = Number(document.getElementById("chart-period").value) || 7;
  const grouped = new Map();
  for (const sale of state.sales) {
    const key = dateKey(saleDate(sale));
    grouped.set(key, (grouped.get(key) || 0) + sale.total);
  }
  const values = Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - (days - index - 1));
    return { date, amount: grouped.get(dateKey(date)) || 0 };
  });
  const max = Math.max(...values.map((entry) => entry.amount), 1) * 1.12;
  const points = values.map((entry, index) => `${days === 1 ? 350 : index * 700 / (days - 1)},${176 - (entry.amount / max) * 160}`);
  const path = points.map((point, index) => `${index ? "L" : "M"}${point}`).join(" ");
  document.getElementById("chart-line").setAttribute("d", path);
  document.getElementById("chart-area").setAttribute("d", `${path} L700,190 L0,190 Z`);
  document.getElementById("chart-total").textContent = money(values.reduce((sum, entry) => sum + entry.amount, 0));
  const labels = days === 7 ? values : values.filter((_, index) => index % Math.ceil(days / 7) === 0 || index === days - 1);
  document.getElementById("chart-labels").innerHTML = labels.map(({ date }) => `<span>${new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(date).replace(".", "")}</span>`).join("");
}
function renderPayments() {
  const sales = salesInRange(state.sales, 30);
  const totals = PAYMENT_METHODS.map((method) => sales.filter((sale) => sale.payment === method).reduce((sum, sale) => sum + sale.total, 0));
  const grand = totals.reduce((sum, amount) => sum + amount, 0);
  let start = 0;
  const segments = totals.map((amount, index) => {
    const begin = start;
    start += grand ? amount / grand * 100 : 0;
    return `${COLORS[index]} ${begin}% ${start}%`;
  });
  document.getElementById("payment-donut").style.background = grand ? `conic-gradient(${segments.join(",")})` : "#12375e";
  document.getElementById("payment-total").textContent = String(sales.length);
  document.getElementById("payment-legend").innerHTML = PAYMENT_METHODS.filter((_, index) => totals[index] > 0).map((method) => {
    const index = PAYMENT_METHODS.indexOf(method);
    return `<div><i style="background:${COLORS[index]}"></i>${escapeHTML(method)}<strong>${grand ? Math.round(totals[index] / grand * 100) : 0}%</strong></div>`;
  }).join("") || `<div style="grid-column:1/-1;color:#a7bfdd;text-align:center">Sem vendas no período</div>`;
}
function renderSales(searchMatches = null, renderCartContent = true) {
  const search = normalizeSearchText(document.getElementById("product-search").value);
  const filtered = Array.isArray(searchMatches) ? searchMatches : findProductMatches(search);
  const categories = [...new Set(state.products.map((product) => String(product.category || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (selectedSalesCategory && !categories.includes(selectedSalesCategory)) selectedSalesCategory = "";
  document.getElementById("sales-category-tabs").innerHTML = [
    `<button type="button" class="sales-category-tab${selectedSalesCategory ? "" : " active"}" data-sales-category=""><span aria-hidden="true">▦</span>Todos</button>`,
    ...categories.map((category) => `<button type="button" class="sales-category-tab${selectedSalesCategory === category ? " active" : ""}" data-sales-category="${escapeHTML(category)}"><span aria-hidden="true">${/servi|repar|consert/i.test(category) ? "🔧" : /acess|cabo|fone|carreg/i.test(category) ? "♧" : "▣"}</span>${escapeHTML(category)}</button>`),
  ].join("");
  const catalogProducts = filtered.filter((product) => !selectedSalesCategory || String(product.category || "").trim() === selectedSalesCategory);
  document.getElementById("sales-product-grid").innerHTML = catalogProducts.length
    ? catalogProducts.map((product) => {
      const isService = product.kind === "service";
      const unavailable = !isService && product.stock <= 0;
      const image = product.image
        ? `<img src="${escapeHTML(product.image)}" alt="">`
        : `<span aria-hidden="true">${escapeHTML(product.emoji || "📦")}</span>`;
      return `<button type="button" class="sales-product-card${unavailable ? " is-unavailable" : ""}" data-add-product="${escapeHTML(product.id)}" ${unavailable ? "disabled" : ""} aria-label="Adicionar ${escapeHTML(product.name)} ao carrinho">
        <span class="sales-product-image">${image}</span>
        <span class="sales-product-name">${escapeHTML(product.name)}</span>
        <span class="sales-product-detail">${escapeHTML(product.category || (isService ? "Serviço" : product.sku || ""))}</span>
        <span class="sales-product-card-bottom"><strong>${money(product.price)}</strong><span class="sales-product-add" aria-hidden="true">🛒</span></span>
        ${!isService ? `<span class="sales-product-stock">${unavailable ? "Sem estoque" : `${product.stock} un.`}</span>` : ""}
      </button>`;
    }).join("")
    : `<p class="sales-catalog-empty">${search ? "Nenhum produto encontrado nesta categoria." : "Cadastre produtos ou serviços no estoque para iniciar uma venda."}</p>`;
  const selectedProduct = search
    ? filtered.find((product) => product.id === selectedProductId) || null
    : state.products.find((product) => product.id === selectedProductId) || null;
  if (!selectedProduct) selectedProductId = null;
  const suggestions = document.getElementById("product-suggestions");
  if (search && document.activeElement === document.getElementById("product-search")) {
    suggestions.innerHTML = filtered.length ? filtered.slice(0, 7).map((product) => `<button type="button" role="option" data-select-product="${escapeHTML(product.id)}"><span>${escapeHTML(product.emoji || "📦")}</span><span><strong>${escapeHTML(product.name)}</strong><small>${escapeHTML(product.sku || product.category)} · ${product.kind === "service" ? "Serviço técnico" : `${product.stock} un. em estoque`}</small></span><b>${money(product.price)}</b></button>`).join("") : `<div class="suggestion-empty">Nenhuma peça, acessório ou serviço encontrado.</div>`;
    suggestions.hidden = false;
  } else {
    suggestions.hidden = true;
  }
  renderSelectedProduct(selectedProduct);
  const customerSelect = document.getElementById("sale-customer");
  const selectedCustomer = customerSelect.value;
  if (salesCustomerOptionsSource !== state.customers) {
    customerSelect.innerHTML = `<option value="">Consumidor final</option>${state.customers.map((customer) => `<option value="${escapeHTML(customer.id)}">${escapeHTML(customer.name)}</option>`).join("")}`;
    salesCustomerOptionsSource = state.customers;
  }
  customerSelect.value = selectedCustomer;
  document.getElementById("selected-customer-name").textContent = customerSelect.value ? customerSelect.selectedOptions[0]?.textContent || "CONSUMIDOR FINAL" : "CONSUMIDOR FINAL";
  const todaysSales = state.sales.filter((sale) => dateKey(saleDate(sale)) === dateKey(today));
  document.getElementById("sales-day-total").textContent = money(todaysSales.reduce((sum, sale) => sum + sale.total, 0));
  document.getElementById("sales-total").textContent = money(state.sales.reduce((sum, sale) => sum + sale.total, 0));
  if (renderCartContent) renderCart();
}
function renderSelectedProduct(product = state.products.find((item) => item.id === selectedProductId)) {
  const container = document.getElementById("selected-product");
  container.closest(".sales-left-column").classList.toggle("has-selection", Boolean(product));
  container.closest(".selected-product-card").hidden = !product;
  if (!product) {
    container.innerHTML = "";
    return;
  }
  const isService = product.kind === "service";
  selectedQuantity = isService ? Math.max(1, selectedQuantity) : Math.min(Math.max(1, selectedQuantity), Math.max(product.stock, 1));
  const availability = isService ? "Serviço técnico" : product.stock ? `Estoque: ${product.stock} un.` : "Sem estoque";
  const image = product.image
    ? `<img src="${escapeHTML(product.image)}" alt="Foto de ${escapeHTML(product.name)}">`
    : escapeHTML(product.emoji || "📦");
  container.innerHTML = `<div class="selected-product-details"><div class="selected-product-image"${product.image ? "" : ' aria-hidden="true"'}>${image}</div><div class="selected-product-copy"><strong>${escapeHTML(product.name.toLocaleUpperCase("pt-BR"))}</strong><span>${escapeHTML(product.category)}</span><small>Código: ${escapeHTML(product.sku || "—")}</small><small>${availability}</small><span class="product-stock-pill ${!isService && !product.stock ? "out-of-stock" : ""}">${isService ? "Serviço disponível" : product.stock ? "Peça em estoque" : "Sem estoque"}</span></div><div class="selected-price"><small>${isService ? "Valor do serviço" : "Valor unitário"}</small><strong>${money(product.price)}</strong></div></div><div class="selected-product-controls"><span>Qtd.</span><div class="selected-quantity"><button type="button" data-selected-qty="-1" aria-label="Diminuir quantidade">−</button><strong>${selectedQuantity}</strong><button type="button" data-selected-qty="1" aria-label="Aumentar quantidade">＋</button></div><button type="button" class="add-selected-product" data-add-product="${escapeHTML(product.id)}" ${!isService && product.stock <= 0 ? "disabled" : ""}>🛒 <span>Adicionar</span></button></div>`;
}
function addToCart(id) {
  const product = state.products.find((item) => item.id === id);
  if (!product || (product.kind !== "service" && product.stock <= 0)) return toast("Esta peça está sem estoque.", "error");
  const existing = cart.find((item) => item.productId === id);
  const quantity = id === selectedProductId ? selectedQuantity : 1;
  if (product.kind !== "service" && (existing?.quantity || 0) + quantity > product.stock) return toast(`Estoque disponível: ${product.stock} unidade(s).`, "error");
  if (existing) existing.quantity += quantity;
  else cart.push({ productId: product.id, quantity });
  selectedQuantity = 1;
  renderSelectedProduct();
  renderCart();
}
function renderCart() {
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  document.getElementById("cart-count").textContent = String(count);
  const items = cart.map((item) => ({ ...item, product: item.isCustom ? item : state.products.find((product) => product.id === item.productId) })).filter((item) => item.product);
  const saleInProgress = items.length > 0;
  document.getElementById("sale-register-status").textContent = saleInProgress ? "Caixa Ocupado" : "Caixa livre";
  document.getElementById("sale-register-state").classList.toggle("is-busy", saleInProgress);
  document.querySelector(".sale-items-table-wrap").classList.toggle("is-busy", saleInProgress);
  document.getElementById("sale-register-indicator").classList.toggle("is-busy", saleInProgress);
  document.getElementById("cart-item-label").textContent = `${count} ${count === 1 ? "item" : "itens"}`;
  document.getElementById("cart-items").innerHTML = items.map(({ product, quantity }, index) => {
    const image = product.image
      ? `<img src="${escapeHTML(product.image)}" alt="">`
      : `<span aria-hidden="true">${escapeHTML(product.emoji || "📦")}</span>`;
    return `<tr><td>${index + 1}</td><td class="cart-product-cell"><span class="cart-product-image">${image}</span><span class="cart-product-copy"><strong>${escapeHTML(product.name)}</strong><small>${escapeHTML(product.sku || product.category)}</small></span></td><td><span class="table-quantity"><button type="button" data-quantity="-1" data-id="${escapeHTML(product.id)}" aria-label="Diminuir quantidade">−</button>${quantity}<button type="button" data-quantity="1" data-id="${escapeHTML(product.id)}" aria-label="Aumentar quantidade">＋</button></span></td><td>${money(product.price)}</td><td>${money(product.price * quantity)}</td><td><button type="button" class="remove-sale-item" data-remove-item="${escapeHTML(product.id)}" aria-label="Remover ${escapeHTML(product.name)}">×</button></td></tr>`;
  }).join("");
  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const discountRate = Number(document.getElementById("discount-input").value);
  const discount = Math.min(Math.round(Math.round(subtotal * 100) * discountRate / 100) / 100, subtotal);
  const total = Math.max(0, subtotal - discount);
  const paymentMethod = document.getElementById("payment-method").value;
  const paid = receivedAmount ?? total;
  document.getElementById("cart-subtotal").textContent = money(subtotal);
  document.getElementById("cart-discount").textContent = `− ${money(discount)}`;
  document.getElementById("cart-total").textContent = money(total);
  document.getElementById("payment-change").textContent = money(Math.max(0, paid - total));
  const paidInput = document.getElementById("payment-received");
  if (document.activeElement !== paidInput) paidInput.value = money(paid);
  paidInput.disabled = paymentMethod !== "Dinheiro";
  document.getElementById("checkout-button").disabled = items.length === 0 || (paymentMethod === "Dinheiro" && paid < total);
  document.getElementById("checkout-button").title = items.length && paymentMethod === "Dinheiro" && paid < total ? "O valor recebido precisa cobrir o total da venda." : "";
  document.getElementById("sales-register-label").textContent = saleInProgress ? "Ocupado" : "Aberto";
  document.getElementById("sales-register-dot").classList.toggle("is-busy", saleInProgress);
}
function updateQuantity(id, amount) {
  const item = cart.find((entry) => entry.productId === id);
  const product = item?.isCustom ? null : state.products.find((entry) => entry.id === id);
  if (!item || (!product && !item.isCustom)) return;
  const next = item.quantity + amount;
  if (product && product.kind !== "service" && next > product.stock) return toast(`Estoque disponível: ${product.stock} unidade(s).`, "error");
  if (next <= 0) cart = cart.filter((entry) => entry.productId !== id);
  else item.quantity = next;
  renderCart();
}
async function startPixPayment(saleId, customerId, discount, items) {
  if (!supabaseClient) return toast("Configure o Supabase antes de aceitar pagamentos.", "error");
  const button = document.getElementById("checkout-button");
  const modal = document.getElementById("pix-payment-modal");
  const qrImage = document.getElementById("pix-qr-code");
  const cancelButton = document.getElementById("pix-cancel-button");
  button.disabled = true;
  cancelButton.disabled = true;
  qrImage.hidden = true;
  qrImage.onerror = null;
  qrImage.removeAttribute("src");
  document.getElementById("pix-copy-code").value = "";
  document.getElementById("pix-sale-number").textContent = "#—";
  document.getElementById("pix-amount").textContent = "R$ 0,00";
  setPixStatus("GERANDO COBRANÇA PIX", "pending");
  if (!modal.open) modal.showModal();
  try {
    const { data, error } = await supabaseClient.functions.invoke("pix-create", {
      body: {
        saleId,
        customerId,
        discount,
        warrantyDays: saleWarrantyDays,
        items: items.map(({ product, quantity, isCustom }) => ({
          productId: product.id,
          quantity,
          isCustom: Boolean(isCustom),
          ...(isCustom ? { name: product.name, price: product.price } : {}),
        })),
      },
    });
    if (error) throw await pixInvokeError(error, data);
    if (!data?.success) throw new Error(data?.error || "Não foi possível gerar o PIX.");
    pixPayment = data;
    document.getElementById("pix-sale-number").textContent = `#${String(data.sale_number).padStart(4, "0")}`;
    document.getElementById("pix-amount").textContent = money(Number(data.amount));
    document.getElementById("pix-copy-code").value = data.qr_code || "";
    setPixStatus("AGUARDANDO PAGAMENTO", "pending");
    document.getElementById("pix-approved-message").hidden = true;
    document.getElementById("pix-cancel-button").disabled = false;
    void renderPixQr(data).catch((qrError) => {
      console.error("Não foi possível exibir o QR Code PIX:", qrError);
      setPixStatus("QR Code indisponível. Confira o código PIX copia e cola.", "error");
    });
    if (!modal.open) modal.showModal();
    clearInterval(pixPollTimer);
    pixPollTimer = setInterval(pollPixStatus, 3000);
  } catch (error) {
    console.error("Não foi possível criar o PIX:", error);
    setPixStatus(error?.message || "Não foi possível criar a cobrança PIX.", "error");
    toast(error?.message || "Não foi possível criar a cobrança PIX.", "error");
  } finally {
    renderCart();
  }
}
async function pixInvokeError(error, data, fallback = "A cobrança PIX foi recusada pelo servidor. Verifique os logs da Edge Function.") {
  if (data?.error) return new Error(String(data.error));
  const context = error?.context;
  if (context && typeof context.clone === "function") {
    try {
      const response = await context.clone().json();
      if (response?.error) return new Error(String(response.error));
    } catch (_) {}
  }
  const message = String(error?.message || "").trim();
  return new Error(message && !message.includes("non-2xx")
    ? message
    : fallback);
}
async function renderPixQr(data) {
  const qrImage = document.getElementById("pix-qr-code");
  const base64 = String(data?.qr_code_base64 || "").trim();
  if (base64) {
    qrImage.src = base64.startsWith("data:image/")
      ? base64
      : `data:image/png;base64,${base64}`;
    qrImage.hidden = false;
    return;
  }

  const code = String(data?.qr_code || "").trim();
  if (!code) {
    setPixStatus("QR Code indisponível. Confira o código PIX copia e cola.", "error");
    return;
  }

  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.style.position = "fixed";
  container.style.left = "-9999px";
  document.body.appendChild(container);
  try {
    const QrCode = await loadQRCodeLibrary();
    new QrCode(container, {
      text: code,
      width: 220,
      height: 220,
      correctLevel: QrCode.CorrectLevel?.M,
    });
    const canvas = container.querySelector("canvas");
    if (canvas) {
      qrImage.src = canvas.toDataURL("image/png");
      qrImage.hidden = false;
    } else {
      setPixStatus("QR Code indisponível. Confira o código PIX copia e cola.", "error");
    }
  } catch (error) {
    console.warn("Não foi possível gerar o QR Code PIX localmente:", error);
    setPixStatus("QR Code indisponível. Confira o código PIX copia e cola.", "error");
  } finally {
    container.remove();
  }
}
function setPixStatus(message, status) {
  const element = document.getElementById("pix-status");
  element.textContent = message;
  element.className = `pix-status pix-status-${status}`;
}
async function pollPixStatus() {
  if (!pixPayment?.payment_id || !supabaseClient || pixPollInProgress) return;
  pixPollInProgress = true;
  try {
    const { data, error } = await supabaseClient.functions.invoke("pix-status", {
      body: { paymentId: pixPayment.payment_id },
    });
    if (error) throw await pixInvokeError(error, data, "Não foi possível consultar o pagamento PIX.");
    if (data?.status === "approved") {
      if (data.finalized !== true) {
        setPixStatus("PAGAMENTO RECEBIDO · CONCLUINDO A VENDA", "pending");
        return;
      }
      clearInterval(pixPollTimer);
      setPixStatus("PAGAMENTO APROVADO", "approved");
      document.getElementById("pix-approved-message").hidden = false;
      document.getElementById("pix-cancel-button").disabled = true;
      const completedPayment = pixPayment;
      const saleNumber = data.sale_number || completedPayment.sale_number;
      const pixModal = document.getElementById("pix-payment-modal");
      if (pixModal.open) pixModal.close();
      clearCurrentSale(false);
      document.getElementById("sale-confirmation-text").textContent = `Pedido #${saleNumber} registrado em ${completedPayment.amount ? money(completedPayment.amount) : ""}.`;
      document.getElementById("sale-receipt").textContent = `PIX aprovado · Venda #${saleNumber}`;
      document.getElementById("sale-modal").showModal();
      try {
        await loadWorkspace();
        renderSales();
      } catch (refreshError) {
        console.error("O PIX foi aprovado, mas não foi possível atualizar a lista de vendas:", refreshError);
        toast("PIX aprovado e venda registrada. Recarregue a página para atualizar a lista de vendas.", "error");
      }
    } else if (data?.status === "cancelled") {
      clearInterval(pixPollTimer);
      setPixStatus("COBRANÇA CANCELADA", "error");
      document.getElementById("pix-cancel-button").disabled = true;
    } else if (data?.status === "pending") {
      setPixStatus("AGUARDANDO PAGAMENTO", "pending");
    } else if (data?.status === "rejected") {
      clearInterval(pixPollTimer);
      setPixStatus("PAGAMENTO RECUSADO", "error");
      document.getElementById("pix-cancel-button").disabled = true;
    } else if (data?.status === "expired") {
      clearInterval(pixPollTimer);
      setPixStatus("COBRANÇA EXPIRADA · VERIFICANDO PAGAMENTO", "pending");
      document.getElementById("pix-cancel-button").disabled = true;
      pixPollTimer = setInterval(pollPixStatus, 15000);
    }
  } catch (error) {
    console.warn("Não foi possível consultar o PIX:", error);
    setPixStatus(String(error?.message || "Não foi possível atualizar o PIX.").slice(0, 90), "error");
  } finally {
    pixPollInProgress = false;
  }
}
async function cancelPixPayment() {
  if (!pixPayment?.payment_id) return;
  try {
    const { error } = await supabaseClient.functions.invoke("pix-cancel", {
      body: { paymentId: pixPayment.payment_id },
    });
    if (error) throw error;
    clearInterval(pixPollTimer);
    setPixStatus("COBRANÇA CANCELADA", "error");
    document.getElementById("pix-cancel-button").disabled = true;
    setTimeout(() => document.getElementById("pix-payment-modal").close(), 500);
  } catch (error) {
    console.error("Não foi possível cancelar o PIX:", error);
    toast(error.message || "Não foi possível cancelar o pagamento.", "error");
  }
}
function finishSale() {
  const items = cart.map((item) => ({ ...item, product: item.isCustom ? item : state.products.find((product) => product.id === item.productId) }));
  if (!items.length || items.some((item) => !item.product || (!item.isCustom && item.product.kind !== "service" && item.quantity > item.product.stock))) return toast("Confira os itens e o estoque antes de finalizar.", "error");
  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const discountRate = Number(document.getElementById("discount-input").value);
  if (![0, 3, 4, 5].includes(discountRate)) return toast("Selecione um desconto válido.", "error");
  const discount = Math.min(Math.round(Math.round(subtotal * 100) * discountRate / 100) / 100, subtotal);
  const total = subtotal - discount;
  if (document.getElementById("payment-method").value === "Dinheiro" && (receivedAmount ?? total) < total) return toast("O valor recebido é menor que o total da venda.", "error");
  if (document.getElementById("payment-method").value === "Pix") {
    const customer = state.customers.find((item) => item.id === document.getElementById("sale-customer").value);
    startPixPayment(makeId(), customer?.id || null, discount, items);
    return;
  }
  const customer = state.customers.find((item) => item.id === document.getElementById("sale-customer").value);
  const sale = {
    id: makeId(),
    number: state.nextSaleNumber++,
    customerId: customer?.id || null,
    customerName: customer?.name || "Consumidor final",
    date: new Date().toISOString(),
    payment: document.getElementById("payment-method").value,
    subtotal,
    discount,
    total,
    receivedAmount: receivedAmount ?? total,
    sellerName: currentUserFirstName || "Usuário",
    warrantyDays: saleWarrantyDays,
    items: items.map(({ product, quantity }) => ({ productId: product.id, name: product.name, quantity, price: product.price })),
  };
  for (const item of items) if (!item.isCustom && item.product.kind !== "service") item.product.stock -= item.quantity;
  state.sales.unshift(sale);
  saveState();
  cart = [];
  receivedAmount = null;
  document.getElementById("discount-input").value = "0";
  document.getElementById("sale-customer").value = "";
  saleWarrantyDays = 90;
  document.querySelectorAll("[data-sale-warranty]").forEach((button) => {
    const active = button.dataset.saleWarranty === "90";
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  document.getElementById("sale-confirmation-text").textContent = `Pedido #${sale.number} registrado em ${money(sale.total)}.`;
  document.getElementById("sale-receipt").textContent = `${sale.items.reduce((sum, item) => sum + item.quantity, 0)} itens · ${sale.payment} · ${sale.customerName} · ${sale.warrantyDays ? "Garantia: 3 meses (90 dias)" : "Sem garantia"}`;
  renderSales();
  document.getElementById("sale-modal").showModal();
}

function phoneDealMoney(value) {
  return money(Number(value) || 0);
}
function renderPhoneDeals() {
  const deals = Array.isArray(state.phoneDeals) ? state.phoneDeals : [];
  const buys = deals.filter((item) => item.direction === "Compra");
  const sells = deals.filter((item) => item.direction === "Venda");
  document.getElementById("phone-deal-buy-total").textContent = phoneDealMoney(buys.reduce((sum, item) => sum + Number(item.purchasePrice || 0), 0));
  document.getElementById("phone-deal-sell-total").textContent = phoneDealMoney(sells.reduce((sum, item) => sum + Number(item.salePrice || 0), 0));
  document.getElementById("phone-deal-buy-count").textContent = `${buys.length} aparelho(s)`;
  document.getElementById("phone-deal-sell-count").textContent = `${sells.length} aparelho(s)`;
  document.getElementById("phone-deal-count").textContent = String(deals.length);
  const query = document.getElementById("phone-deal-search").value.trim().toLocaleLowerCase("pt-BR");
  const filter = document.getElementById("phone-deal-filter").value;
  const filtered = deals.filter((item) => (filter === "all" || item.direction === filter) &&
    `${item.brand} ${item.model} ${item.imei1} ${item.imei2} ${item.contactName} ${item.serialNumber}`.toLocaleLowerCase("pt-BR").includes(query))
    .sort((a,b) => String(b.createdAt || b.dealDate).localeCompare(String(a.createdAt || a.dealDate)));
  document.getElementById("phone-deal-empty").hidden = filtered.length > 0;
  document.getElementById("phone-deals-body").innerHTML = filtered.map((item) => {
    const price = item.direction === "Compra" ? item.purchasePrice : item.salePrice;
    const typeClass = item.direction === "Compra" ? "status-warning" : "status-success";
    return `<tr><td data-label="Tipo"><span class="status-pill ${typeClass}">${escapeHTML(item.direction)}</span></td>
      <td data-label="Aparelho / IMEI"><strong>${escapeHTML(item.brand)} ${escapeHTML(item.model)}</strong><br><small>IMEI: ${escapeHTML(item.imei1 || "Não informado")}</small></td>
      <td data-label="Cliente / vendedor">${escapeHTML(item.contactName)}<br><small>${escapeHTML(item.contactPhone || "Sem telefone")}</small></td>
      <td data-label="Data">${escapeHTML(formatDate(item.dealDate || new Date().toISOString().slice(0,10)))}</td>
      <td data-label="Valor"><strong>${phoneDealMoney(price)}</strong></td>
      <td data-label="Fotos">${(item.photos || []).length} foto(s)</td>
      <td data-label="Ações"><div class="phone-deal-row-actions"><button class="button button-secondary phone-deal-document-open" type="button" data-view-phone-deal="${escapeHTML(item.id)}">Documento</button><button class="button button-secondary phone-deal-share" type="button" data-share-phone-deal="${escapeHTML(item.id)}">WhatsApp ↗</button><button class="button phone-deal-delete" type="button" data-delete-phone-deal="${escapeHTML(item.id)}" aria-label="Excluir documento de ${escapeHTML(item.direction.toLocaleLowerCase("pt-BR"))}">Excluir</button></div></td></tr>`;
  }).join("");
}
function deletePhoneDeal(id) {
  const item = (state.phoneDeals || []).find((deal) => deal.id === id);
  if (!item) return toast("Não foi possível localizar esta negociação.", "error");
  if (!confirm(`Excluir o documento de ${item.direction.toLocaleLowerCase("pt-BR")} do ${item.brand} ${item.model}? Esta ação não poderá ser desfeita.`)) return;
  state.phoneDeals = state.phoneDeals.filter((deal) => deal.id !== id);
  saveState();
  renderPhoneDeals();
  const documentModal = document.getElementById("phone-deal-document-modal");
  if (documentModal.open) documentModal.close();
  toast("Documento excluído do histórico.");
}
function updatePhoneDealCustomerRole() {
  const direction = document.querySelector('#phone-deal-form input[name="dealDirection"]:checked')?.value || "Compra";
  const role = direction === "Compra" ? "Vendedor" : "Comprador";
  document.getElementById("phone-deal-customer-role-label").firstChild.textContent = `Selecionar ${role.toLocaleLowerCase("pt-BR")} cadastrado`;
}
function fillPhoneDealCustomer(customer) {
  const form = document.getElementById("phone-deal-form");
  if (!customer) {
    form.elements.contactName.value = "";
    form.elements.contactCpf.value = "";
    form.elements.contactPhone.value = "";
    form.elements.contactAddress.value = "";
    return;
  }
  form.elements.contactName.value = capitalizeWords(customer.name || "");
  form.elements.contactCpf.value = formatCpf(customer.document || "");
  form.elements.contactPhone.value = formatPhone(customer.phone || "");
  form.elements.contactAddress.value = customerFullAddress(customer);
}
function populatePhoneDealCustomers() {
  const select = document.getElementById("phone-deal-customer");
  const previous = select.value;
  select.innerHTML = '<option value="">Selecionar cliente (opcional)</option>' + (state.customers || []).slice().sort((a,b) => String(a.name).localeCompare(String(b.name), "pt-BR")).map((customer) => `<option value="${escapeHTML(customer.id)}">${escapeHTML(customer.name)}${customer.document ? ` — ${escapeHTML(formatCpf(customer.document))}` : ""}</option>`).join("");
  if ((state.customers || []).some((customer) => customer.id === previous)) select.value = previous;
}
function openPhoneDealForm() {
  const panel = document.getElementById("phone-deal-form-panel");
  const form = document.getElementById("phone-deal-form");
  form.reset();
  form.elements.dealDate.value = new Date().toISOString().slice(0,10);
  populatePhoneDealCustomers();
  updatePhoneDealCustomerRole();
  document.getElementById("phone-deal-photo-preview").innerHTML = "";
  document.getElementById("phone-deal-photos").value = "";
  panel.hidden = false;
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
}
function readPhoneDealPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler uma das fotos."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Uma das imagens está inválida."));
      image.onload = () => {
        const max = 1200;
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
async function savePhoneDeal(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  const direction = data.get("dealDirection");
  const purchasePrice = parseMoney(String(data.get("purchasePrice") || "0"));
  const salePrice = parseMoney(String(data.get("salePrice") || "0"));
  if (direction === "Compra" && purchasePrice <= 0) return toast("Informe o valor pago na compra.", "error");
  if (direction === "Venda" && salePrice <= 0) return toast("Informe o valor recebido na venda.", "error");
  const photoNodes = [...document.querySelectorAll("#phone-deal-photo-preview img")];
  const photos = photoNodes.map((img) => img.src);
  const deal = {
    id: crypto.randomUUID ? crypto.randomUUID() : `phone-${Date.now()}`,
    direction, customerId: String(data.get("customerId") || ""), brand: capitalizeWords(data.get("brand") || "").trim(), model: capitalizeWords(data.get("model") || "").trim(),
    color: capitalizeWords(data.get("color") || ""), storage: capitalizeWords(data.get("storage") || ""),
    imei1: String(data.get("imei1") || ""), imei2: String(data.get("imei2") || ""),
    serialNumber: String(data.get("serialNumber") || ""), deviceCondition: String(data.get("deviceCondition") || "Usado"),
    batteryHealth: formatPercent(data.get("batteryHealth") || ""), screenCondition: capitalizeWords(data.get("screenCondition") || ""),
    bodyCondition: capitalizeWords(data.get("bodyCondition") || ""), accessories: capitalizeWords(data.get("accessories") || ""),
    contactName: capitalizeWords(data.get("contactName") || "").trim(), contactCpf: formatCpf(data.get("contactCpf") || ""),
    contactPhone: formatPhone(data.get("contactPhone") || ""), contactAddress: capitalizeWords(data.get("contactAddress") || ""),
    purchasePrice, salePrice, paymentMethod: String(data.get("paymentMethod") || "Pix"),
    dealDate: String(data.get("dealDate") || new Date().toISOString().slice(0,10)),
    notes: capitalizeWords(data.get("notes") || ""), photos, createdAt: new Date().toISOString()
  };
  state.phoneDeals = [...(state.phoneDeals || []), deal];
  saveState();
  form.reset();
  document.getElementById("phone-deal-photo-preview").innerHTML = "";
  document.getElementById("phone-deal-form-panel").hidden = true;
  renderPhoneDeals();
  toast("Negociação salva no banco de dados.");
}
const RECEIPT_BUSINESS_PHONE = "5574981188411";
function buildServiceOrderTrackingUrl(order) {
  const url = new URL(window.location.origin);
  url.searchParams.set("tracking", String(order.number).padStart(4, "0"));
  return url.toString();
}
function receiptDateTime(value) {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime())
    ? "Não informado"
    : new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" }).format(date);
}
function phoneDealReceipt(item) {
  const isPurchase = item.direction === "Compra";
  const receiptNumber = String(item.id || "NEGOCIACAO").replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase();
  return {
    title: isPurchase ? "Compra registrada!" : "Venda registrada!",
    subtitle: "Obrigado por fazer negócio com a Zoom Tech!",
    dateTime: receiptDateTime(item.createdAt || (item.dealDate ? `${item.dealDate}T12:00:00` : "")),
    number: `NEG-${receiptNumber || "00000000"}`,
    operator: currentUserFirstName || "Zoom Tech",
    customerLabel: isPurchase ? "Vendedor" : "Comprador",
    customer: item.contactName || "Não informado",
    sectionTitle: isPurchase ? "Comprovante de Compra" : "Comprovante de Venda",
    details: [
      ["Aparelho", `${item.brand || ""} ${item.model || ""}`.trim() || "Não informado"],
      ["IMEI", item.imei1 || "Não informado"],
      ["Condição", item.deviceCondition || "Não informado"],
      ["Forma de pagamento", item.paymentMethod || "Não informado"],
    ],
    amountLabel: isPurchase ? "Valor pago:" : "Valor recebido:",
    amount: phoneDealMoney(isPurchase ? item.purchasePrice : item.salePrice),
    linkLabel: "Contato Zoom Tech",
    qrUrl: `https://wa.me/${RECEIPT_BUSINESS_PHONE}`,
  };
}
function serviceOrderReceipt(order) {
  const number = `OS-${String(order.number).padStart(4, "0")}`;
  const device = [order.deviceType, order.deviceBrand, order.deviceModel || order.device].filter(Boolean).join(" ");
  return {
    title: ["Pronta", "Concluída", "Entregue"].includes(order.status) ? "Serviço concluído!" : "Ordem de serviço registrada!",
    subtitle: "Obrigado por escolher a Zoom Tech!",
    dateTime: receiptDateTime(order.openedAt || order.createdAt),
    number,
    operator: currentUserFirstName || "Zoom Tech",
    customerLabel: "Cliente",
    customer: order.customerName || "Não informado",
    sectionTitle: "Resumo do serviço",
    details: [
      ["Aparelho", device || "Não informado"],
      ["Problema", order.issue || "Não informado"],
      ["Serviço / peças", order.parts || order.diagnosis || "Em análise"],
      ["Previsão", order.dueDate ? formatDate(order.dueDate) : "Não informada"],
      ["Garantia", Number(order.warrantyDays) === 90 ? "3 meses (90 dias)" : "Sem garantia"],
    ],
    amountLabel: "Valor do serviço:",
    amount: money(order.estimate || 0),
    linkLabel: "Acompanhe a ordem de serviço",
    qrUrl: buildServiceOrderTrackingUrl(order),
  };
}
function paymentReceiptWhatsAppText(receipt) {
  const clean = (value) => String(value || "Não informado").replace(/\s*\r?\n\s*/g, " / ");
  return [
    "*ZOOM TECH*",
    "_ASSISTÊNCIA TÉCNICA_",
    "━━━━━━━━━━━━━━━━━━━━",
    `✅ *${clean(receipt.title)}*`,
    `_${clean(receipt.subtitle)}_`,
    "",
    `*Data/Hora:* ${clean(receipt.dateTime)}`,
    `*Nº do documento:* ${clean(receipt.number)}`,
    `*Operador:* ${clean(receipt.operator)}`,
    `*${clean(receipt.customerLabel)}:* ${clean(receipt.customer)}`,
    "━━━━━━━━━━━━━━━━━━━━",
    `🧾 *${clean(receipt.sectionTitle)}*`,
    ...receipt.details.map(([label, value]) => `*${clean(label)}:* ${clean(value)}`),
    "━━━━━━━━━━━━━━━━━━━━",
    `💰 *${clean(receipt.amountLabel)} ${clean(receipt.amount)}*`,
    "━━━━━━━━━━━━━━━━━━━━",
    "_Volte sempre!_",
    "*Zoom Tech*",
    "_Tecnologia sempre com você!_",
    `☎ (74) 98118-8411`,
    `🔗 ${clean(receipt.linkLabel)}: ${receipt.qrUrl}`,
  ].join("\n");
}
function paymentReceiptContent(receipt, qrDataUrl = "") {
  const value = (text) => escapeHTML(String(text || "Não informado")).replace(/\r?\n/g, "<br>");
  const row = ([label, text]) => `<div class="zoom-receipt-row"><span>${escapeHTML(label)}</span><strong>${value(text)}</strong></div>`;
  const qr = qrDataUrl
    ? `<img class="zoom-receipt-qr" src="${escapeHTML(qrDataUrl)}" alt="QR Code para acompanhar ou entrar em contato">`
    : `<div class="zoom-receipt-qr zoom-receipt-qr-empty" aria-label="QR Code indisponível">QR</div>`;
  const summary = [
    ["Data/Hora", receipt.dateTime],
    ["Nº do documento", receipt.number],
    ["Operador", receipt.operator],
    [receipt.customerLabel, receipt.customer],
  ];
  return `<article class="zoom-payment-receipt">
    <header class="zoom-receipt-brand"><strong><span>Zoom</span> Tech</strong><small>ASSISTÊNCIA TÉCNICA</small></header>
    <div class="zoom-receipt-divider"></div>
    <div class="zoom-receipt-approved"><span aria-hidden="true">✓</span><h1>${escapeHTML(receipt.title)}</h1><p>${escapeHTML(receipt.subtitle)}</p></div>
    <div class="zoom-receipt-summary">${summary.map(row).join("")}</div>
    <div class="zoom-receipt-divider"></div>
    <section class="zoom-receipt-transaction"><h2><span aria-hidden="true">▤</span>${escapeHTML(receipt.sectionTitle)}</h2>${receipt.details.map(row).join("")}</section>
    <div class="zoom-receipt-total"><strong>${escapeHTML(receipt.amountLabel)}</strong><strong>${escapeHTML(receipt.amount)}</strong></div>
    <div class="zoom-receipt-divider"></div>
    <footer class="zoom-receipt-footer">${qr}<div><strong>Volte sempre!</strong><b>Zoom Tech</b><span>Tecnologia sempre<br>com você!</span><a href="https://wa.me/${RECEIPT_BUSINESS_PHONE}">☎ (74) 98118-8411</a></div></footer>
  </article>`;
}
function wrapReceiptText(value, maxCharacters) {
  const words = String(value || "Não informado").split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (word.length > maxCharacters) {
      if (line) lines.push(line);
      line = "";
      for (let index = 0; index < word.length; index += maxCharacters) lines.push(word.slice(index, index + maxCharacters));
    } else if (line && `${line} ${word}`.length > maxCharacters) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ["Não informado"];
}
async function createPaymentReceiptPng(receipt) {
  let qrImage = null;
  try {
    const qrDataUrl = await generateHardwareQrDataUrl(receipt.qrUrl, 240);
    qrImage = new Image();
    qrImage.src = qrDataUrl;
    await qrImage.decode();
  } catch (error) {
    console.warn("Não foi possível gerar o QR Code do comprovante:", error);
  }

  const width = 900;
  const left = 112;
  const right = width - left;
  const prepareRows = (rows) => rows.map(([label, text]) => ({
    label,
    lines: wrapReceiptText(text, 34),
  }));
  const summaryRows = prepareRows([
    ["Data/Hora", receipt.dateTime],
    ["Nº do documento", receipt.number],
    ["Operador", receipt.operator],
    [receipt.customerLabel, receipt.customer],
  ]);
  const detailRows = prepareRows(receipt.details);
  const rowsHeight = (rows) => rows.reduce((height, row) => height + Math.max(48, row.lines.length * 28 + 12), 0);
  const titleLines = wrapReceiptText(receipt.title, 28);
  const subtitleLines = wrapReceiptText(receipt.subtitle, 48);
  const summaryY = 390 + titleLines.length * 48 + subtitleLines.length * 34 + 18;
  const dividerY = summaryY + rowsHeight(summaryRows) + 10;
  const sectionY = dividerY + 58;
  const detailsY = sectionY + 35;
  const amountY = detailsY + rowsHeight(detailRows) + 50;
  const footerY = amountY + 105;
  const height = footerY + 210;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível criar a imagem do comprovante.");

  context.fillStyle = "#f3ece2";
  context.fillRect(0, 0, width, height);
  context.save();
  context.shadowColor = "rgba(35, 40, 50, .2)";
  context.shadowBlur = 20;
  context.shadowOffsetY = 8;
  context.beginPath();
  context.moveTo(left, 58);
  for (let x = left; x <= right; x += 28) {
    context.lineTo(Math.min(x + 14, right), 42);
    context.lineTo(Math.min(x + 28, right), 58);
  }
  context.lineTo(right, height - 58);
  for (let x = right; x >= left; x -= 28) {
    context.lineTo(Math.max(x - 14, left), height - 42);
    context.lineTo(Math.max(x - 28, left), height - 58);
  }
  context.closePath();
  context.fillStyle = "#fff";
  context.fill();
  context.restore();

  context.textAlign = "center";
  context.fillStyle = "#0b3473";
  context.font = "bold 68px Arial, sans-serif";
  const zoomWidth = context.measureText("Zoom").width;
  const techWidth = context.measureText(" Tech").width;
  context.fillText("Zoom", width / 2 - techWidth / 2, 132);
  context.fillStyle = "#078bd4";
  context.fillText(" Tech", width / 2 + zoomWidth / 2, 132);
  context.font = "bold 24px Arial, sans-serif";
  context.fillStyle = "#163665";
  context.fillText("ASSISTÊNCIA TÉCNICA", width / 2, 174);
  context.strokeStyle = "#163665";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(left + 15, 208);
  context.lineTo(right - 15, 208);
  context.stroke();

  context.fillStyle = "#13d444";
  context.beginPath();
  context.arc(width / 2, 286, 52, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = "#07220d";
  context.lineWidth = 12;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(width / 2 - 23, 286);
  context.lineTo(width / 2 - 7, 303);
  context.lineTo(width / 2 + 27, 267);
  context.stroke();

  context.fillStyle = "#13d444";
  context.font = "bold 42px Arial, sans-serif";
  titleLines.forEach((line, index) => context.fillText(line, width / 2, 390 + index * 46));
  context.fillStyle = "#3e4b59";
  context.font = "30px Arial, sans-serif";
  const subtitleStart = 390 + titleLines.length * 46 + 4;
  subtitleLines.forEach((line, index) => context.fillText(line, width / 2, subtitleStart + index * 34));

  const drawRows = (rows, startY) => {
    let y = startY;
    for (const row of rows) {
      const rowHeight = Math.max(48, row.lines.length * 28 + 12);
      context.textAlign = "left";
      context.font = "27px Arial, sans-serif";
      context.fillStyle = "#141b25";
      context.fillText(`${row.label}:`, left + 10, y + 31);
      context.textAlign = "right";
      context.font = "27px Arial, sans-serif";
      row.lines.forEach((line, index) => context.fillText(line, right - 10, y + 31 + index * 28));
      context.strokeStyle = "#d1d7de";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(left + 10, y + rowHeight);
      context.lineTo(right - 10, y + rowHeight);
      context.stroke();
      y += rowHeight;
    }
  };
  drawRows(summaryRows, summaryY);
  context.strokeStyle = "#596675";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(left + 10, dividerY);
  context.lineTo(right - 10, dividerY);
  context.stroke();
  context.textAlign = "left";
  context.fillStyle = "#122847";
  context.font = "bold 29px Arial, sans-serif";
  context.fillText(receipt.sectionTitle, left + 10, sectionY);
  drawRows(detailRows, detailsY);

  context.strokeStyle = "#596675";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(left + 10, amountY - 24);
  context.lineTo(right - 10, amountY - 24);
  context.stroke();
  context.textAlign = "left";
  context.fillStyle = "#111923";
  context.font = "bold 34px Arial, sans-serif";
  context.fillText(receipt.amountLabel, left + 10, amountY + 20);
  context.textAlign = "right";
  context.fillStyle = "#0b3473";
  context.font = "bold 48px Arial, sans-serif";
  context.fillText(receipt.amount, right - 10, amountY + 24);
  context.strokeStyle = "#596675";
  context.beginPath();
  context.moveTo(left + 10, amountY + 52);
  context.lineTo(right - 10, amountY + 52);
  context.stroke();

  if (qrImage) context.drawImage(qrImage, left + 10, footerY + 12, 150, 150);
  else {
    context.strokeStyle = "#cbd5e1";
    context.strokeRect(left + 10, footerY + 12, 150, 150);
    context.textAlign = "center";
    context.fillStyle = "#64748b";
    context.font = "16px Arial, sans-serif";
    context.fillText("QR Code indisponível", left + 85, footerY + 92);
  }
  context.textAlign = "center";
  context.fillStyle = "#111923";
  context.font = "bold 29px Arial, sans-serif";
  context.fillText("Volte sempre!", 530, footerY + 25);
  context.fillStyle = "#0b3473";
  context.font = "bold italic 38px Arial, sans-serif";
  context.fillText("Zoom Tech", 530, footerY + 70);
  context.font = "italic bold 24px Arial, sans-serif";
  context.fillText("Tecnologia sempre com você!", 530, footerY + 112);
  context.fillStyle = "#13d444";
  context.font = "bold 25px Arial, sans-serif";
  context.fillText("☎", 410, footerY + 157);
  context.fillStyle = "#0b3473";
  context.textAlign = "left";
  context.fillText("(74) 98118-8411", 435, footerY + 157);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Não foi possível exportar a imagem do comprovante."));
    }, "image/png");
  });
}
function receiptWhatsAppUrl(phone, text, mobile) {
  const digits = String(phone || "").replace(/\D/g, "");
  const phoneNumber = /^55\d{10,11}$/.test(digits) ? digits
    : /^\d{10,11}$/.test(digits) ? `55${digits}`
      : /^\d{12,15}$/.test(digits) ? digits : "";
  const url = mobile
    ? new URL(phoneNumber ? `https://wa.me/${phoneNumber}` : "https://wa.me/")
    : new URL("https://api.whatsapp.com/send/");
  if (!mobile && phoneNumber) url.searchParams.set("phone", phoneNumber);
  url.searchParams.set("text", text);
  return url.toString();
}
function shareReceiptOnWhatsApp(receipt, phone = "", extraNotice = "") {
  const text = paymentReceiptWhatsAppText(receipt);
  const mobile = Boolean(navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  const notice = extraNotice ? ` ${extraNotice}` : "";
  if (!mobile) {
    const whatsappWindow = window.open(receiptWhatsAppUrl(phone, text, false), "_blank");
    if (whatsappWindow) whatsappWindow.opener = null;
    toast(whatsappWindow
      ? `WhatsApp aberto com o comprovante em texto.${notice}`
      : `O navegador bloqueou a abertura do WhatsApp. Permita pop-ups e tente novamente.${notice}`,
    whatsappWindow ? "success" : "error");
    return;
  }
  const whatsappUrl = receiptWhatsAppUrl(phone, text, true);
  const whatsappWindow = window.open(whatsappUrl, "_blank");
  if (whatsappWindow) whatsappWindow.opener = null;
  toast(`Comprovante em texto aberto no WhatsApp.${notice}`, whatsappWindow ? "success" : "error");
}
function phoneDealDocumentContent(item, qrDataUrl = "") {
  const receipt = phoneDealReceipt(item);
  const photos = (item.photos || []).map((photo, index) => `<figure><img src="${escapeHTML(photo)}" alt="Foto ${index + 1} do aparelho"><a href="${escapeHTML(photo)}" download="zoom-tech-aparelho-${index + 1}.jpg">Baixar foto ${index + 1}</a></figure>`).join("");
  return `${paymentReceiptContent(receipt, qrDataUrl)}${photos ? `<section class="phone-deal-document-photos"><h2>Fotos do aparelho</h2><div>${photos}</div></section>` : ""}`;
}
async function openPhoneDealDocument(id) {
  const item = (state.phoneDeals || []).find((deal) => deal.id === id);
  if (!item) return toast("Não foi possível localizar esta negociação.", "error");
  document.getElementById("phone-deal-document-content").innerHTML = phoneDealDocumentContent(item);
  document.getElementById("print-phone-deal-document").dataset.printPhoneDeal = item.id;
  document.getElementById("share-phone-deal-document").dataset.sharePhoneDeal = item.id;
  document.getElementById("phone-deal-document-modal").showModal();
  try {
    const qrDataUrl = await generateHardwareQrDataUrl(phoneDealReceipt(item).qrUrl, 200);
    if (document.getElementById("phone-deal-document-modal").open
      && document.getElementById("share-phone-deal-document").dataset.sharePhoneDeal === item.id) {
      document.getElementById("phone-deal-document-content").innerHTML = phoneDealDocumentContent(item, qrDataUrl);
    }
  } catch (error) {
    console.warn("Não foi possível gerar o QR Code do comprovante:", error);
  }
}
async function printPhoneDealDocument(id) {
  const item = (state.phoneDeals || []).find((deal) => deal.id === id);
  if (!item) return toast("Não foi possível localizar esta negociação.", "error");
  const printWindow = window.open("", "_blank");
  if (!printWindow) return toast("O navegador bloqueou a janela do documento. Permita pop-ups e tente novamente.", "error");
  try {
    let qrDataUrl = "";
    try { qrDataUrl = await generateHardwareQrDataUrl(phoneDealReceipt(item).qrUrl, 200); }
    catch (error) { console.warn("Não foi possível gerar o QR Code do comprovante:", error); }
    const stylesheet = escapeHTML(new URL("styles.css", window.location.href).toString());
    printWindow.document.open();
    printWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Comprovante de ${escapeHTML(item.direction.toLocaleLowerCase("pt-BR"))} - ${escapeHTML(item.brand)} ${escapeHTML(item.model)}</title><link rel="stylesheet" href="${stylesheet}"><style>@page{size:A5 portrait;margin:8mm}body{background:#f3ece2!important}.zoom-payment-receipt{margin:0 auto}.phone-deal-document-photos{break-before:page}</style></head><body>${phoneDealDocumentContent(item, qrDataUrl)}</body></html>`);
    printWindow.document.close();
    setTimeout(() => { printWindow.focus(); printWindow.print(); }, 300);
  } catch (error) {
    printWindow.close();
    console.error("Não foi possível preparar o documento da negociação:", error);
    toast("Não foi possível preparar o documento da negociação.", "error");
  }
}
async function sharePhoneDeal(id) {
  const item = (state.phoneDeals || []).find((deal) => deal.id === id);
  if (!item) return toast("Não foi possível localizar esta negociação.", "error");
  const photoNotice = (item.photos || []).length ? "As fotos do aparelho precisam ser enviadas separadamente." : "";
  await shareReceiptOnWhatsApp(phoneDealReceipt(item), item.contactPhone, photoNotice);
}

function renderProducts() {
  const search = normalizeSearchText(document.getElementById("inventory-search").value);
  const filter = document.getElementById("inventory-filter").value;
  const products = state.products.filter((product) => (!search || getProductSearchText(product).includes(search)) && (filter === "all" || (filter === "low" && product.kind !== "service" && product.stock > 0 && product.stock <= 5) || (filter === "out" && product.kind !== "service" && product.stock === 0)));
  document.getElementById("product-total").textContent = String(state.products.length);
  document.getElementById("inventory-value").textContent = money(state.products.reduce((sum, product) => sum + product.cost * product.stock, 0));
  document.getElementById("product-low-total").textContent = String(state.products.filter((product) => product.kind !== "service" && product.stock <= 5).length);
  document.getElementById("inventory-body").innerHTML = products.length ? products.map((product) => {
    const isService = product.kind === "service";
    const status = isService ? ["status-neutral", "Serviço"] : product.stock === 0 ? ["status-danger", "Sem estoque"] : product.stock <= 5 ? ["status-warning", "Estoque baixo"] : ["status-success", "Disponível"];
    const thumbnail = product.image ? `<img class="product-thumb-image" src="${escapeHTML(product.image)}" alt="">` : escapeHTML(product.emoji || "📦");
    return `<tr class="inventory-product-row"><td data-label="Produto"><div class="inventory-product"><span class="product-thumb">${thumbnail}</span><strong>${escapeHTML(product.name)}</strong></div></td><td data-label="Categoria">${escapeHTML(product.category)}</td><td data-label="Código">${escapeHTML(product.sku || "—")}</td><td data-label="Preço"><strong>${money(product.price)}</strong></td><td data-label="Estoque">${isService ? "—" : `${product.stock} un.`}</td><td data-label="Status"><span class="status-pill ${status[0]}">${status[1]}</span></td><td data-label="Ações"><div class="inventory-row-actions"><button class="table-action" data-edit-product="${escapeHTML(product.id)}" aria-label="Editar ${escapeHTML(product.name)}">Editar</button><button class="table-action delete" data-delete-product="${escapeHTML(product.id)}" aria-label="Excluir ${escapeHTML(product.name)}">×</button></div></td></tr>`;
  }).join("") : `<tr class="inventory-empty-row"><td colspan="7"><div class="empty-state"><strong>Nenhuma peça, acessório ou serviço encontrado</strong>Experimente ajustar os filtros.</div></td></tr>`;
  document.getElementById("inventory-footer").textContent = `Exibindo ${products.length} de ${state.products.length} produtos`;
}
function pricingSettings() {
  const saved = state.pricingSettings && typeof state.pricingSettings === "object" ? state.pricingSettings : {};
  return { ...DEFAULT_PRICING_SETTINGS, ...saved };
}
function renderPricing(resetCalculator = false) {
  if (resetCalculator) {
    const kind = document.getElementById("pricing-kind").value;
    const laborCost = kind === "service" ? pricingSettings().defaultServiceLaborCost : null;
    document.getElementById("pricing-base-cost").value = "";
    document.getElementById("pricing-labor-cost").value = laborCost === null ? "" : money(laborCost);
    document.getElementById("pricing-target-margin").value = pricingSettings().targetMargin;
  }
  updatePricingCalculator();
}
function updatePricingCalculator() {
  const kind = document.getElementById("pricing-kind").value;
  const isService = kind === "service";
  document.getElementById("pricing-base-cost-field").hidden = isService;
  document.getElementById("pricing-base-cost").disabled = isService;
  const laborHint = document.querySelector("#pricing-labor-cost + small");
  laborHint.textContent = isService
    ? "Informe o valor total da mão de obra para este serviço."
    : "Inclua a mão de obra no custo do produto, se houver.";
  document.getElementById("pricing-margin-label").textContent = isService
    ? "Margem desejada sobre a mão de obra (%)"
    : "Margem desejada sobre o custo de compra (%)";
  document.getElementById("pricing-margin-hint").textContent = isService
    ? "O percentual será aplicado à mão de obra."
    : "O percentual será aplicado ao custo de compra, antes de somar a mão de obra.";
  document.getElementById("pricing-formula-note").textContent = isService
    ? "Preço sugerido = mão de obra + (mão de obra × margem). A margem final exibida é lucro ÷ preço de venda. O preço só será cadastrado após sua confirmação."
    : "Preço sugerido = custo de compra + (custo de compra × margem) + mão de obra. A margem final exibida é lucro ÷ preço de venda. O preço só será cadastrado após sua confirmação.";
  const calculation = getPricingCalculation();
  document.getElementById("pricing-suggested-price").textContent = calculation ? money(calculation.price) : "—";
  document.getElementById("pricing-estimated-profit").textContent = calculation ? money(calculation.profit) : "—";
  document.getElementById("pricing-final-margin").textContent = calculation ? `${calculation.margin.toFixed(1)}%` : "—";
  document.getElementById("apply-pricing-price").disabled = !calculation;
}
function getPricingCalculation() {
  const kind = document.getElementById("pricing-kind").value;
  const baseCost = kind === "service" ? 0 : parseMoney(document.getElementById("pricing-base-cost").value);
  const laborInput = document.getElementById("pricing-labor-cost").value.trim();
  const laborCost = laborInput ? parseMoney(laborInput) : kind === "service" ? null : 0;
  const totalCost = baseCost === null || laborCost === null ? null : baseCost + laborCost;
  const margin = Number(document.getElementById("pricing-target-margin").value);
  if (!Number.isFinite(baseCost) || baseCost < 0 || !Number.isFinite(totalCost) || totalCost < 0 || !Number.isFinite(laborCost) || laborCost < 0 || !Number.isFinite(margin) || margin < 0) return null;
  const marginBase = kind === "service" ? laborCost : baseCost;
  const marginAmount = marginBase * margin / 100;
  const price = Math.round((totalCost + marginAmount) * 100) / 100;
  if (!Number.isFinite(price) || price <= 0) return null;
  const profit = price - totalCost;
  const actualMargin = profit / price * 100;
  return { kind, baseCost, cost: totalCost, laborCost, margin: actualMargin, price, profit };
}
function openPricingSettings() {
  const settings = pricingSettings();
  document.getElementById("pricing-setting-margin").value = settings.targetMargin;
  document.getElementById("pricing-setting-labor").value = settings.defaultServiceLaborCost === null ? "" : money(settings.defaultServiceLaborCost);
  document.getElementById("pricing-settings-modal").showModal();
}
function savePricingSettings(event) {
  event.preventDefault();
  const margin = Number(document.getElementById("pricing-setting-margin").value);
  const laborInput = document.getElementById("pricing-setting-labor").value.trim();
  const laborCost = laborInput ? parseMoney(laborInput) : null;
  if (!Number.isFinite(margin) || margin < 0 || (laborCost !== null && (!Number.isFinite(laborCost) || laborCost < 0))) {
    return toast("Informe uma margem igual ou maior que 0% e um custo de mão de obra válido.", "error");
  }
  state.pricingSettings = { targetMargin: margin, defaultServiceLaborCost: laborCost };
  saveState();
  document.getElementById("pricing-settings-modal").close();
  if (currentPage === "pricing") renderPricing();
  toast("Configurações de preços salvas.");
}
function openPricingRegistration() {
  const calculation = getPricingCalculation();
  if (!calculation) return toast("Informe custos e uma margem válida para calcular o preço.", "error");
  openProductModal("", {
    kind: calculation.kind,
    price: calculation.price,
    cost: calculation.baseCost,
    laborCost: calculation.laborCost,
  });
}
function isQueVidrioPhone(phone) {
  return Boolean(phone && typeof phone.canonical_id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(phone.canonical_id) && typeof phone.name === "string" && typeof phone.brand_name === "string");
}
function queVidrioPageUrl(value) {
  try {
    const url = new URL(value);
    return url.origin === "https://www.quevidrio.com" ? url.href : "https://www.quevidrio.com";
  } catch {
    return "https://www.quevidrio.com";
  }
}
async function requestQueVidrio(path, signal) {
  let response;
  try {
    response = await fetch(`${QUEVIDRIO_API_URL}${path}`, { headers: { Accept: "application/json" }, signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error("Falha de conexão com QuéVidrio. Verifique a internet e tente novamente.");
  }
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || `A API respondeu com o status ${response.status}.`);
  return payload;
}
function showFilmCompatibilityMessage(message, title = "") {
  const results = document.getElementById("film-compatibility-results");
  results.innerHTML = `<div class="film-compatibility-status"><span class="film-compatibility-status-icon" aria-hidden="true">${title ? "!" : "⌕"}</span><div>${title ? `<strong>${escapeHTML(title)}</strong>` : ""}<p>${escapeHTML(message)}</p></div></div>`;
}
function loadFilmRecentSearches() {
  if (filmRecentSearchesLoaded) return;
  filmRecentSearchesLoaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(FILM_RECENT_SEARCHES_KEY) || "[]");
    filmRecentSearches = Array.isArray(saved) ? saved.filter((query) => typeof query === "string" && query.trim()).slice(0, 8) : [];
  } catch (error) {
    console.warn("Não foi possível carregar o histórico de compatibilidade:", error);
    filmRecentSearches = [];
  }
}
function renderFilmRecentSearches() {
  loadFilmRecentSearches();
  const list = document.getElementById("film-compatibility-recent-list");
  const seeAll = document.getElementById("film-compatibility-see-all");
  if (!filmRecentSearches.length) {
    list.innerHTML = `<p class="film-compatibility-recent-empty">Suas pesquisas aparecerão aqui.</p>`;
    seeAll.hidden = true;
    return;
  }
  const visibleSearches = filmRecentSearchesExpanded ? filmRecentSearches : filmRecentSearches.slice(0, 4);
  list.innerHTML = visibleSearches.map((query) => `<button type="button" class="film-compatibility-recent-chip" data-film-recent="${escapeHTML(query)}">${escapeHTML(query)}</button>`).join("");
  seeAll.hidden = filmRecentSearches.length <= 4;
  seeAll.innerHTML = filmRecentSearchesExpanded ? `Ver menos <span aria-hidden="true">↑</span>` : `Ver todas <span aria-hidden="true">→</span>`;
}
function addFilmRecentSearch(query) {
  loadFilmRecentSearches();
  const normalizedQuery = normalizeSearchText(query);
  filmRecentSearches = [query, ...filmRecentSearches.filter((item) => normalizeSearchText(item) !== normalizedQuery)].slice(0, 8);
  try {
    localStorage.setItem(FILM_RECENT_SEARCHES_KEY, JSON.stringify(filmRecentSearches));
  } catch (error) {
    console.warn("Não foi possível salvar o histórico de compatibilidade:", error);
  }
  renderFilmRecentSearches();
}
function selectQueVidrioPhone(phone, keepSuggestionsOpen = false) {
  document.getElementById("film-compatibility-search").value = phone.name;
  if (!keepSuggestionsOpen) document.getElementById("film-compatibility-suggestions").hidden = true;
  addFilmRecentSearch(phone.name);
  loadQueVidrioDetails(phone.canonical_id);
}
function renderQueVidrioSearchResults(phones, query) {
  const suggestions = document.getElementById("film-compatibility-suggestions");
  filmCompatibilityPhones = phones;
  if (!phones.length) {
    suggestions.innerHTML = `<div class="film-compatibility-suggestion-empty">Nenhum aparelho encontrado. Confira o modelo ou remova o filtro.</div>`;
    suggestions.hidden = false;
    showFilmCompatibilityMessage("Tente ajustar o modelo ou o fabricante.", "Nenhum aparelho encontrado");
    return;
  }
  suggestions.innerHTML = `<p class="film-compatibility-suggestion-count">${phones.length} aparelhos encontrados</p>${phones.map((phone) => `<button class="film-compatibility-suggestion" type="button" data-film-id="${escapeHTML(phone.canonical_id)}"><span class="film-compatibility-brand-mark">${escapeHTML(phone.brand_name)}</span><strong>${escapeHTML(phone.name)}</strong></button>`).join("")}`;
  suggestions.hidden = false;
  showFilmCompatibilityMessage("Selecione um aparelho nos resultados da pesquisa para ver os modelos compatíveis.");
  const typedQuery = document.getElementById("film-compatibility-search").value.trim();
  const exactMatch = phones.find((phone) => normalizeSearchText(phone.name) === normalizeSearchText(typedQuery || query));
  if (exactMatch) selectQueVidrioPhone(exactMatch, true);
}
function renderQueVidrioDetails(payload) {
  const matches = payload.matches.filter((match) => isQueVidrioPhone(match) && match.verified === true);
  const candidates = payload.dimension_candidates.filter((phone) => isQueVidrioPhone(phone) && phone.verified === false);
  const confidenceLabels = { confirmado: "Confirmado", probable: "Provável", reportado: "Reportado" };
  const renderPhoneLink = (phone, label = "Ver no QuéVidrio ↗", className = "") => `<a class="${className}" href="${escapeHTML(queVidrioPageUrl(phone.comparison_url || phone.url || phone.urls?.glass_page))}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const matchCards = matches.map((match, index) => {
    const sources = [];
    if (Array.isArray(match.sources?.manufacturers)) sources.push(...match.sources.manufacturers.filter((source) => typeof source === "string"));
    if (match.sources?.community) sources.push("comunidade");
    const rating = Number.isFinite(match.rating) ? ` · ${match.rating.toFixed(1)}/5` : "";
    const confidence = match.confidence || "";
    const confidenceClass = confidence === "confirmado" ? "verified" : confidence === "probable" ? "probable" : "reported";
    return `<article class="film-compatible-card${index >= 6 ? " film-compatible-card-extra" : ""}"><span class="film-model-phone" aria-hidden="true"><i></i></span><div class="film-compatible-card-copy"><h3>${escapeHTML(match.name)}</h3><span class="film-compatible-confidence ${confidenceClass}"><i aria-hidden="true">${confidenceClass === "verified" ? "✓" : confidenceClass === "probable" ? "!" : "?"}</i>${escapeHTML(confidenceLabels[confidence] || match.confidence_label || "Compatibilidade")}</span><p>${escapeHTML(sources.length ? `Fonte: ${sources.join(", ")}` : "Compatibilidade verificada")}${escapeHTML(rating)}</p>${renderPhoneLink(match, "Ver detalhes <span aria-hidden=\"true\">→</span>", "film-compatible-detail-link")}</div></article>`;
  }).join("");
  const candidatesList = candidates.length
    ? `<details class="film-compatibility-candidates"><summary>Candidatos por medidas (${candidates.length}) — não verificados</summary><p>As medidas são apenas uma indicação; estes modelos não devem ser considerados compatíveis sem confirmação.</p><ul>${candidates.map((phone) => `<li>${escapeHTML(phone.name)} — ${renderPhoneLink(phone)}</li>`).join("")}</ul></details>`
    : "";
  document.getElementById("film-compatibility-results").innerHTML = `<div class="film-compatibility-selected"><header class="film-compatibility-selected-header"><span class="film-compatibility-selected-check" aria-hidden="true">✓</span><div><h2>${escapeHTML(payload.phone.name)}</h2><p>Modelo pesquisado</p></div><span class="film-compatibility-verified-label"><i aria-hidden="true">✓</i> Compatibilidade verificada</span></header><div class="film-compatibility-models-heading"><h3><span aria-hidden="true">▣</span> Modelos compatíveis (mesma película)</h3><span>Encontramos ${matches.length} ${matches.length === 1 ? "modelo compatível" : "modelos compatíveis"}</span></div>${matches.length ? `<div class="film-compatibility-model-grid">${matchCards}</div>${matches.length > 6 ? `<button class="film-compatibility-show-more" type="button" data-film-show-more="${matches.length}">Ver todos os ${matches.length} modelos <span aria-hidden="true">→</span></button>` : ""}` : `<div class="film-compatibility-no-matches">A API não encontrou outros modelos com compatibilidade verificada.</div>`}${candidatesList}<p class="film-compatibility-attribution">Dados fornecidos por <a href="https://www.quevidrio.com/metodologia" target="_blank" rel="noopener noreferrer">QuéVidrio</a>. ${renderPhoneLink(payload.phone)}</p></div>`;
}
async function loadQueVidrioDetails(canonicalId) {
  filmCompatibilityController?.abort();
  const controller = new AbortController();
  filmCompatibilityController = controller;
  showFilmCompatibilityMessage("Carregando compatibilidades...");
  try {
    const payload = await requestQueVidrio(`/vidrio/${encodeURIComponent(canonicalId)}.json`, controller.signal);
    if (controller.signal.aborted) return;
    if (!isQueVidrioPhone(payload.phone) || !Array.isArray(payload.matches) || !Array.isArray(payload.dimension_candidates)) {
      throw new Error("A API retornou dados de compatibilidade em formato inválido.");
    }
    renderQueVidrioDetails(payload);
  } catch (error) {
    if (controller.signal.aborted) return;
    const results = document.getElementById("film-compatibility-results");
    results.innerHTML = `<div class="film-compatibility-status film-compatibility-error"><span class="film-compatibility-status-icon" aria-hidden="true">!</span><div><strong>Não foi possível carregar as compatibilidades</strong><p>${escapeHTML(error.message)}</p><button class="film-compatibility-retry" type="button" data-film-retry-id="${escapeHTML(canonicalId)}">Tentar novamente</button></div></div>`;
  }
}
async function searchQueVidrioPhones(query) {
  filmCompatibilityController?.abort();
  const controller = new AbortController();
  filmCompatibilityController = controller;
  showFilmCompatibilityMessage("Pesquisando aparelhos...");
  try {
    const payload = await requestQueVidrio(`/buscar.json?q=${encodeURIComponent(query)}&limit=20`, controller.signal);
    if (controller.signal.aborted) return;
    if (!Array.isArray(payload.results)) throw new Error("A API retornou resultados em formato inválido.");
    const manufacturer = document.getElementById("film-compatibility-brand").value;
    const phones = payload.results.filter(isQueVidrioPhone)
      .filter((phone) => manufacturer === "all" || normalizeSearchText(phone.brand_name) === normalizeSearchText(manufacturer));
    renderQueVidrioSearchResults(phones, query);
  } catch (error) {
    if (controller.signal.aborted) return;
    const suggestions = document.getElementById("film-compatibility-suggestions");
    suggestions.innerHTML = `<div class="film-compatibility-suggestion-empty"><strong>Não foi possível consultar QuéVidrio</strong><p>${escapeHTML(error.message)}</p><button class="film-compatibility-retry" type="button" data-film-retry-search>Tentar novamente</button></div>`;
    suggestions.hidden = false;
    showFilmCompatibilityMessage("Confira sua conexão ou tente novamente.", "Falha na pesquisa");
  }
}
function renderFilmCompatibility(immediate = false) {
  clearTimeout(filmCompatibilityTimer);
  filmCompatibilityController?.abort();
  const typedQuery = document.getElementById("film-compatibility-search").value.trim();
  const manufacturer = document.getElementById("film-compatibility-brand").value;
  const query = typedQuery || (manufacturer === "all" ? "" : manufacturer);
  if (!query) {
    document.getElementById("film-compatibility-suggestions").hidden = true;
    showFilmCompatibilityMessage("Digite pelo menos 2 caracteres do modelo ou selecione um fabricante para pesquisar.");
    return;
  }
  if (query.length < 2) {
    document.getElementById("film-compatibility-suggestions").hidden = true;
    showFilmCompatibilityMessage("Digite pelo menos 2 caracteres para iniciar a pesquisa.");
    return;
  }
  const suggestions = document.getElementById("film-compatibility-suggestions");
  suggestions.innerHTML = `<div class="film-compatibility-suggestion-empty">Pesquisando aparelhos...</div>`;
  suggestions.hidden = false;
  showFilmCompatibilityMessage("Pesquisando aparelhos...");
  const normalizedBrand = normalizeSearchText(manufacturer);
  const searchQuery = typedQuery && manufacturer !== "all" && !normalizeSearchText(typedQuery).includes(normalizedBrand)
    ? `${manufacturer} ${typedQuery}`
    : query;
  filmCompatibilityTimer = setTimeout(() => searchQueVidrioPhones(searchQuery), immediate ? 0 : 300);
}
function handleFilmCompatibilitySuggestionClick(event) {
  const retry = event.target.closest("[data-film-retry-search]");
  if (retry) {
    renderFilmCompatibility(true);
    return;
  }
  const option = event.target.closest("[data-film-id]");
  const phone = filmCompatibilityPhones.find((item) => item.canonical_id === option?.dataset.filmId);
  if (phone) selectQueVidrioPhone(phone);
}
function handleFilmCompatibilityRecentClick(event) {
  const chip = event.target.closest("[data-film-recent]");
  if (!chip) return;
  document.getElementById("film-compatibility-search").value = chip.dataset.filmRecent;
  document.getElementById("film-compatibility-brand").value = "all";
  renderFilmCompatibility(true);
}
function openProductModal(id = "", pricingDraft = null) {
  const product = state.products.find((item) => item.id === id);
  document.getElementById("product-form").reset();
  document.getElementById("product-id").value = product?.id || "";
  document.getElementById("product-modal-title").textContent = product ? "Editar item" : "Nova peça ou serviço";
  document.getElementById("product-kind").value = pricingDraft?.kind || product?.kind || "product";
  document.getElementById("product-name").value = product?.name || "";
  document.getElementById("product-category").value = product?.category || "";
  document.getElementById("product-sku").value = product?.sku || "";
  document.getElementById("product-price").value = product ? money(product.price) : pricingDraft ? money(pricingDraft.price) : "";
  document.getElementById("product-cost").value = money(product?.cost ?? pricingDraft?.cost ?? 0);
  document.getElementById("product-pricing-labor-cost").value = pricingDraft
    ? money(pricingDraft.laborCost)
    : product?.pricingLaborCost === null || product?.pricingLaborCost === undefined ? "" : money(product.pricingLaborCost);
  document.getElementById("product-stock").value = product?.stock ?? 0;
  document.getElementById("product-image-file").value = "";
  document.getElementById("product-image-data").value = product?.image || "";
  productImagePromise = Promise.resolve();
  updateProductPhotoPreview();
  updateProductKindFields();
  document.getElementById("product-modal").showModal();
}
function updateProductPhotoPreview() {
  const image = document.getElementById("product-image-data").value;
  const preview = document.getElementById("product-photo-preview");
  preview.src = image;
  document.getElementById("product-photo-preview-wrap").hidden = !image;
}
function resizeProductImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo de imagem."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("O arquivo selecionado não é uma imagem válida."));
      image.onload = () => {
        const maxDimension = 800;
        const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) return reject(new Error("Não foi possível preparar a imagem."));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error("Não foi possível processar a imagem."));
          const output = new FileReader();
          output.onerror = () => reject(new Error("Não foi possível preparar a imagem para salvar."));
          output.onload = () => resolve(output.result);
          output.readAsDataURL(blob);
        }, "image/jpeg", 0.75);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function updateProductKindFields() {
  const isService = document.getElementById("product-kind").value === "service";
  const stockField = document.getElementById("product-stock");
  document.getElementById("product-stock-field").hidden = isService;
  document.getElementById("product-cost-field").hidden = isService;
  stockField.required = !isService;
  stockField.disabled = isService;
  if (isService) stockField.value = "0";
}
async function saveProduct(event) {
  event.preventDefault();
  const imageFile = document.getElementById("product-image-file").files[0];
  if (imageFile) {
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(imageFile.type)) return toast("Selecione uma imagem JPG, PNG, WebP ou GIF.", "error");
    if (imageFile.size > 5 * 1024 * 1024) return toast("A foto deve ter no máximo 5 MB.", "error");
  }
  const id = document.getElementById("product-id").value;
  const sku = document.getElementById("product-sku").value.trim();
  const kind = document.getElementById("product-kind").value;
  const price = parseMoney(document.getElementById("product-price").value);
  const cost = kind === "service" ? 0 : readMoneyInput("product-cost");
  const stock = kind === "service" ? 0 : Number(document.getElementById("product-stock").value);
  const pricingLaborInput = document.getElementById("product-pricing-labor-cost").value.trim();
  const pricingLaborCost = pricingLaborInput ? parseMoney(pricingLaborInput) : null;
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(cost) || cost < 0 || (pricingLaborCost !== null && (!Number.isFinite(pricingLaborCost) || pricingLaborCost < 0)) || (kind !== "service" && (!Number.isInteger(stock) || stock < 0))) return toast("Informe preços, mão de obra e estoque válidos.", "error");
  if (sku && state.products.some((product) => String(product.sku || "").toLocaleLowerCase("pt-BR") === sku.toLocaleLowerCase("pt-BR") && product.id !== id)) return toast("Já existe um item com este código.", "error");
  const existing = state.products.find((product) => product.id === id);
  await productImagePromise;
  const image = document.getElementById("product-image-data").value;
  const item = { id: id || makeId(), name: document.getElementById("product-name").value.trim(), category: document.getElementById("product-category").value.trim(), sku, price, cost, stock, emoji: existing?.emoji || PRODUCT_EMOJIS[state.products.length % PRODUCT_EMOJIS.length], image, kind };
  if (pricingLaborCost !== null) item.pricingLaborCost = pricingLaborCost;
  const kindChanged = existing && existing.kind !== kind;
  if (existing) Object.assign(existing, item);
  else state.products.unshift(item);
  if (kindChanged) delete existing.pricingLaborCost;
  saveState();
  document.getElementById("product-modal").close();
  renderProducts();
  renderFilmCompatibility();
  renderLowStock();
  toast(existing ? "Produto atualizado com sucesso." : "Produto cadastrado com sucesso.");
}
function renderCustomers() {
  const search = document.getElementById("customer-search").value.trim().toLocaleLowerCase("pt-BR");
  const orders = new Map();
  for (const sale of state.sales) {
    if (!sale.customerId) continue;
    const current = orders.get(sale.customerId) || { count: 0, total: 0 };
    current.count += 1;
    current.total += sale.total;
    orders.set(sale.customerId, current);
  }
  const customers = state.customers.filter((customer) => `${customer.name} ${customer.email} ${customer.phone} ${customer.address || ""} ${customer.document}`.toLocaleLowerCase("pt-BR").includes(search));
  document.getElementById("customer-total").textContent = String(state.customers.length);
  document.getElementById("returning-customers").textContent = String([...orders.values()].filter((item) => item.count > 1).length);
  document.getElementById("customer-revenue").textContent = money([...orders.values()].reduce((sum, item) => sum + item.total, 0));
  document.getElementById("customer-count").textContent = `${customers.length} ${customers.length === 1 ? "cliente" : "clientes"}`;
  document.getElementById("customers-body").innerHTML = customers.length ? customers.map((customer) => {
    const activity = orders.get(customer.id) || { count: 0, total: 0 };
    const contact = [customer.email, customer.phone].filter(Boolean).map(escapeHTML).join("<br>") || "—";
    return `<tr class="customer-row"><td data-label="Cliente">${customerCell(customer.name)}</td><td data-label="Contato">${contact}</td><td data-label="Cadastro">${escapeHTML(formatDate(customer.createdAt))}</td><td data-label="Compras">${activity.count}</td><td data-label="Total gasto"><strong>${money(activity.total)}</strong></td><td data-label="Ações"><div class="inventory-row-actions"><button class="table-action" data-edit-customer="${escapeHTML(customer.id)}" aria-label="Editar ${escapeHTML(customer.name)}">Editar</button><button class="table-action delete" data-delete-customer="${escapeHTML(customer.id)}" aria-label="Excluir ${escapeHTML(customer.name)}">×</button></div></td></tr>`;
  }).join("") : `<tr class="customer-empty-row"><td colspan="6"><div class="empty-state"><strong>Nenhum cliente encontrado</strong>Cadastre seus clientes para acompanhar as compras.</div></td></tr>`;
}
function renderServiceOrders() {
  const search = document.getElementById("service-order-search").value.trim().toLocaleLowerCase("pt-BR");
  const filter = document.getElementById("service-order-filter").value;
  const orders = state.serviceOrders.filter((order) => {
    const matchesSearch = !search || `os-${String(order.number).padStart(4, "0")} ${order.customerName} ${order.device} ${order.issue} ${order.serial || ""}`.toLocaleLowerCase("pt-BR").includes(search);
    const matchesFilter = filter === "all" || (filter === "open" && !["Concluída", "Entregue", "Cancelada"].includes(order.status)) || order.status === filter;
    return matchesSearch && matchesFilter;
  });
  const openOrders = state.serviceOrders.filter((order) => !["Concluída", "Entregue", "Cancelada"].includes(order.status));
  document.getElementById("service-orders-open").textContent = String(openOrders.length);
  document.getElementById("service-orders-waiting").textContent = String(state.serviceOrders.filter((order) => ["Recebida", "Em análise", "Em diagnóstico", "Aguardando aprovação", "Aguardando peça"].includes(order.status)).length);
  document.getElementById("service-orders-ready").textContent = String(state.serviceOrders.filter((order) => ["Pronta", "Concluída"].includes(order.status)).length);
  document.getElementById("service-order-count").textContent = `${orders.length} ${orders.length === 1 ? "ordem" : "ordens"}`;
  document.getElementById("service-orders-body").innerHTML = orders.length ? orders.map((order) => {
    const statusClass = order.status === "Pronta" || order.status === "Concluída" || order.status === "Entregue" ? "status-success" : order.status === "Cancelada" ? "status-danger" : order.status === "Em reparo" ? "status-warning" : "status-neutral";
    return `<tr><td data-label="Ordem"><button type="button" class="service-order-open-button" data-view-service-order="${escapeHTML(order.id)}" aria-label="Abrir ordem OS-${String(order.number).padStart(4, "0")}">OS-${String(order.number).padStart(4, "0")}</button></td><td data-label="Cliente">${escapeHTML(order.customerName)}</td><td data-label="Aparelho">${escapeHTML(order.device)}</td><td class="service-order-issue" data-label="Defeito / serviço">${escapeHTML(order.issue)}</td><td data-label="Valor"><strong>${money(order.estimate)}</strong></td><td data-label="Abertura">${escapeHTML(formatDate(order.createdAt))}</td><td data-label="Status"><select class="service-order-status ${statusClass}" data-service-order-status="${escapeHTML(order.id)}" aria-label="Status da ordem OS-${String(order.number).padStart(4, "0")}">${SERVICE_ORDER_STATUSES.map((status) => `<option value="${status}"${status === order.status ? " selected" : ""}>${status}</option>`).join("")}</select></td><td data-label="Ações"><button class="table-action" data-view-service-order="${escapeHTML(order.id)}" aria-label="Ver detalhes da ordem OS-${String(order.number).padStart(4, "0")}">⌕</button><button class="table-action" data-share-service-order="${escapeHTML(order.id)}" aria-label="Compartilhar ordem OS-${String(order.number).padStart(4, "0")}" title="Compartilhar ordem">↗</button></td></tr>`;
  }).join("") : `<tr><td colspan="8"><div class="empty-state"><strong>${state.serviceOrders.length ? "Nenhuma ordem encontrada" : "Nenhuma ordem de serviço cadastrada"}</strong>${state.serviceOrders.length ? "Experimente ajustar a busca ou os filtros." : "Crie uma ordem para começar a acompanhar os reparos."}</div></td></tr>`;
}
function updateServiceOrderPasswordFields() {
  const isPattern = document.getElementById("service-order-password-type").value === "pattern";
  document.getElementById("service-order-password-text-field").hidden = isPattern;
  document.getElementById("service-order-password-pattern-field").hidden = !isPattern;
  const passwordInput = document.getElementById("service-order-password");
  passwordInput.inputMode = isPattern ? "text" : document.getElementById("service-order-password-type").value === "numeric" ? "numeric" : "text";
  passwordInput.placeholder = document.getElementById("service-order-password-type").value === "numeric"
    ? "Digite somente números"
    : "Digite a palavra-passe";
}
function clearServiceOrderPattern() {
  serviceOrderPattern = [];
  document.querySelectorAll("[data-service-order-pattern-dot]").forEach((button) => {
    button.classList.remove("selected");
    button.setAttribute("aria-pressed", "false");
    button.disabled = false;
  });
  document.getElementById("service-order-pattern-status").textContent = "Toque nos pontos na ordem desejada.";
}
function serviceOrderPasswordDetails(order) {
  const label = order.passwordType === "numeric"
    ? "Senha numérica"
    : order.passwordType === "passphrase"
      ? "Palavra-passe"
      : order.passwordType === "pattern"
        ? "Padrão de desbloqueio"
        : "Senha / padrão de desbloqueio";
  const value = order.passwordType === "pattern" && order.password
    ? order.password.split("-").join(" → ")
    : order.password;
  return [label, value];
}
function fillServiceOrderCustomer(customer) {
  const address = customer?.address || [
    [customer?.street, customer?.addressNumber].filter(Boolean).join(", "),
    customer?.complement,
    customer?.neighborhood,
    [customer?.city, customer?.state].filter(Boolean).join(" - "),
    customer?.zipCode ? `CEP ${customer.zipCode}` : "",
  ].filter(Boolean).join(", ");
  document.getElementById("service-order-customer").value = customer?.id || "";
  document.getElementById("service-order-customer-name").value = customer?.name || "";
  document.getElementById("service-order-document").value = customer?.document || "";
  document.getElementById("service-order-phone").value = formatPhone(customer?.phone);
  document.getElementById("service-order-secondary-phone").value = formatPhone(customer?.secondaryPhone);
  document.getElementById("service-order-email").value = customer?.email || "";
  document.getElementById("service-order-address").value = address;
}
function setServiceOrderWarranty(days) {
  const warrantyDays = Number(days) === 90 ? 90 : 0;
  document.getElementById("service-order-warranty").value = String(warrantyDays);
  document.querySelectorAll("[data-service-order-warranty]").forEach((button) => {
    const active = Number(button.dataset.serviceOrderWarranty) === warrantyDays;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const description = document.getElementById("service-order-warranty-description");
  const term = document.getElementById("service-order-warranty-accepted");
  if (warrantyDays) {
    if (description) description.innerHTML = "<strong>Garantia de 3 meses (90 dias).</strong> Válida para defeitos relacionados ao serviço realizado e às peças substituídas pela loja, contados a partir da entrega. Apresentar esta OS. Não cobre mau uso, quedas, impactos, líquidos, alterações, reparo por terceiros, quebra física ou danos posteriores.";
    if (term) {
      term.required = true;
      term.checked = false;
      term.closest("label").querySelector("span").textContent = "Li e aceito as condições da garantia de 3 meses (90 dias) desta ordem de serviço.";
    }
  } else {
    if (description) description.innerHTML = "<strong>Esta OS será criada sem garantia.</strong> Não haverá cobertura para defeitos posteriores ao serviço realizado.";
    if (term) {
      term.required = false;
      term.checked = true;
      term.closest("label").querySelector("span").textContent = "Confirmo que esta ordem de serviço será criada sem garantia.";
    }
  }
}

document.querySelectorAll("[data-service-order-warranty]").forEach((button) => {
  button.addEventListener("click", () => setServiceOrderWarranty(button.dataset.serviceOrderWarranty));
});

function openServiceOrderModal() {
  const select = document.getElementById("service-order-customer");
  select.innerHTML = `<option value="">Consumidor final</option>${state.customers.map((customer) => `<option value="${escapeHTML(customer.id)}">${escapeHTML(customer.name)}</option>`).join("")}`;
  document.getElementById("service-order-customer-options").innerHTML = state.customers.map((customer) => `<option value="${escapeHTML(customer.name)}"></option>`).join("");
  document.getElementById("service-order-form").reset();
  clearServiceOrderPattern();
  updateServiceOrderPasswordFields();
  const now = new Date();
  const deliveryDate = new Date(now);
  deliveryDate.setDate(deliveryDate.getDate() + 7);
  document.getElementById("service-order-opened-at").value = dateTimeLocalValue(now);
  document.getElementById("service-order-due-date").value = dateKey(deliveryDate);
  document.getElementById("service-order-status-input").value = "Recebida";
  document.getElementById("service-order-warranty").value = "90";
  setServiceOrderWarranty(90);
  document.getElementById("service-order-number-preview").textContent = `OS-${String(state.nextServiceOrderNumber).padStart(4, "0")}`;
  updateServiceOrderTotal();
  document.getElementById("service-order-modal").showModal();
}
function updateServiceOrderTotal() {
  const labor = readMoneyInput("service-order-labor");
  const parts = readMoneyInput("service-order-parts-total");
  document.getElementById("service-order-estimate").value = money((Number.isFinite(labor) ? labor : 0) + (Number.isFinite(parts) ? parts : 0));
}
function saveServiceOrder(event) {
  event.preventDefault();
  const labor = readMoneyInput("service-order-labor");
  const partsTotal = readMoneyInput("service-order-parts-total");
  const estimate = labor + partsTotal;
  if (!Number.isFinite(labor) || labor < 0 || !Number.isFinite(partsTotal) || partsTotal < 0 || !Number.isFinite(estimate)) return toast("Informe valores válidos para mão de obra e peças.", "error");
  const customerId = document.getElementById("service-order-customer").value;
  const customer = state.customers.find((item) => item.id === customerId);
  const openedAtInput = document.getElementById("service-order-opened-at").value;
  const openedAt = new Date(openedAtInput);
  if (!openedAtInput || Number.isNaN(openedAt.getTime())) return toast("Informe uma data e hora de abertura válidas.", "error");
  if (document.getElementById("service-order-due-date").value < dateKey(openedAt)) return toast("A previsão de entrega não pode ser anterior à abertura.", "error");
  const deviceType = document.getElementById("service-order-device-type").value;
  const deviceBrand = document.getElementById("service-order-device-brand").value.trim();
  const deviceModel = document.getElementById("service-order-device-model").value.trim();
  const passwordType = document.getElementById("service-order-password-type").value;
  const password = passwordType === "pattern"
    ? serviceOrderPattern.join("-")
    : document.getElementById("service-order-password").value.trim();
  if (passwordType === "numeric" && password && !/^\d+$/.test(password)) return toast("A senha numérica deve conter somente números.", "error");
  const warrantyDays = Number(document.getElementById("service-order-warranty").value);
  if (!Number.isInteger(warrantyDays) || ![0, 90].includes(warrantyDays)) return toast("Selecione uma opção de garantia válida.", "error");
  const order = {
    id: makeId(),
    number: state.nextServiceOrderNumber++,
    customerId: customer?.id || null,
    customerName: document.getElementById("service-order-customer-name").value.trim(),
    customerDocument: document.getElementById("service-order-document").value.trim(),
    customerPhone: document.getElementById("service-order-phone").value.trim(),
    customerSecondaryPhone: document.getElementById("service-order-secondary-phone").value.trim(),
    customerEmail: document.getElementById("service-order-email").value.trim(),
    customerAddress: document.getElementById("service-order-address").value.trim(),
    deviceType,
    deviceBrand,
    deviceModel,
    device: `${deviceType} ${deviceBrand} ${deviceModel}`,
    serial: document.getElementById("service-order-serial").value.trim(),
    passwordType,
    password,
    condition: document.getElementById("service-order-condition").value.trim(),
    accessories: document.getElementById("service-order-accessories").value.trim(),
    issue: document.getElementById("service-order-issue").value.trim(),
    diagnosis: document.getElementById("service-order-diagnosis").value.trim(),
    labor,
    parts: document.getElementById("service-order-parts").value.trim(),
    partsTotal,
    estimate,
    payment: document.getElementById("service-order-payment").value,
    warrantyDays,
    dueDate: document.getElementById("service-order-due-date").value,
    status: document.getElementById("service-order-status-input").value,
    openedAt: openedAt.toISOString(),
    ...(document.getElementById("service-order-status-input").value === "Entregue" ? { deliveredAt: new Date().toISOString() } : {}),
    authorized: document.getElementById("service-order-authorized").checked,
    abandonedTermsAccepted: document.getElementById("service-order-abandoned-accepted").checked,
    dataTermsAccepted: document.getElementById("service-order-data-accepted").checked,
    warrantyTermsAccepted: document.getElementById("service-order-warranty-accepted").checked,
    customerSignature: document.getElementById("service-order-signature-customer").value.trim(),
    technicianSignature: document.getElementById("service-order-signature-technician").value.trim(),
    createdAt: dateKey(openedAt),
  };
  state.serviceOrders.unshift(order);
  const saleCreated = order.status === "Entregue" && recordServiceOrderSale(order);
  saveState();
  document.getElementById("service-order-modal").close();
  renderServiceOrders();
  if (saleCreated) {
    renderDashboard();
    renderReports();
    toast(`Ordem OS-${String(order.number).padStart(4, "0")} criada e venda registrada.`);
  } else toast(`Ordem OS-${String(order.number).padStart(4, "0")} criada com sucesso.`);
}
async function openServiceOrderDetails(id) {
  const order = state.serviceOrders.find((item) => item.id === id);
  if (!order) return toast("Não foi possível localizar esta ordem de serviço.", "error");
  const value = (text) => escapeHTML(text || "—");
  const row = (label, text) => `<div class="service-order-detail"><span>${escapeHTML(label)}</span><strong>${value(String(text ?? ""))}</strong></div>`;
  const section = (title, rows) => `<section class="service-order-detail-section"><h3>${escapeHTML(title)}</h3>${rows.join("")}</section>`;
  const openedAt = order.openedAt ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.openedAt)) : formatDate(order.createdAt);
  order.hardwareDiagnostics = null;
  if (supabaseClient) {
    const { data: diagnostic, error: diagnosticError } = await supabaseClient
      .from("hardware_diagnostics")
      .select("id,created_at,results,device,summary")
      .eq("order_id", order.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!diagnosticError && diagnostic) order.hardwareDiagnostics = diagnostic;
    else if (diagnosticError) console.warn("Não foi possível carregar o laudo de hardware:", diagnosticError);
  }
  const hardwareStatusLabel = { approved: "Aprovado", failed: "Reprovado", unsupported: "Não suportado", pending: "Pendente" };
  const hardwareRows = order.hardwareDiagnostics
    ? Object.entries(order.hardwareDiagnostics.results || {}).map(([name, result]) => row(name, hardwareStatusLabel[result?.status] || "Sem resultado"))
    : [row("Resultado", "Ainda não recebido")];
  const hardwareSummary = order.hardwareDiagnostics?.summary || {};
  const hardwareCreatedAt = order.hardwareDiagnostics?.created_at
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.hardwareDiagnostics.created_at))
    : "—";
  document.getElementById("service-order-details-title").textContent = `OS-${String(order.number).padStart(4, "0")} · ${order.status}`;
  document.getElementById("create-hardware-diagnostic").dataset.orderId = order.id;
  if (document.getElementById("service-order-hardware-share")) document.getElementById("service-order-hardware-share").hidden = true;
  if (document.getElementById("service-order-hardware-link")) document.getElementById("service-order-hardware-link").value = "";
  if (document.getElementById("service-order-hardware-qr")) document.getElementById("service-order-hardware-qr").hidden = true;
  const hardwareShareSection = document.getElementById("service-order-hardware-share");
  document.getElementById("service-order-details-content").innerHTML = [
    section("Cabeçalho e identificação", [row("Abertura", openedAt), row("Previsão de entrega", order.dueDate ? formatDate(order.dueDate) : "—"), row("Status", order.status)]),
    section("Cliente", [row("Nome / razão social", order.customerName), row("CPF / CNPJ", order.customerDocument), row("Telefone principal", order.customerPhone), row("Telefone para recado / WhatsApp", order.customerSecondaryPhone), row("E-mail", order.customerEmail), row("Endereço", order.customerAddress)]),
    section("Equipamento", [row("Tipo", order.deviceType), row("Marca", order.deviceBrand), row("Modelo", order.deviceModel || order.device), row("Número de série / IMEI", order.serial), row(...serviceOrderPasswordDetails(order)), row("Estado de conservação", order.condition), row("Acessórios inclusos", order.accessories)]),
    section("Diagnóstico", [row("Defeito relatado", order.issue), row("Laudo técnico", order.diagnosis)]),
    section("Laudo de hardware", [row("Recebido em", hardwareCreatedAt), row("Aparelho", order.hardwareDiagnostics?.device?.model || order.hardwareDiagnostics?.device?.brand || "—"), row("Resumo", order.hardwareDiagnostics ? `${hardwareSummary.approved || 0} aprovados · ${hardwareSummary.failed || 0} reprovados · ${hardwareSummary.unsupported || 0} não suportados · ${hardwareSummary.pending || 0} pendentes` : "Aguardando envio do cliente"), ...hardwareRows]),
    section("Valores e execução", [row("Mão de obra", money(order.labor || 0)), row("Peças / componentes", order.parts), row("Total de peças", money(order.partsTotal || 0)), row("Total do orçamento", money(order.estimate || 0)), row("Pagamento combinado", order.payment), row("Garantia", Number(order.warrantyDays) === 90 ? "3 meses (90 dias)" : "Sem garantia"), ...(Number(order.warrantyDays) === 90 ? [row("Cobertura da garantia", "Defeitos relacionados ao serviço realizado e às peças substituídas pela loja."), row("Validade da garantia", "Contada a partir da entrega. Apresentar esta OS. Não cobre mau uso, quedas, impactos, líquidos, alterações, reparo por terceiros, quebra física ou danos posteriores.")] : [row("Cobertura da garantia", "Sem cobertura para defeitos posteriores ao serviço realizado.")])]),
    section("Termos e assinaturas", [row("Autorização de diagnóstico", order.authorized ? "Aceita" : "Não registrada"), row("Termo de equipamento abandonado (90 dias)", order.abandonedTermsAccepted ? "Aceito" : "Não registrado"), row("Responsabilidade sobre dados / backup", order.dataTermsAccepted ? "Aceito" : "Não registrado"), row("Assinatura do cliente", order.customerSignature), row("Assinatura do técnico", order.technicianSignature)]),
  ].join("");
  document.querySelector("#service-order-details-modal .modal-heading").after(hardwareShareSection);
  document.getElementById("download-service-order-details").dataset.downloadServiceOrder = order.id;
  document.getElementById("print-service-order-details").dataset.printServiceOrder = order.id;
  document.getElementById("share-service-order-details").dataset.shareServiceOrder = order.id;
  document.getElementById("service-order-details-modal").showModal();
}
function serviceOrderDocument(order) {
  const number = `OS-${String(order.number).padStart(4, "0")}`;
  const value = (text) => escapeHTML(String(text || "—")).replace(/\r?\n/g, "<br>");
  const row = (label, text) => `<div class="row"><span>${escapeHTML(label)}</span><strong>${value(text)}</strong></div>`;
  const section = (title, rows) => `<section><h2>${escapeHTML(title)}</h2>${rows.join("")}</section>`;
  const openedAt = order.openedAt
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.openedAt))
    : formatDate(order.createdAt);
  const sections = [
    section("Identificação", [row("Abertura", openedAt), row("Previsão de entrega", order.dueDate ? formatDate(order.dueDate) : "—"), row("Status", order.status)]),
    section("Cliente", [row("Nome / razão social", order.customerName), row("CPF / CNPJ", order.customerDocument), row("Telefone principal", order.customerPhone), row("Telefone para recado / WhatsApp", order.customerSecondaryPhone), row("E-mail", order.customerEmail), row("Endereço", order.customerAddress)]),
    section("Equipamento", [row("Tipo", order.deviceType), row("Marca", order.deviceBrand), row("Modelo", order.deviceModel || order.device), row("Número de série / IMEI", order.serial), row(...serviceOrderPasswordDetails(order)), row("Estado de conservação", order.condition), row("Acessórios inclusos", order.accessories)]),
    section("Diagnóstico", [row("Defeito relatado", order.issue), row("Laudo técnico", order.diagnosis)]),
    section("Laudo de hardware", [row("Aparelho", order.hardwareDiagnostics?.device?.model || order.hardwareDiagnostics?.device?.brand || "—"), row("Resumo", order.hardwareDiagnostics ? `${order.hardwareDiagnostics.summary?.approved || 0} aprovados · ${order.hardwareDiagnostics.summary?.failed || 0} reprovados · ${order.hardwareDiagnostics.summary?.pending || 0} pendentes` : "Aguardando envio do cliente")]),
    section("Valores e execução", [row("Mão de obra", money(order.labor || 0)), row("Peças / componentes", order.parts), row("Total de peças", money(order.partsTotal || 0)), row("Total do orçamento", money(order.estimate || 0)), row("Pagamento combinado", order.payment), row("Garantia", Number(order.warrantyDays) === 90 ? "3 meses (90 dias)" : "Sem garantia"), ...(Number(order.warrantyDays) === 90 ? [row("Cobertura da garantia", "Defeitos relacionados ao serviço realizado e às peças substituídas pela loja."), row("Validade da garantia", "Contada a partir da entrega. Apresentar esta OS. Não cobre mau uso, quedas, impactos, líquidos, alterações, reparo por terceiros, quebra física ou danos posteriores.")] : [row("Cobertura da garantia", "Sem cobertura para defeitos posteriores ao serviço realizado.")])]),
    section("Termos e assinaturas", [
      row("Autorização de diagnóstico", order.authorized ? "Aceita" : "Não registrada"),
      row("Termo de equipamento abandonado (90 dias)", order.abandonedTermsAccepted ? "Aceito" : "Não registrado"),
      row("Responsabilidade sobre dados / backup", order.dataTermsAccepted ? "Aceita" : "Não registrada"),
      row("Assinatura do cliente", order.customerSignature),
      row("Assinatura do técnico", order.technicianSignature),
    ]),
  ];
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${number} - Ordem de serviço</title><style>
    @page{size:A4;margin:16mm}*{box-sizing:border-box}body{margin:0;color:#172033;font:12px Arial,sans-serif;line-height:1.5}header{padding-bottom:14px;border-bottom:2px solid #087eff}header h1{margin:0;color:#0758d1;font-size:22px}header p{margin:4px 0 0;color:#526174}section{margin-top:16px;break-inside:avoid}section h2{margin:0 0 7px;padding-bottom:5px;border-bottom:1px solid #cbd5e1;color:#0758d1;font-size:14px}.row{display:grid;grid-template-columns:190px 1fr;gap:12px;padding:4px 0;border-bottom:1px solid #edf0f4}.row span{color:#526174}.row strong{font-weight:600;overflow-wrap:anywhere}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
    </style></head><body><header><h1>Ordem de serviço ${number}</h1><p>${value(order.status || "Status não informado")} · Zoom tech - Assistência técnica</p></header>${sections.join("")}</body></html>`;
}
function serviceOrderPdfText(value) {
  const winAnsiSpecials = {
    "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86,
    "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c,
    "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95,
    "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b,
    "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
  };
  return Array.from(String(value ?? ""), (character) => {
    const code = winAnsiSpecials[character] ?? character.codePointAt(0);
    return (code > 0xff ? 0x3f : code).toString(16).padStart(2, "0");
  }).join("").toUpperCase();
}
function serviceOrderPdf(order) {
  const number = `OS-${String(order.number).padStart(4, "0")}`;
  const openedAt = order.openedAt
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.openedAt))
    : formatDate(order.createdAt);
  const sections = [
    ["Identificação", [["Abertura", openedAt], ["Previsão de entrega", order.dueDate ? formatDate(order.dueDate) : "—"], ["Status", order.status]]],
    ["Cliente", [["Nome / razão social", order.customerName], ["CPF / CNPJ", order.customerDocument], ["Telefone principal", order.customerPhone], ["Telefone para recado / WhatsApp", order.customerSecondaryPhone], ["E-mail", order.customerEmail], ["Endereço", order.customerAddress]]],
    ["Equipamento", [["Tipo", order.deviceType], ["Marca", order.deviceBrand], ["Modelo", order.deviceModel || order.device], ["Número de série / IMEI", order.serial], serviceOrderPasswordDetails(order), ["Estado de conservação", order.condition], ["Acessórios inclusos", order.accessories]]],
    ["Diagnóstico", [["Defeito relatado", order.issue], ["Laudo técnico", order.diagnosis], ["Laudo de hardware", order.hardwareDiagnostics ? `${order.hardwareDiagnostics.summary?.approved || 0} aprovados; ${order.hardwareDiagnostics.summary?.failed || 0} reprovados; ${order.hardwareDiagnostics.summary?.pending || 0} pendentes` : "Não recebido"]]],
    ["Valores e execução", [["Mão de obra", money(order.labor || 0)], ["Peças / componentes", order.parts], ["Total de peças", money(order.partsTotal || 0)], ["Total do orçamento", money(order.estimate || 0)], ["Pagamento combinado", order.payment], ["Garantia", Number(order.warrantyDays) === 90 ? "3 meses (90 dias)" : "Sem garantia"], ...(Number(order.warrantyDays) === 90 ? [["Cobertura da garantia", "Defeitos relacionados ao serviço realizado e às peças substituídas pela loja."], ["Validade da garantia", "Contada a partir da entrega. Apresentar esta OS. Não cobre mau uso, quedas, impactos, líquidos, alterações, reparo por terceiros, quebra física ou danos posteriores."]] : [["Cobertura da garantia", "Sem cobertura para defeitos posteriores ao serviço realizado."]])]],
    ["Termos e assinaturas", [
      ["Autorização de diagnóstico", order.authorized ? "Aceita" : "Não registrada"],
      ["Termo de equipamento abandonado (90 dias)", order.abandonedTermsAccepted ? "Aceito" : "Não registrado"],
      ["Responsabilidade sobre dados / backup", order.dataTermsAccepted ? "Aceita" : "Não registrada"],
      ["Assinatura do cliente", order.customerSignature],
      ["Assinatura do técnico", order.technicianSignature],
    ]],
  ];
  const pages = [];
  let commands;
  let y;
  const drawText = (text, x, baseline, font, size, color) => {
    commands.push(`${color} rg BT /${font} ${size} Tf 1 0 0 1 ${x} ${baseline} Tm <${serviceOrderPdfText(text)}> Tj ET`);
  };
  const beginPage = (continued) => {
    commands = [];
    pages.push(commands);
    drawText(continued ? `Ordem de serviço ${number} (continuação)` : `Ordem de serviço ${number}`, 48, 790, "F2", 18, "0.02 0.22 0.42");
    drawText(`${order.status || "Status não informado"} - Zoom tech - Assistência técnica`, 48, 772, "F1", 9, "0.30 0.38 0.48");
    commands.push("0.03 0.50 0.90 RG 1.5 w 48 758 m 547 758 l S");
    y = 740;
  };
  const ensureSpace = (height) => {
    if (y - height < 55) beginPage(true);
  };
  const wrap = (text, limit) => {
    const lines = [];
    for (const paragraph of String(text || "—").split(/\r?\n/)) {
      const words = paragraph.split(/\s+/);
      let line = "";
      for (const word of words) {
        if (word.length > limit) {
          if (line) lines.push(line);
          line = "";
          for (let index = 0; index < word.length; index += limit) lines.push(word.slice(index, index + limit));
          continue;
        }
        if (line && `${line} ${word}`.length > limit) {
          lines.push(line);
          line = word;
        } else {
          line = line ? `${line} ${word}` : word;
        }
      }
      if (line) lines.push(line);
    }
    return lines.length ? lines : ["—"];
  };
  beginPage(false);
  for (const [title, rows] of sections) {
    ensureSpace(28);
    drawText(title, 48, y, "F2", 11, "0.02 0.35 0.68");
    y -= 18;
    for (const [label, rawValue] of rows) {
      const labelLines = wrap(label, 27);
      const valueLines = wrap(rawValue, 64);
      const lineCount = Math.max(labelLines.length, valueLines.length);
      const rowHeight = lineCount * 12 + 5;
      ensureSpace(rowHeight);
      labelLines.forEach((line, index) => drawText(line, 50, y - index * 12, "F1", 8, "0.30 0.38 0.48"));
      valueLines.forEach((line, index) => drawText(line, 205, y - index * 12, "F1", 9, "0.09 0.13 0.20"));
      y -= rowHeight;
    }
    y -= 5;
  }
  pages.forEach((page, index) => {
    page.push(`0.30 0.38 0.48 rg BT /F1 8 Tf 1 0 0 1 485 30 Tm <${serviceOrderPdfText(`Página ${index + 1} de ${pages.length}`)}> Tj ET`);
  });
  const objects = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pages.map((_, index) => `${5 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  pages.forEach((page, index) => {
    const pageObject = 5 + index * 2;
    const streamObject = pageObject + 1;
    const stream = page.join("\n");
    objects[pageObject] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamObject} 0 R >>`;
    objects[streamObject] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 1; index < objects.length; index += 1) {
    offsets.push(pdf.length);
    pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const crossReferenceOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${crossReferenceOffset}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}
function downloadServiceOrder(id, showSuccess = true) {
  const order = state.serviceOrders.find((item) => item.id === id);
  if (!order) return toast("Não foi possível localizar esta ordem de serviço.", "error");
  try {
    const blob = serviceOrderPdf(order);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ordem-de-servico-${String(order.number).padStart(4, "0")}.pdf`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (showSuccess) toast("PDF da ordem de serviço baixado.");
  } catch (error) {
    console.error("Não foi possível baixar a ordem de serviço:", error);
    toast("Não foi possível baixar a ordem de serviço.", "error");
  }
}
function printServiceOrder(id) {
  const order = state.serviceOrders.find((item) => item.id === id);
  if (!order) return toast("Não foi possível localizar esta ordem de serviço.", "error");
  const printWindow = window.open("", "_blank");
  if (!printWindow) return toast("O navegador bloqueou a janela de impressão. Permita pop-ups e tente novamente.", "error");
  try {
    printWindow.document.open();
    printWindow.document.write(serviceOrderDocument(order));
    printWindow.document.close();
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 300);
  } catch (error) {
    printWindow.close();
    console.error("Não foi possível preparar a impressão da ordem de serviço:", error);
    toast("Não foi possível preparar a impressão da ordem de serviço.", "error");
  }
}
async function shareServiceOrder(id) {
  const order = state.serviceOrders.find((item) => item.id === id);
  if (!order) return toast("Não foi possível localizar esta ordem de serviço.", "error");
  const contactPhone = order.customerSecondaryPhone || order.customerPhone || order.phone || "";
  const phoneDigits = String(contactPhone).replace(/\D/g, "");
  const nationalPhone = /^55\d{10,11}$/.test(phoneDigits) ? phoneDigits.slice(2) : phoneDigits;
  const whatsappPhone = /^\d{10,11}$/.test(nationalPhone) ? `55${nationalPhone}` : "";
  await shareReceiptOnWhatsApp(serviceOrderReceipt(order), whatsappPhone);
}
function openCustomerModal(id = "") {
  const customer = state.customers.find((item) => item.id === id);
  customerCepRequestId += 1;
  document.getElementById("customer-form").reset();
  document.getElementById("customer-id").value = customer?.id || "";
  document.getElementById("customer-modal-title").textContent = customer ? "Editar cliente" : "Novo cliente";
  document.getElementById("customer-name").value = customer?.name || "";
  document.getElementById("customer-email").value = customer?.email || "";
  document.getElementById("customer-phone").value = formatPhone(customer?.phone);
  document.getElementById("customer-zip-code").value = customer?.zipCode || "";
  document.getElementById("customer-street").value = customer?.street || customer?.address || "";
  document.getElementById("customer-address-number").value = customer?.addressNumber || "";
  document.getElementById("customer-complement").value = customer?.complement || "";
  document.getElementById("customer-neighborhood").value = customer?.neighborhood || "";
  document.getElementById("customer-city").value = customer?.city || "";
  document.getElementById("customer-state").value = customer?.state || "";
  document.getElementById("customer-cep-status").textContent = "";
  const cpfInput = document.getElementById("customer-document");
  cpfInput.value = formatCpf(customer?.document || "");
  validateCustomerCpf(cpfInput);
  document.getElementById("customer-modal").showModal();
}
function validateCustomerCpf(input) {
  const digits = input.value.replace(/\D/g, "");
  const message = !digits
    ? ""
    : isValidCpf(digits)
      ? ""
      : digits.length === 11
        ? "Informe um CPF válido."
        : "O CPF deve conter 11 números.";
  input.setCustomValidity(message);
  return !message;
}
async function lookupCustomerCep(value) {
  const requestId = ++customerCepRequestId;
  const digits = value.replace(/\D/g, "");
  const status = document.getElementById("customer-cep-status");
  if (digits.length !== 8) {
    status.textContent = "";
    return;
  }
  status.textContent = "Consultando CEP...";
  try {
    const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    if (!response.ok) throw new Error(`Consulta de CEP retornou HTTP ${response.status}.`);
    const address = await response.json();
    if (requestId !== customerCepRequestId) return;
    if (address.erro) {
      status.textContent = "CEP não encontrado. Confira os números e tente novamente.";
      return;
    }
    document.getElementById("customer-zip-code").value = `${digits.slice(0, 5)}-${digits.slice(5)}`;
    document.getElementById("customer-street").value = address.logradouro || "";
    document.getElementById("customer-neighborhood").value = address.bairro || "";
    document.getElementById("customer-city").value = address.localidade || "";
    document.getElementById("customer-state").value = address.uf || "";
    status.textContent = "Endereço localizado. Preencha o número do imóvel.";
  } catch (error) {
    if (requestId !== customerCepRequestId) return;
    console.error("Não foi possível consultar o CEP:", error);
    status.textContent = "Não foi possível consultar o CEP. Verifique sua conexão ou preencha o endereço manualmente.";
  }
}
function saveCustomer(event) {
  event.preventDefault();
  const cpfInput = document.getElementById("customer-document");
  if (!validateCustomerCpf(cpfInput)) {
    cpfInput.reportValidity();
    return;
  }
  const id = document.getElementById("customer-id").value;
  const email = document.getElementById("customer-email").value.trim();
  if (email && state.customers.some((customer) => customer.email.toLocaleLowerCase("pt-BR") === email.toLocaleLowerCase("pt-BR") && customer.id !== id)) return toast("Já existe um cliente com este e-mail.", "error");
  const existing = state.customers.find((customer) => customer.id === id);
  const zipCode = document.getElementById("customer-zip-code").value.trim();
  const street = document.getElementById("customer-street").value.trim();
  const addressNumber = document.getElementById("customer-address-number").value.trim();
  const complement = document.getElementById("customer-complement").value.trim();
  const neighborhood = document.getElementById("customer-neighborhood").value.trim();
  const city = document.getElementById("customer-city").value.trim();
  const addressState = document.getElementById("customer-state").value.trim().toUpperCase();
  const address = [
    [street, addressNumber].filter(Boolean).join(", "),
    complement,
    neighborhood,
    [city, addressState].filter(Boolean).join(" - "),
    zipCode ? `CEP ${zipCode}` : "",
  ].filter(Boolean).join(", ");
  const item = { id: id || makeId(), name: document.getElementById("customer-name").value.trim(), email, phone: document.getElementById("customer-phone").value.trim(), address, zipCode, street, addressNumber, complement, neighborhood, city, state: addressState, document: document.getElementById("customer-document").value.trim(), createdAt: existing?.createdAt || dateKey(today) };
  if (existing) Object.assign(existing, item);
  else state.customers.unshift(item);
  salesCustomerOptionsSource = null;
  saveState();
  document.getElementById("customer-modal").close();
  renderCustomers();
  if (currentPage === "sales") renderSales();
  toast(existing ? "Cliente atualizado com sucesso." : "Cliente cadastrado com sucesso.");
}
function selectedReportSales() {
  const period = document.getElementById("report-period").value;
  return period === "all" ? [...state.sales] : salesInRange(state.sales, period === "today" ? 1 : Number(period));
}
function renderReports() {
  const sales = selectedReportSales().sort((a, b) => saleDate(b) - saleDate(a));
  const total = sales.reduce((sum, sale) => sum + sale.total, 0);
  const itemTotals = new Map();
  for (const sale of sales) for (const item of sale.items) {
    const current = itemTotals.get(item.productId) || { name: item.name, quantity: 0, total: 0 };
    current.quantity += item.quantity;
    current.total += item.price * item.quantity;
    itemTotals.set(item.productId, current);
  }
  const rangeLabel = { today: "Hoje", "7": "Últimos 7 dias", "30": "Últimos 30 dias", all: "Todo o período" }[document.getElementById("report-period").value];
  document.getElementById("report-period-note").textContent = `${rangeLabel} · ${sales.length} ${sales.length === 1 ? "venda" : "vendas"}`;
  document.getElementById("report-revenue").textContent = money(total);
  document.getElementById("report-orders").textContent = String(sales.length);
  document.getElementById("report-average").textContent = money(sales.length ? total / sales.length : 0);
  document.getElementById("report-sales-count").textContent = `${sales.length} pedidos`;
  document.getElementById("report-sales-caption").textContent = `Vendas concluídas · ${rangeLabel.toLocaleLowerCase("pt-BR")}`;
  document.getElementById("report-sales-body").innerHTML = sales.length ? sales.map((sale) => `<tr data-view-sale="${escapeHTML(sale.id)}" tabindex="0" role="button" aria-label="Ver detalhes da venda ${escapeHTML(sale.number)}"><td><strong>#${sale.number}</strong></td><td>${escapeHTML(sale.customerName)}</td><td>${escapeHTML(formatDate(dateKey(saleDate(sale))))}</td><td>${sale.items.reduce((sum, item) => sum + item.quantity, 0)}</td><td>${escapeHTML(sale.payment)}</td><td><strong>${money(sale.total)}</strong></td></tr>`).join("") : `<tr><td colspan="6"><div class="empty-state"><strong>Nenhuma venda neste período</strong>As vendas concluídas aparecerão aqui.</div></td></tr>`;
  document.getElementById("report-payments").innerHTML = PAYMENT_METHODS.map((method, index) => {
    const amount = sales.filter((sale) => sale.payment === method).reduce((sum, sale) => sum + sale.total, 0);
    return amount ? `<div class="report-payment-row"><i class="payment-dot" style="background:${COLORS[index]}"></i><span>${escapeHTML(method)}</span><strong>${money(amount)}</strong><small>${total ? Math.round(amount / total * 100) : 0}%</small></div>` : "";
  }).join("") || `<div class="empty-state">Sem dados de pagamento neste período.</div>`;
  const top = [...itemTotals.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  document.getElementById("top-products").innerHTML = top.length ? top.map((item, index) => `<div class="top-product-row"><span class="top-product-rank">${String(index + 1).padStart(2, "0")}</span><span class="top-product-name"><strong>${escapeHTML(item.name)}</strong><small>${item.quantity} ${item.quantity === 1 ? "unidade vendida" : "unidades vendidas"}</small></span><span class="top-product-amount">${money(item.total)}</span></div>`).join("") : `<div class="empty-state">Sem produtos vendidos neste período.</div>`;
}
function openSaleDetails(saleId) {
  const sale = state.sales.find((item) => String(item.id) === saleId);
  if (!sale) return toast("Não foi possível localizar esta venda.", "error");
  const customer = state.customers.find((item) => item.id === sale.customerId);
  const date = saleDate(sale);
  const dateLabel = Number.isNaN(date.getTime()) ? "Não informado" : new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric" }).format(date);
  const timeLabel = Number.isNaN(date.getTime()) ? "Não informado" : new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(date);
  const subtotal = Number.isFinite(Number(sale.subtotal)) ? Number(sale.subtotal) : sale.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = Number(sale.discount) || 0;
  const received = Number.isFinite(Number(sale.receivedAmount)) ? Number(sale.receivedAmount) : sale.total;
  const address = customerFullAddress(customer);
  const detail = (label, value) => `<div class="sale-detail-field"><span>${label}</span><strong>${escapeHTML(value || "Não informado")}</strong></div>`;
  document.getElementById("sale-details-title").textContent = `Detalhes da venda #${sale.number}`;
  document.getElementById("sale-details-content").innerHTML = `
    <div class="sale-detail-overview">
      <div class="sale-detail-highlight"><span>Número da venda</span><strong>#${escapeHTML(sale.number)}</strong></div>
      <div class="sale-detail-highlight"><span>Data e hora</span><strong>${escapeHTML(dateLabel)} · ${escapeHTML(timeLabel)}</strong></div>
      <div class="sale-detail-highlight"><span>Vendedor</span><strong>${escapeHTML(sale.sellerName || "Não informado")}</strong></div>
      <div class="sale-detail-highlight"><span>Status</span><strong><span class="status-pill status-success">Concluída</span></strong></div>
    </div>
    <section class="sale-detail-section">
      <h3>Cliente</h3>
      <div class="sale-detail-fields">
        ${detail("Nome", sale.customerName)}
        ${detail("Telefone", customer?.phone)}
        ${detail("CPF", customer?.document)}
        ${detail("E-mail", customer?.email)}
        ${detail("Endereço", address)}
      </div>
    </section>
    <section class="sale-detail-section">
      <h3>Produtos vendidos</h3>
      <div class="sale-detail-table-wrap"><table class="sale-detail-table">
        <thead><tr><th>Produto</th><th>Quantidade</th><th>Valor unitário</th><th>Valor total</th></tr></thead>
        <tbody>${sale.items.map((item) => `<tr><td>${escapeHTML(item.name)}</td><td>${escapeHTML(item.quantity)}</td><td>${money(item.price)}</td><td>${money(item.price * item.quantity)}</td></tr>`).join("")}</tbody>
      </table></div>
    </section>
    <div class="sale-detail-totals">
      <div><span>Subtotal</span><strong>${money(subtotal)}</strong></div>
      <div><span>Desconto</span><strong>${money(discount)}</strong></div>
      <div><span>Garantia</span><strong>${Number(sale.warrantyDays) === 90 ? "3 meses (90 dias)" : "Sem garantia"}</strong></div>
      <div class="sale-detail-total"><span>Total da venda</span><strong>${money(sale.total)}</strong></div>
    </div>
    <section class="sale-detail-section">
      <h3>Informações do pagamento</h3>
      <div class="sale-detail-fields">
        ${detail("Forma de pagamento", sale.payment)}
        ${detail("Valor recebido", money(received))}
        ${detail("Troco", money(Math.max(0, received - sale.total)))}
      </div>
    </section>
    <section class="sale-detail-section sale-detail-history">
      <h3>Histórico da venda</h3>
      <p><span aria-hidden="true">✓</span><strong>Venda registrada e concluída</strong><time>${escapeHTML(dateLabel)} · ${escapeHTML(timeLabel)}</time></p>
    </section>`;
  document.getElementById("sale-details-modal").showModal();
}
function exportReport() {
  const sales = selectedReportSales().sort((a, b) => saleDate(a) - saleDate(b));
  if (!sales.length) return toast("Não há vendas neste período para exportar.", "error");
  const headers = ["Venda", "Data", "Cliente", "Pagamento", "Itens", "Subtotal", "Desconto", "Total"];
  const rows = sales.map((sale) => [sale.number, saleDate(sale).toLocaleString("pt-BR"), sale.customerName, sale.payment, sale.items.map((item) => `${item.quantity}x ${item.name}`).join(" | "), sale.subtotal.toFixed(2), sale.discount.toFixed(2), sale.total.toFixed(2)]);
  const csv = [headers, ...rows].map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  link.download = `relatorio-pdv-${dateKey(today)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}
function clearCurrentSale(resetCustomer = false) {
  cart = [];
  receivedAmount = null;
  document.getElementById("discount-input").value = "0";
  if (resetCustomer) document.getElementById("sale-customer").value = "";
  document.getElementById("payment-method").value = "Dinheiro";
  document.querySelectorAll("[data-sale-payment]").forEach((button) => button.classList.toggle("active", button.dataset.salePayment === "Dinheiro"));
  renderSales();
}
function openManualSaleItemModal() {
  document.getElementById("manual-sale-item-form").reset();
  document.getElementById("manual-sale-item-quantity").value = "1";
  document.getElementById("manual-sale-item-modal").showModal();
}
function addManualSaleItem(event) {
  event.preventDefault();
  const name = document.getElementById("manual-sale-item-name").value.trim();
  const price = parseMoney(document.getElementById("manual-sale-item-price").value);
  const quantity = Number(document.getElementById("manual-sale-item-quantity").value);
  if (!name || !Number.isFinite(price) || price <= 0 || !Number.isInteger(quantity) || quantity < 1) {
    return toast("Informe a descrição, um valor maior que zero e uma quantidade válida.", "error");
  }
  const id = makeId();
  cart.push({ productId: id, id, name, category: "Item avulso", sku: "Avulso", price, quantity, isCustom: true });
  document.getElementById("manual-sale-item-modal").close();
  renderCart();
}
function recordServiceOrderSale(order) {
  if (state.sales.some((sale) => sale.serviceOrderId === order.id)) return false;
  const total = Number(order.estimate);
  if (!Number.isFinite(total) || total < 0) throw new Error(`O valor da ordem OS-${String(order.number).padStart(4, "0")} é inválido para registrar a venda.`);
  const saleDateValue = order.deliveredAt || order.openedAt || `${order.createdAt}T12:00:00`;
  const date = new Date(saleDateValue);
  if (Number.isNaN(date.getTime())) throw new Error(`A data da ordem OS-${String(order.number).padStart(4, "0")} é inválida para registrar a venda.`);
  const name = `OS-${String(order.number).padStart(4, "0")} · ${order.device || "Serviço técnico"}`;
  state.sales.unshift({
    id: makeId(),
    number: state.nextSaleNumber++,
    serviceOrderId: order.id,
    customerId: order.customerId || null,
    customerName: order.customerName || "Consumidor final",
    date: date.toISOString(),
    payment: PAYMENT_METHODS.includes(order.payment) ? order.payment : "A combinar",
    subtotal: total,
    discount: 0,
    total,
    sellerName: currentUserFirstName || "Usuário",
    items: [{ productId: `service-order-${order.id}`, name, quantity: 1, price: total }],
  });
  return true;
}
document.addEventListener("click", (event) => {
  const saleRow = event.target.closest("tr[data-view-sale]");
  if (saleRow) {
    openSaleDetails(saleRow.dataset.viewSale);
    return;
  }
  const target = event.target.closest("button");
  if (!target) {
    if (!event.target.closest(".sales-searchbar")) document.getElementById("product-suggestions").hidden = true;
    return;
  }
  if (target.dataset.page) setPage(target.dataset.page);
  if (target.dataset.go) setPage(target.dataset.go);
  if (target.id === "pricing-config-button") openPricingSettings();
  if (target.id === "apply-pricing-price") openPricingRegistration();
  if (target.dataset.selectProduct) {
    selectedProductId = target.dataset.selectProduct;
    selectedQuantity = 1;
    document.getElementById("product-search").value = "";
    document.getElementById("product-suggestions").hidden = true;
    if (window.matchMedia("(max-width: 850px)").matches) addToCart(selectedProductId);
    renderSales();
  }
  if (target.dataset.salesCategory !== undefined) {
    selectedSalesCategory = target.dataset.salesCategory;
    renderSales();
  }
  if (target.dataset.addProduct) addToCart(target.dataset.addProduct);
  if (target.dataset.selectedQty) {
    const product = state.products.find((item) => item.id === selectedProductId);
    if (product) selectedQuantity = product.kind === "service" ? Math.max(1, selectedQuantity + Number(target.dataset.selectedQty)) : Math.min(product.stock, Math.max(1, selectedQuantity + Number(target.dataset.selectedQty)));
    renderSelectedProduct();
  }
  if (target.dataset.quantity) updateQuantity(target.dataset.id, Number(target.dataset.quantity));
  if (target.dataset.removeItem) { cart = cart.filter((item) => item.productId !== target.dataset.removeItem); renderCart(); }
  if (target.dataset.salePayment) {
    document.getElementById("payment-method").value = target.dataset.salePayment;
    receivedAmount = null;
    document.querySelectorAll("[data-sale-payment]").forEach((button) => button.classList.toggle("active", button === target));
    renderCart();
  }
  if (target.id === "search-product-button") {
    const query = document.getElementById("product-search").value;
    if (!query) {
      selectedProductId = null;
      renderSales();
      return;
    }
    const match = findProductMatches(query)[0];
    if (match) {
      selectedProductId = match.id;
      selectedQuantity = 1;
      document.getElementById("product-search").value = "";
      renderSales();
    } else toast("Nenhum produto encontrado.", "error");
  }
  if (target.id === "add-customer-shortcut") openCustomerModal();
  if (target.id === "add-manual-sale-item") openManualSaleItemModal();
  if (target.id === "new-sale-button-inline") clearCurrentSale(true);
  if (target.id === "cancel-sale-button") {
    if (!cart.length || confirm("Cancelar esta venda e limpar os itens selecionados?")) {
      clearCurrentSale(true);
      toast("Venda cancelada.");
    }
  }
  if (target.dataset.editProduct) openProductModal(target.dataset.editProduct);
  if (target.dataset.deleteProduct) {
    const product = state.products.find((item) => item.id === target.dataset.deleteProduct);
    if (product && confirm(`Excluir "${product.name}" do estoque? O histórico de vendas será preservado.`)) {
      state.products = state.products.filter((item) => item.id !== product.id);
      cart = cart.filter((item) => item.productId !== product.id);
      saveState(); renderProducts(); renderCart(); toast("Produto excluído.");
    }
  }
  if (target.dataset.editCustomer) openCustomerModal(target.dataset.editCustomer);
  if (target.dataset.deleteCustomer) {
    const customer = state.customers.find((item) => item.id === target.dataset.deleteCustomer);
    if (customer && confirm(`Excluir o cadastro de "${customer.name}"? O histórico das vendas será preservado.`)) {
      state.customers = state.customers.filter((item) => item.id !== customer.id);
      salesCustomerOptionsSource = null;
      saveState(); renderCustomers();
      if (currentPage === "sales") renderSales();
      toast("Cliente excluído.");
    }
  }
  if (target.id === "add-service-order-button") openServiceOrderModal();
  if (target.dataset.viewServiceOrder) openServiceOrderDetails(target.dataset.viewServiceOrder);
  if (target.dataset.downloadServiceOrder) downloadServiceOrder(target.dataset.downloadServiceOrder);
  if (target.dataset.printServiceOrder) printServiceOrder(target.dataset.printServiceOrder);
  if (target.dataset.shareServiceOrder) void shareServiceOrder(target.dataset.shareServiceOrder);
  if (target.id === "phone-deal-new") openPhoneDealForm();
  if (target.id === "phone-deal-cancel" || target.id === "phone-deal-cancel-bottom") document.getElementById("phone-deal-form-panel").hidden = true;
  if (target.dataset.viewPhoneDeal) openPhoneDealDocument(target.dataset.viewPhoneDeal);
  if (target.dataset.printPhoneDeal) printPhoneDealDocument(target.dataset.printPhoneDeal);
  if (target.dataset.sharePhoneDeal) void sharePhoneDeal(target.dataset.sharePhoneDeal);
  if (target.dataset.deletePhoneDeal) deletePhoneDeal(target.dataset.deletePhoneDeal);
  if (target.dataset.close) document.getElementById(target.dataset.close).close();
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const saleRow = event.target.closest("tr[data-view-sale]");
  if (!saleRow) return;
  event.preventDefault();
  openSaleDetails(saleRow.dataset.viewSale);
});

document.getElementById("phone-deal-form").addEventListener("submit", savePhoneDeal);
document.getElementById("phone-deal-customer").addEventListener("change", (event) => {
  const customer = (state.customers || []).find((item) => item.id === event.target.value);
  fillPhoneDealCustomer(customer);
});
document.querySelectorAll('#phone-deal-form input[name="dealDirection"]').forEach((input) => input.addEventListener("change", updatePhoneDealCustomerRole));
document.getElementById("phone-deal-contact-cpf").addEventListener("input", (event) => { event.target.value = formatCpf(event.target.value); });
document.getElementById("phone-deal-contact-phone").addEventListener("input", formatPhoneInput);
document.querySelectorAll('#phone-deal-form input:not([type="file"]):not([type="date"]):not([type="radio"]):not(.phone-deal-currency)').forEach((input) => {
  if (["contactCpf", "contactPhone", "batteryHealth"].includes(input.name)) return;
  addTitleCaseBehavior(input);
});
document.getElementById("phone-deal-form").elements.batteryHealth.addEventListener("input", (event) => { event.target.value = formatPercent(event.target.value); });
addTitleCaseBehavior(document.querySelector('#phone-deal-form textarea[name="notes"]'));
[
  "register-name", "product-name", "product-category", "manual-sale-item-name",
  "customer-name", "customer-street", "customer-address-number", "customer-complement", "customer-neighborhood", "customer-city",
  "service-order-customer-name", "service-order-address", "service-order-device-brand", "service-order-device-model",
  "service-order-condition", "service-order-accessories", "service-order-issue", "service-order-diagnosis",
  "service-order-parts", "service-order-signature-technician", "service-order-signature-customer",
].forEach((id) => {
  const input = document.getElementById(id);
  if (input) addTitleCaseBehavior(input);
});
document.querySelectorAll(".phone-deal-currency").forEach((input) => input.addEventListener("input", (event) => { event.target.value = formatRealInput(event.target.value); }));
document.getElementById("phone-deal-search").addEventListener("input", renderPhoneDeals);
document.getElementById("phone-deal-filter").addEventListener("change", renderPhoneDeals);
document.getElementById("phone-deal-photos").addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const current = document.querySelectorAll("#phone-deal-photo-preview img").length;
  const files = [...input.files].slice(0, Math.max(0, 4-current));
  if (input.files.length > files.length) toast("É possível adicionar até 4 fotos por aparelho.", "error");
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    try {
      const src = await readPhoneDealPhoto(file);
      const wrapper = document.createElement("div");
      wrapper.className = "phone-deal-photo-thumb";
      const image = document.createElement("img");
      image.src = src;
      image.alt = "Foto do aparelho";
      const remove = document.createElement("button");
      remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label", "Remover foto");
      remove.addEventListener("click", () => wrapper.remove());
      wrapper.append(image, remove);
      document.getElementById("phone-deal-photo-preview").append(wrapper);
    } catch (error) { toast(error.message || "Falha ao adicionar foto.", "error"); }
  }
  input.value = "";
});
document.getElementById("product-search").addEventListener("input", () => {
  const input = document.getElementById("product-search");
  const matches = findProductMatches(input.value);
  selectedProductId = normalizeSearchText(input.value) ? matches[0]?.id || null : null;
  selectedQuantity = 1;
  renderSales(matches, false);
});
document.getElementById("product-search").addEventListener("focus", renderSales);
document.getElementById("product-search").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    const first = document.querySelector("[data-select-product]");
    if (first) first.click();
    else document.getElementById("search-product-button").click();
  }
  if (event.key === "Escape") document.getElementById("product-suggestions").hidden = true;
});
document.getElementById("inventory-search").addEventListener("input", renderProducts);
document.getElementById("inventory-filter").addEventListener("change", renderProducts);
document.getElementById("pricing-kind").addEventListener("change", () => {
  const laborInput = document.getElementById("pricing-labor-cost");
  const defaultLabor = pricingSettings().defaultServiceLaborCost;
  if (document.getElementById("pricing-kind").value === "service" && !laborInput.value.trim() && defaultLabor !== null) {
    laborInput.value = money(defaultLabor);
  }
  updatePricingCalculator();
});
document.getElementById("pricing-target-margin").addEventListener("input", updatePricingCalculator);
document.getElementById("pricing-settings-form").addEventListener("submit", savePricingSettings);
document.getElementById("film-compatibility-form").addEventListener("submit", (event) => {
  event.preventDefault();
  renderFilmCompatibility(true);
});
document.getElementById("film-compatibility-search").addEventListener("input", () => renderFilmCompatibility());
document.getElementById("film-compatibility-search").addEventListener("keydown", (event) => {
  if (event.key === "Escape") document.getElementById("film-compatibility-suggestions").hidden = true;
});
document.getElementById("film-compatibility-brand").addEventListener("change", () => renderFilmCompatibility());
document.getElementById("film-compatibility-suggestions").addEventListener("click", handleFilmCompatibilitySuggestionClick);
document.getElementById("film-compatibility-results").addEventListener("click", (event) => {
  const showMore = event.target.closest("[data-film-show-more]");
  if (showMore) {
    const grid = document.querySelector(".film-compatibility-model-grid");
    const expanded = grid.classList.toggle("expanded");
    showMore.innerHTML = expanded ? `Mostrar menos <span aria-hidden="true">↑</span>` : `Ver todos os ${showMore.dataset.filmShowMore} modelos <span aria-hidden="true">→</span>`;
    return;
  }
  const retryDetails = event.target.closest("[data-film-retry-id]");
  if (retryDetails) {
    loadQueVidrioDetails(retryDetails.dataset.filmRetryId);
  }
});
document.getElementById("film-compatibility-recent-list").addEventListener("click", handleFilmCompatibilityRecentClick);
document.getElementById("film-compatibility-see-all").addEventListener("click", () => {
  filmRecentSearchesExpanded = !filmRecentSearchesExpanded;
  renderFilmRecentSearches();
});
renderFilmRecentSearches();
document.getElementById("customer-search").addEventListener("input", renderCustomers);
document.querySelectorAll('input[type="tel"]').forEach((input) => input.addEventListener("input", formatPhoneInput));
document.getElementById("login-email").addEventListener("input", (event) => {
  const value = event.target.value.trim();
  // Não apague texto alfabético enquanto o usuário ainda está digitando o e-mail.
  if (value.includes("@") || /[A-Za-zÀ-ÿ]/.test(value)) return;
  if (!value) return;
  let digits = value.replace(/\D/g, "");
  // Aceita também telefone digitado com código do Brasil (+55).
  if (digits.startsWith("55") && digits.length >= 12) digits = digits.slice(2);
  digits = digits.slice(0, 11);
  event.target.value = digits.length === 11 && isValidCpf(digits)
    ? formatCpf(digits)
    : formatPhone(digits);
});
document.getElementById("customer-document").addEventListener("input", (event) => {
  event.target.value = formatCpf(event.target.value);
  validateCustomerCpf(event.target);
});
document.getElementById("customer-zip-code").addEventListener("input", (event) => {
  const digits = event.target.value.replace(/\D/g, "").slice(0, 8);
  event.target.value = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
  if (digits.length === 8) {
    void lookupCustomerCep(event.target.value);
  } else {
    customerCepRequestId += 1;
    document.getElementById("customer-cep-status").textContent = digits ? "Digite os 8 números do CEP." : "";
  }
});
document.getElementById("service-order-search").addEventListener("input", renderServiceOrders);
document.getElementById("service-order-filter").addEventListener("change", renderServiceOrders);
document.getElementById("service-order-customer").addEventListener("change", (event) => {
  const customer = state.customers.find((item) => item.id === event.target.value);
  fillServiceOrderCustomer(customer);
});
document.getElementById("service-order-customer-name").addEventListener("input", (event) => {
  const typedName = event.target.value;
  const name = typedName.trim().toLocaleLowerCase("pt-BR");
  const customer = state.customers.find((item) => item.name.trim().toLocaleLowerCase("pt-BR") === name);
  if (customer) {
    fillServiceOrderCustomer(customer);
  } else if (document.getElementById("service-order-customer").value) {
    fillServiceOrderCustomer(null);
    event.target.value = typedName;
  }
});
document.querySelectorAll(".service-order-amount").forEach((input) => input.addEventListener("input", updateServiceOrderTotal));
document.querySelectorAll("[data-money-input]").forEach((input) => {
  input.addEventListener("focus", (event) => {
    if (parseMoney(event.currentTarget.value) === 0) event.currentTarget.value = "";
    else event.currentTarget.select();
  });
  input.addEventListener("input", (event) => {
    event.currentTarget.value = event.currentTarget.value.replace(/[^\d.,]/g, "");
  });
  input.addEventListener("blur", (event) => {
    if (!event.currentTarget.value.trim() && parseMoney(event.currentTarget.defaultValue) === 0) {
      event.currentTarget.value = money(0);
      return;
    }
    const value = parseMoney(event.currentTarget.value);
    if (Number.isFinite(value)) event.currentTarget.value = money(value);
  });
});
document.getElementById("pricing-base-cost").addEventListener("input", updatePricingCalculator);
document.getElementById("pricing-labor-cost").addEventListener("input", updatePricingCalculator);
document.getElementById("service-orders-body").addEventListener("change", (event) => {
  const select = event.target.closest("[data-service-order-status]");
  if (!select) return;
  const order = state.serviceOrders.find((item) => item.id === select.dataset.serviceOrderStatus);
  if (!order || !SERVICE_ORDER_STATUSES.includes(select.value)) return toast("Não foi possível atualizar o status desta ordem.", "error");
  order.status = select.value;
  let saleCreated = false;
  if (order.status === "Entregue") {
    order.deliveredAt ||= new Date().toISOString();
    saleCreated = recordServiceOrderSale(order);
  }
  saveState();
  renderServiceOrders();
  if (saleCreated) {
    renderDashboard();
    renderReports();
    toast("Status atualizado e venda da ordem registrada.");
  } else toast("Status da ordem atualizado.");
});
document.getElementById("chart-period").addEventListener("change", renderChart);
document.getElementById("report-period").addEventListener("change", renderReports);
document.getElementById("discount-input").addEventListener("change", renderCart);
document.getElementById("payment-received").addEventListener("input", (event) => {
  const value = parseMoney(event.target.value);
  receivedAmount = Math.max(0, Number.isFinite(value) ? value : 0);
  renderCart();
});
document.getElementById("sale-customer").addEventListener("change", (event) => {
  const customer = state.customers.find((item) => item.id === event.target.value);
  document.getElementById("selected-customer-name").textContent = customer?.name || "CONSUMIDOR FINAL";
});
document.getElementById("checkout-button").addEventListener("click", finishSale);
document.querySelectorAll("[data-sale-warranty]").forEach((button) => {
  button.addEventListener("click", () => {
    saleWarrantyDays = Number(button.dataset.saleWarranty) === 90 ? 90 : 0;
    document.querySelectorAll("[data-sale-warranty]").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
  });
});
document.getElementById("pix-copy-button").addEventListener("click", async () => {
  const code = document.getElementById("pix-copy-code").value;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
  } catch (_) {
    document.getElementById("pix-copy-code").select();
    document.execCommand("copy");
  }
  toast("Código PIX copiado.");
});
document.getElementById("pix-cancel-button").addEventListener("click", cancelPixPayment);
document.getElementById("pix-modal-close").addEventListener("click", () => {
  if (document.getElementById("pix-approved-message").hidden) {
    cancelPixPayment();
  } else {
    document.getElementById("pix-payment-modal").close();
  }
});
document.getElementById("manual-sale-item-form").addEventListener("submit", addManualSaleItem);
document.getElementById("clear-cart").addEventListener("click", () => {
  cart = []; receivedAmount = null; saleWarrantyDays = 90; renderCart();
  document.querySelectorAll("[data-sale-warranty]").forEach((button) => {
    const active = button.dataset.saleWarranty === "90";
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
});
document.getElementById("new-sale-button").addEventListener("click", () => { document.getElementById("sale-modal").close(); setPage("sales"); });
document.getElementById("add-product-button").addEventListener("click", () => openProductModal());
document.getElementById("add-customer-button").addEventListener("click", () => openCustomerModal());
document.getElementById("sidebar-toggle").addEventListener("click", (event) => {
  const collapsed = document.querySelector(".app-shell").classList.toggle("sidebar-collapsed");
  event.currentTarget.setAttribute("aria-expanded", String(!collapsed));
  event.currentTarget.setAttribute("aria-label", collapsed ? "Expandir menu lateral" : "Recolher menu lateral");
  event.currentTarget.title = collapsed ? "Expandir menu lateral" : "Recolher menu lateral";
});
document.getElementById("product-form").addEventListener("submit", saveProduct);
document.getElementById("product-kind").addEventListener("change", updateProductKindFields);
document.getElementById("product-image-file").addEventListener("change", (event) => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) {
    productImagePromise = Promise.resolve();
    return;
  }
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
    input.value = "";
    productImagePromise = Promise.resolve();
    return toast("Selecione uma imagem JPG, PNG, WebP ou GIF.", "error");
  }
  if (file.size > 5 * 1024 * 1024) {
    input.value = "";
    productImagePromise = Promise.resolve();
    return toast("A foto deve ter no máximo 5 MB.", "error");
  }
  productImagePromise = resizeProductImage(file).then((image) => {
    if (input.files[0] !== file) return;
    document.getElementById("product-image-data").value = image;
    updateProductPhotoPreview();
  }).catch((error) => {
    console.error("Não foi possível processar a foto do produto:", error);
    if (input.files[0] === file) {
      input.value = "";
      toast(error.message || "Não foi possível processar a foto do produto.", "error");
    }
  });
});
document.getElementById("remove-product-photo").addEventListener("click", () => {
  document.getElementById("product-image-file").value = "";
  document.getElementById("product-image-data").value = "";
  productImagePromise = Promise.resolve();
  updateProductPhotoPreview();
});
document.getElementById("customer-form").addEventListener("submit", saveCustomer);
document.getElementById("service-order-form").addEventListener("submit", saveServiceOrder);
document.getElementById("service-order-password-type").addEventListener("change", () => {
  document.getElementById("service-order-password").value = "";
  clearServiceOrderPattern();
  updateServiceOrderPasswordFields();
});
document.getElementById("service-order-password").addEventListener("input", (event) => {
  if (document.getElementById("service-order-password-type").value === "numeric") {
    event.target.value = event.target.value.replace(/\D/g, "");
  }
});
document.getElementById("service-order-pattern-grid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-service-order-pattern-dot]");
  if (!button || button.disabled) return;
  const point = button.dataset.serviceOrderPatternDot;
  serviceOrderPattern.push(point);
  button.classList.add("selected");
  button.setAttribute("aria-pressed", "true");
  button.disabled = true;
  document.getElementById("service-order-pattern-status").textContent = `Padrão: ${serviceOrderPattern.join(" → ")}`;
});
document.getElementById("service-order-pattern-clear").addEventListener("click", clearServiceOrderPattern);
document.getElementById("export-report").addEventListener("click", exportReport);
document.getElementById("mobile-menu").addEventListener("click", () => document.getElementById("sidebar").classList.toggle("open"));
document.querySelectorAll(".notification-button").forEach((button) => button.addEventListener("click", () => toast("Nenhuma notificação nova.")));
document.querySelectorAll(".modal").forEach((dialog) => dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
}));
document.querySelectorAll(".hardware-test-button").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.classList.contains("passed")) {
      button.classList.remove("passed");
      button.classList.add("failed");
    } else if (button.classList.contains("failed")) {
      button.classList.remove("failed");
    } else {
      button.classList.add("passed");
    }
  });
});
document.querySelectorAll(".hardware-mode").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".hardware-mode").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const mode = button.dataset.hardwareMode;
    document.querySelectorAll(".hardware-test-button").forEach((test) => {
      test.hidden = mode !== "all"
        && !((mode === "passed" && test.classList.contains("passed"))
          || (mode === "failed" && test.classList.contains("failed"))
          || (mode === "untested" && !test.classList.contains("passed") && !test.classList.contains("failed")));
    });
  });
});
document.getElementById("hardware-reset").addEventListener("click", () => {
  document.querySelectorAll(".hardware-test-button").forEach((test) => test.classList.remove("passed", "failed"));
  document.querySelectorAll(".hardware-mode").forEach((item) => item.classList.toggle("active", item.dataset.hardwareMode === "all"));
  document.querySelectorAll(".hardware-test-button").forEach((test) => { test.hidden = false; });
  toast("Testes de hardware reiniciados.");
});
async function createHardwareDiagnosticLink(orderId) {
  const order = state.serviceOrders.find((item) => item.id === orderId);
  if (!order) throw new Error("Ordem de serviço não encontrada.");
  if (!supabaseClient) throw new Error("A plataforma não está conectada ao Supabase.");
  const { data, error } = await supabaseClient.functions.invoke("hardware-diagnostics", {
    body: { action: "create-session", order_id: order.id }
  });
  if (error) throw error;
  if (!data?.success || !data?.token) throw new Error(data?.error || "Não foi possível gerar a sessão.");
  const url = new URL("hardware-test.html", window.location.href);
  url.searchParams.set("test", data.token);
  document.getElementById("hardware-share-link").value = url.toString();
  const qrImage = document.getElementById("hardware-share-qr");
  const inlineQrImage = document.getElementById("service-order-hardware-qr");
  const inlineShare = document.getElementById("service-order-hardware-share");
  const inlineLink = document.getElementById("service-order-hardware-link");
  if (!inlineQrImage || !inlineShare || !inlineLink) {
    throw new Error("Não foi possível localizar a área do QR Code na ordem de serviço.");
  }
  inlineLink.value = url.toString();
  inlineShare.hidden = false;
  try {
    const qrDataUrl = await generateHardwareQrDataUrl(url.toString(), 260);
    qrImage.src = qrDataUrl;
    qrImage.hidden = false;
    inlineQrImage.src = qrDataUrl;
    inlineQrImage.hidden = false;
  } catch (qrError) {
    console.warn("Não foi possível gerar o QR Code localmente:", qrError);
    qrImage.hidden = true;
    inlineQrImage.hidden = true;
    toast("Link criado, mas o QR Code não foi gerado. Use o link exibido ou tente novamente.", "error");
    return;
  }
  toast(`Link seguro criado para OS-${String(order.number).padStart(4, "0")}. Válido por 24 horas.`);
}
async function generateHardwareQrDataUrl(text, size) {
  const QrCode = await loadQRCodeLibrary();
  if (typeof QrCode !== "function" || !QrCode.CorrectLevel) {
    throw new Error("Gerador de QR Code indisponível.");
  }
  const container = document.createElement("div");
  new QrCode(container, {
    text,
    width: size,
    height: size,
    correctLevel: QrCode.CorrectLevel.M,
  });
  const canvas = container.querySelector("canvas");
  if (!canvas) throw new Error("Não foi possível renderizar a imagem do QR Code.");
  return canvas.toDataURL("image/png");
}
document.getElementById("create-hardware-diagnostic").addEventListener("click", async () => {
  const orderId = document.getElementById("create-hardware-diagnostic").dataset.orderId;
  const button = document.getElementById("create-hardware-diagnostic");
  button.disabled = true;
  try { await createHardwareDiagnosticLink(orderId); }
  catch (error) { console.error(error); toast(error.message || "Falha ao gerar link de diagnóstico.", "error"); }
  finally { button.disabled = false; }
});
document.getElementById("hardware-share").addEventListener("click", () => {
  setPage("service-orders");
  toast("Abra a ordem desejada e clique em 'Gerar link de diagnóstico'.");
});
document.getElementById("hardware-copy-link").addEventListener("click", async () => {
  const input = document.getElementById("hardware-share-link");
  await navigator.clipboard.writeText(input.value);
  toast("Link copiado.");
});
document.getElementById("copy-service-order-hardware-link")?.addEventListener("click", async () => {
  const input = document.getElementById("service-order-hardware-link");
  if (!input?.value) return;
  await navigator.clipboard.writeText(input.value);
  toast("Link do teste copiado.");
});
document.getElementById("hardware-whatsapp").addEventListener("click", () => {
  const link = document.getElementById("hardware-share-link").value;
  window.open(`https://wa.me/?text=${encodeURIComponent(`Olá! Conclua o teste de hardware pelo celular neste link: ${link}`)}`, "_blank");
});
document.getElementById("hardware-open-complete").addEventListener("click", () => {
  setPage("service-orders");
  toast("Selecione uma ordem de serviço para iniciar o diagnóstico.");


});
function initializeClientHardwareTest() {
  if (!/hardware-test\.html$/i.test(window.location.pathname)
    && new URLSearchParams(window.location.search).get("hardware") !== "1") return false;
  document.getElementById("login-screen").hidden = true;
  document.querySelector(".app-shell").hidden = true;
  document.body.classList.add("public-tracking");
  document.getElementById("client-hardware-test").hidden = false;

  document.querySelectorAll("#client-hardware-grid .hardware-test-button").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.classList.contains("passed")) {
        button.classList.remove("passed");
        button.classList.add("failed");
      } else if (button.classList.contains("failed")) {
        button.classList.remove("failed");
      } else {
        button.classList.add("passed");
      }
    });
  });
  document.getElementById("client-hardware-submit").addEventListener("click", () => {
    const results = [...document.querySelectorAll("#client-hardware-grid .hardware-test-button")].map((button) => ({
      name: button.dataset.hardware,
      status: button.classList.contains("passed") ? "Aprovado" : button.classList.contains("failed") ? "Falha" : "Pendente",
    }));
    const pending = results.filter((item) => item.status === "Pendente").length;
    const summary = pending
      ? `Diagnóstico registrado: ${pending} teste(s) pendente(s).`
      : "Diagnóstico enviado com sucesso.";
    alert(summary);
  });
  return true;
}
async function loadWorkspace() {
  const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Não foi possível identificar o usuário autenticado.");
  const profileName = [user.user_metadata?.first_name, user.user_metadata?.given_name, user.user_metadata?.full_name, user.user_metadata?.name]
    .find((name) => typeof name === "string" && name.trim());
  const emailName = user.email?.split("@")[0].split(/[._+-]/)[0];
  const sellerName = (profileName || emailName || "Usuário").trim().split(/\s+/)[0];
  currentUserFirstName = sellerName;
  document.getElementById("seller-name").textContent = sellerName;
  updateGreeting();

  const { data: row, error } = await supabaseClient
    .from("pdv_data")
    .select("data,version")
    .eq("id", DATABASE_ROW_ID)
    .maybeSingle();
  if (error) throw error;

  if (row) {
    if (!row.data || !Array.isArray(row.data.products) || !Array.isArray(row.data.customers) || !Array.isArray(row.data.sales)) {
      throw new Error("Os dados salvos no banco estão incompletos.");
    }
    state = row.data;
    if (!Array.isArray(state.serviceOrders)) state.serviceOrders = [];
    if (!Array.isArray(state.phoneDeals)) state.phoneDeals = [];
    state.nextServiceOrderNumber = Number(state.nextServiceOrderNumber) || Math.max(0, ...state.serviceOrders.map((order) => Number(order.number) || 0)) + 1;
    state.nextSaleNumber = Number(state.nextSaleNumber) || Math.max(1042, ...state.sales.map((sale) => Number(sale.number) || 0)) + 1;
    databaseVersion = row.version;
  } else {
    const { error: insertError } = await supabaseClient
      .from("pdv_data")
      .upsert({ id: DATABASE_ROW_ID, data: seedData(), version: 1 }, { onConflict: "id", ignoreDuplicates: true });
    if (insertError) throw insertError;
    const { data: createdRow, error: reloadError } = await supabaseClient
      .from("pdv_data")
      .select("data,version")
      .eq("id", DATABASE_ROW_ID)
      .single();
    if (reloadError) throw reloadError;
    if (!createdRow.data || !Array.isArray(createdRow.data.products) || !Array.isArray(createdRow.data.customers) || !Array.isArray(createdRow.data.sales)) {
      throw new Error("Os dados iniciais do banco estão incompletos.");
    }
    state = createdRow.data;
    if (!Array.isArray(state.serviceOrders)) state.serviceOrders = [];
    if (!Array.isArray(state.phoneDeals)) state.phoneDeals = [];
    state.nextServiceOrderNumber = Number(state.nextServiceOrderNumber) || 1;
    state.nextSaleNumber = Number(state.nextSaleNumber) || 1;
    databaseVersion = createdRow.version;
  }

  const savedPricingSettings = state.pricingSettings && typeof state.pricingSettings === "object" ? state.pricingSettings : {};
  const savedTargetMargin = Number(savedPricingSettings.targetMargin);
  const savedServiceLaborCost = savedPricingSettings.defaultServiceLaborCost;
  state.pricingSettings = {
    targetMargin: Number.isFinite(savedTargetMargin) && savedTargetMargin >= 0 ? savedTargetMargin : DEFAULT_PRICING_SETTINGS.targetMargin,
    defaultServiceLaborCost: savedServiceLaborCost !== null && savedServiceLaborCost !== undefined && savedServiceLaborCost !== ""
      && Number.isFinite(Number(savedServiceLaborCost)) && Number(savedServiceLaborCost) >= 0
      ? Number(savedServiceLaborCost)
      : null,
  };
  databaseWriteBlocked = false;
  const deliveredSalesCreated = state.serviceOrders.reduce((count, order) => {
    if (order.status !== "Entregue") return count;
    return count + Number(recordServiceOrderSale(order));
  }, 0);
  document.getElementById("login-screen").hidden = true;
  document.querySelector(".app-shell").hidden = false;
  document.body.classList.add("is-authenticated");
  if (deliveredSalesCreated) saveState();
  renderDashboard();
  if (deliveredSalesCreated) renderReports();
}

function showLoginError(message) {
  const error = document.getElementById("login-error");
  error.textContent = message;
  error.hidden = false;
}

function getSupabaseSetupErrorMessage(error) {
  if (error?.message === "SUPABASE_SCHEMA_NOT_APPLIED" || error?.code === "PGRST202") {
    return "A estrutura do banco não foi aplicada neste projeto Supabase. Execute o arquivo supabase-schema.sql no SQL Editor e tente novamente.";
  }
  if (error?.status === 404) {
    return "O projeto Supabase não corresponde à configuração publicada ou o recurso solicitado não existe.";
  }
  return null;
}

function setAuthMode(mode) {
  const registering = mode === "register";
  document.getElementById("login-form").hidden = registering;
  document.getElementById("register-form").hidden = !registering;
  document.getElementById("login-error").hidden = true;
  document.getElementById("auth-welcome").textContent = registering ? "NOVO POR AQUI?" : "BEM-VINDO(A) DE VOLTA";
  document.getElementById("auth-title").textContent = registering ? "Crie sua conta" : "Acesse sua plataforma";
  document.getElementById("auth-intro").textContent = registering
    ? "Preencha seus dados para solicitar acesso ao PDV."
    : "Entre com seus dados para continuar.";
  document.getElementById("login-security-note").hidden = registering;
  document.getElementById("login-tab").classList.toggle("active", !registering);
  document.getElementById("login-tab").setAttribute("aria-selected", String(!registering));
  document.getElementById("register-tab").classList.toggle("active", registering);
  document.getElementById("register-tab").setAttribute("aria-selected", String(registering));
}

function showPendingAccess() {
  document.getElementById("auth-tabs").hidden = true;
  document.getElementById("login-form").hidden = true;
  document.getElementById("register-form").hidden = true;
  document.getElementById("login-security-note").hidden = true;
  document.getElementById("access-error").hidden = true;
  document.getElementById("access-pending").hidden = false;
  document.getElementById("auth-welcome").textContent = "SOLICITAÇÃO RECEBIDA";
  document.getElementById("auth-title").textContent = "Quase lá";
  document.getElementById("auth-intro").textContent = "Seu acesso está sendo analisado.";
}

async function hasPdvAccess() {
  const { data, error } = await supabaseClient.rpc("has_pdv_access");
  if (error) {
    if (error.code === "PGRST202" || error.status === 404) {
      throw new Error("SUPABASE_SCHEMA_NOT_APPLIED");
    }
    throw error;
  }
  return data === true;
}

async function continueAuthenticatedSession() {
  if (!await hasPdvAccess()) {
    showPendingAccess();
    return;
  }
  await startMfaVerification();
}

function resetMfaUI() {
  mfaChallenge = null;
  document.getElementById("auth-tabs").hidden = false;
  document.getElementById("login-form").hidden = false;
  document.getElementById("register-form").hidden = true;
  document.getElementById("access-pending").hidden = true;
  document.getElementById("login-security-note").hidden = false;
  document.getElementById("login-credentials").hidden = false;
  document.getElementById("mfa-step").hidden = true;
  document.getElementById("mfa-code").value = "";
  document.getElementById("mfa-error").hidden = true;
  document.getElementById("access-error").hidden = true;
  document.getElementById("mfa-qr-code").hidden = true;
  document.getElementById("mfa-qr-code").removeAttribute("src");
  document.getElementById("mfa-secret-label").hidden = true;
  document.getElementById("mfa-secret").hidden = true;
  document.getElementById("mfa-secret").textContent = "";
  setAuthMode("login");
}

async function completeMfaAuthentication() {
  await loadWorkspace();
  document.getElementById("login-password").value = "";
  resetMfaUI();
}

async function startMfaVerification() {
  const { data: assurance, error: assuranceError } = await supabaseClient.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) throw assuranceError;
  if (assurance.currentLevel === "aal2") {
    await completeMfaAuthentication();
    return;
  }

  const { data: factorData, error: factorsError } = await supabaseClient.auth.mfa.listFactors();
  if (factorsError) throw factorsError;

  let factor = factorData.totp.find((item) => item.status === "verified");
  let enrolling = false;
  if (!factor) {
    for (const pendingFactor of factorData.all.filter((item) => item.factor_type === "totp" && item.status !== "verified")) {
      const { error } = await supabaseClient.auth.mfa.unenroll({ factorId: pendingFactor.id });
      if (error) throw error;
    }

    const { data: enrolled, error: enrollError } = await supabaseClient.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Zoom tech PDV",
      issuer: "Zoom tech",
    });
    if (enrollError) throw enrollError;
    factor = enrolled;
    enrolling = true;
    document.getElementById("mfa-title").textContent = "Configure seu autenticador";
    document.getElementById("mfa-description").textContent = "Escaneie o QR Code com Google Authenticator, Microsoft Authenticator ou outro app TOTP. Depois, informe o código de seis dígitos.";
    const qrCode = document.getElementById("mfa-qr-code");
    qrCode.src = enrolled.totp.qr_code;
    qrCode.hidden = false;
    const secret = document.getElementById("mfa-secret");
    secret.textContent = enrolled.totp.secret;
    secret.hidden = false;
    document.getElementById("mfa-secret-label").hidden = false;
  } else {
    document.getElementById("mfa-title").textContent = "Verificação em duas etapas";
    document.getElementById("mfa-description").textContent = "Insira o código de seis dígitos do app autenticador vinculado à sua conta.";
    document.getElementById("mfa-secret-label").hidden = true;
  }

  const { data: challengeData, error: challengeError } = await supabaseClient.auth.mfa.challenge({ factorId: factor.id });
  if (challengeError) throw challengeError;
  mfaChallenge = {
    factorId: factor.id,
    challengeId: challengeData.id,
  };
  document.getElementById("login-credentials").hidden = true;
  document.getElementById("auth-tabs").hidden = true;
  document.getElementById("login-security-note").hidden = true;
  document.getElementById("register-form").hidden = true;
  document.getElementById("mfa-step").hidden = false;
  document.getElementById("mfa-code").focus();
}

async function initializePublicServiceTracking(client, trackingNumber) {
  document.getElementById("login-screen").hidden = true;
  document.querySelector(".app-shell").hidden = true;
  const view = document.getElementById("public-service-tracking");
  view.hidden = false;
  const target = view.querySelector("#public-service-tracking-content");
  target.innerHTML = "<p>Consultando a ordem de serviço...</p>";

  const { data: row, error } = await client
    .from("pdv_data")
    .select("data")
    .eq("id", DATABASE_ROW_ID)
    .maybeSingle();

  if (error) {
    target.innerHTML = "<strong>Não foi possível consultar esta ordem.</strong>";
    return;
  }

  const orders = Array.isArray(row?.data?.serviceOrders) ? row.data.serviceOrders : [];
  const order = orders.find((item) => String(item.number).padStart(4, "0") === trackingNumber);
  if (!order) {
    target.innerHTML = "<strong>Ordem de serviço não encontrada.</strong>";
    return;
  }

  target.innerHTML = `
    <p class="eyebrow">ACOMPANHAMENTO DA ORDEM</p>
    <h1>OS-${String(order.number).padStart(4, "0")}</h1>
    <div class="status-pill status-warning">${escapeHTML(order.status || "Não informado")}</div>
    <p><strong>Aparelho:</strong> ${escapeHTML([order.deviceBrand, order.deviceModel, order.device].filter(Boolean).join(" ") || "Não informado")}</p>
    <p><strong>Defeito / serviço:</strong> ${escapeHTML(order.issue || "Não informado")}</p>
    <p><strong>Entrada:</strong> ${escapeHTML(formatDate(order.createdAt))}</p>`;
}

async function initializeAuthentication() {
  const sensitiveAuthParams = new URLSearchParams(window.location.search);
  if (sensitiveAuthParams.has("email") || sensitiveAuthParams.has("password")) {
    sensitiveAuthParams.delete("email");
    sensitiveAuthParams.delete("password");
    const cleanedSearch = sensitiveAuthParams.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${cleanedSearch ? `?${cleanedSearch}` : ""}${window.location.hash}`);
  }

  const config = globalThis.ZOOMTECH_SUPABASE_CONFIG;
  if (!config?.url || !config?.anonKey || !globalThis.supabase?.createClient) {
    document.getElementById("login-submit").disabled = true;
    document.getElementById("register-submit").disabled = true;
    document.getElementById("login-error").textContent = "Configure as variáveis do Supabase seguindo o guia de instalação antes de entrar.";
    document.getElementById("login-error").hidden = false;
    return;
  }

  try {
    const url = new URL(config.url);
    if (url.protocol !== "https:") throw new Error("A URL do Supabase deve usar HTTPS.");
    supabaseClient = globalThis.supabase.createClient(url.origin, config.anonKey, {
      auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true },
    });
    const trackingNumber = new URLSearchParams(window.location.search).get("tracking");
    if (trackingNumber) {
      await initializePublicServiceTracking(supabaseClient, trackingNumber);
      return;
    }
  } catch (error) {
    console.error("Configuração do Supabase inválida:", error);
    document.getElementById("login-submit").disabled = true;
    showLoginError("A configuração do banco é inválida. Confira o guia de instalação.");
    return;
  }
  supabaseClient.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
      clearTimeout(saveTimer);
      document.getElementById("login-screen").hidden = false;
      document.querySelector(".app-shell").hidden = true;
      document.body.classList.remove("is-authenticated");
      state = seedData();
      databaseVersion = null;
      databaseWriteBlocked = false;
      resetMfaUI();
    }
  });

  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (data.session) await continueAuthenticatedSession();
  } catch (error) {
    console.error("Não foi possível restaurar a sessão ou carregar os dados:", error);
    showLoginError(getSupabaseSetupErrorMessage(error) || "Não foi possível conectar ao banco. Confira a configuração e tente novamente.");
  }
}

document.getElementById("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;

  const button = document.getElementById("login-submit");
  button.disabled = true;
  document.getElementById("login-error").hidden = true;
  try {
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    const { error: loginError } = await supabaseClient.auth.signInWithPassword({ email, password });

    if (loginError) throw loginError;
    await continueAuthenticatedSession();
  } catch (error) {
    console.error("Falha na autenticação ou no carregamento do banco:", error);
    const message = getSupabaseSetupErrorMessage(error)
      || (error.message === "Invalid login credentials"
        ? "E-mail ou senha incorretos."
        : "Não foi possível entrar ou carregar os dados. Confira a conexão e tente novamente.");
    const { error: signOutError } = await supabaseClient.auth.signOut();
    if (signOutError) console.error("Não foi possível encerrar a sessão após a falha:", signOutError);
    showLoginError(message);
  } finally {
    button.disabled = false;
  }
});

document.querySelectorAll("[data-auth-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    setAuthMode(button.dataset.authMode);
    document.getElementById("register-error").hidden = true;
    document.getElementById("register-success").hidden = true;
  });
});
document.getElementById("register-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;

  const button = document.getElementById("register-submit");
  const errorOutput = document.getElementById("register-error");
  const successOutput = document.getElementById("register-success");
  const name = document.getElementById("register-name").value.trim();
  const email = document.getElementById("register-email").value.trim();
  const password = document.getElementById("register-password").value;
  const passwordConfirmation = document.getElementById("register-password-confirm").value;
  let createdSession = false;
  errorOutput.hidden = true;
  successOutput.hidden = true;
  if (name.length < 2) {
    errorOutput.textContent = "Informe seu nome para continuar.";
    errorOutput.hidden = false;
    document.getElementById("register-name").focus();
    return;
  }
  if (password !== passwordConfirmation) {
    errorOutput.textContent = "As senhas não coincidem.";
    errorOutput.hidden = false;
    document.getElementById("register-password-confirm").focus();
    return;
  }

  button.disabled = true;
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;

    if (data.session) {
      createdSession = true;
      await continueAuthenticatedSession();
    } else {
      successOutput.textContent = "Se este endereço puder receber um cadastro, enviaremos um link de confirmação. Depois, entre na sua conta para acompanhar a aprovação do administrador.";
      successOutput.hidden = false;
      document.getElementById("register-form").reset();
    }
  } catch (error) {
    console.error("Não foi possível solicitar acesso ao PDV:", error);
    if (createdSession) {
      const { error: signOutError } = await supabaseClient.auth.signOut();
      if (signOutError) console.error("Não foi possível encerrar a sessão após a falha no cadastro:", signOutError);
      setAuthMode("register");
    }
    errorOutput.textContent = "Não foi possível concluir o cadastro. Confira os dados e tente novamente.";
    errorOutput.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.getElementById("mfa-verify").addEventListener("click", async () => {
  if (!supabaseClient || !mfaChallenge) return;
  const button = document.getElementById("mfa-verify");
  const errorOutput = document.getElementById("mfa-error");
  const code = document.getElementById("mfa-code").value.replace(/\D/g, "");
  if (code.length !== 6) {
    errorOutput.textContent = "Informe o código de seis dígitos do app autenticador.";
    errorOutput.hidden = false;
    return;
  }

  button.disabled = true;
  errorOutput.hidden = true;
  try {
    const { error } = await supabaseClient.auth.mfa.verify({
      factorId: mfaChallenge.factorId,
      challengeId: mfaChallenge.challengeId,
      code,
    });
    if (error) throw error;
  } catch (error) {
    console.error("Falha na validação do autenticador:", error);
    const errorText = `${error.message || ""} ${error.code || ""}`.toLowerCase();
    let challengeRefreshed = false;
    if (errorText.includes("expired") || errorText.includes("expir") || errorText.includes("challenge")) {
      try {
        const { data: challengeData, error: challengeError } = await supabaseClient.auth.mfa.challenge({
          factorId: mfaChallenge.factorId,
        });
        if (!challengeError && challengeData?.id) {
          mfaChallenge.challengeId = challengeData.id;
          challengeRefreshed = true;
        }
      } catch (challengeRefreshError) {
        console.error("Não foi possível renovar o desafio MFA:", challengeRefreshError);
      }
    }
    if (challengeRefreshed) {
      errorOutput.textContent = "O desafio foi renovado. Aguarde o próximo código no app autenticador e tente novamente.";
    } else if (errorText.includes("expired") || errorText.includes("expir")) {
      errorOutput.textContent = "O código expirou. Confira a hora automática do celular e aguarde o próximo código.";
    } else {
      errorOutput.textContent = "Código inválido. Confira a hora automática do celular e use o código atual exibido no app.";
    }
    errorOutput.hidden = false;
    document.getElementById("mfa-code").select();
    button.disabled = false;
    return;
  }

  mfaChallenge = null;
  try {
    await completeMfaAuthentication();
  } catch (error) {
    console.error("Autenticador validado, mas não foi possível carregar o PDV:", error);
    await supabaseClient.auth.signOut();
    showLoginError("Código validado, mas não foi possível carregar os dados. Confira a conexão e entre novamente.");
  } finally {
    button.disabled = false;
  }
});
document.getElementById("mfa-code").addEventListener("input", (event) => {
  event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
});
document.getElementById("mfa-code").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  document.getElementById("mfa-verify").click();
});
document.getElementById("mfa-cancel").addEventListener("click", async () => {
  if (!supabaseClient) return;
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    console.error("Não foi possível cancelar a autenticação:", error);
    document.getElementById("mfa-error").textContent = "Não foi possível sair. Tente novamente.";
    document.getElementById("mfa-error").hidden = false;
    return;
  }
  resetMfaUI();
});
document.getElementById("password-toggle").addEventListener("click", (event) => {
  const password = document.getElementById("login-password");
  const button = event.currentTarget;
  const isVisible = password.type === "text";
  password.type = isVisible ? "password" : "text";
  button.setAttribute("aria-pressed", String(!isVisible));
  button.setAttribute("aria-label", isVisible ? "Mostrar senha" : "Ocultar senha");
});
document.getElementById("access-recheck").addEventListener("click", async (event) => {
  if (!supabaseClient) return;
  const button = event.currentTarget;
  const errorOutput = document.getElementById("access-error");
  button.disabled = true;
  errorOutput.hidden = true;
  try {
    if (!await hasPdvAccess()) {
      errorOutput.textContent = "Sua solicitação ainda está pendente. Tente novamente depois da aprovação.";
      errorOutput.hidden = false;
      return;
    }
    document.getElementById("access-pending").hidden = true;
    document.getElementById("auth-tabs").hidden = true;
    document.getElementById("login-form").hidden = false;
    await startMfaVerification();
  } catch (error) {
    console.error("Não foi possível verificar a aprovação do usuário:", error);
    document.getElementById("access-pending").hidden = false;
    errorOutput.textContent = "Não foi possível verificar seu acesso. Confira a conexão e tente novamente.";
    errorOutput.hidden = false;
  } finally {
    button.disabled = false;
  }
});
document.getElementById("access-signout").addEventListener("click", async () => {
  if (!supabaseClient) return;
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    console.error("Não foi possível sair da conta pendente:", error);
    document.getElementById("access-error").textContent = "Não foi possível sair. Tente novamente.";
    document.getElementById("access-error").hidden = false;
  }
});
document.getElementById("logout-button").addEventListener("click", async () => {
  await flushStateSave();
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    window.location.reload();
  } catch (error) {
    console.error("Não foi possível encerrar a sessão:", error);
    toast("Não foi possível sair. Tente novamente.", "error");
  }
});
setTodayLabel();
updateGreeting();
renderSalesHeader();
setInterval(updateGreeting, 60000);
setInterval(renderSalesHeader, 1000);
renderDashboard();
if (!initializeClientHardwareTest()) initializeAuthentication();
