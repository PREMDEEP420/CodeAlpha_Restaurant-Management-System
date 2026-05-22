/* ==========================================================================
   APP ENGINE - LUMINA RESTAURANT OS
   ========================================================================== */

// 1. APP STATE OBJECT
const state = {
  activeTab: 'pos',
  menu: [],
  cart: [],
  tables: [],
  reservations: [],
  inventory: [],
  orders: [],
  analytics: {
    totalRevenue: 0,
    orderCount: 0,
    averageOrderValue: 0,
    last7DaysTrend: [],
    popularItems: []
  }
};

// API Endpoint Configuration
const API_URL = '';

// ==========================================
// 2. DOCUMENT READY & INITIALIZATION
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  initClock();
  initNavigation();
  initPOSCart();
  initReservationsForm();
  initInventoryRestock();
  
  // Initial sync from MongoDB
  syncDatabase();

  // Set up auto-refresh polling (sync every 5 seconds to keep POS/KDS in sync!)
  setInterval(syncDatabase, 5000);

  // Manual Refresh Button Hook
  document.getElementById('btn-refresh').addEventListener('click', () => {
    showNotification('🔄 Syncing active database...', 'warning');
    syncDatabase();
  });
});

// ==========================================
// SYSTEM CLOCK
// ==========================================
function initClock() {
  const clockEl = document.getElementById('live-clock');
  setInterval(() => {
    const now = new Date();
    clockEl.textContent = now.toTimeString().split(' ')[0];
  }, 1000);
}

// ==========================================
// NAVIGATION ENGINE (TABS SWITCHER)
// ==========================================
function initNavigation() {
  const navBtns = document.querySelectorAll('.nav-btn');
  const sections = document.querySelectorAll('.view-section');
  const titleEl = document.getElementById('view-title');
  const subtitleEl = document.getElementById('view-subtitle');

  const tabMeta = {
    pos: { title: 'POS Terminal', subtitle: 'Assemble orders, manage tables, and check ingredients availability' },
    kds: { title: 'Kitchen Display System', subtitle: 'Real-time chef pipeline and cooking tickets manager' },
    tables: { title: 'Tables & Bookings', subtitle: 'Live visual restaurant floor plan and reservation books' },
    inventory: { title: 'Inventory Stock Room', subtitle: 'Track raw ingredients safety margins and replenish supplies' },
    analytics: { title: 'Analytics Hub', subtitle: 'Live performance metrics, revenue metrics, and stock alerts logs' }
  };

  navBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab');
      state.activeTab = tab;

      // Update Sidebar buttons
      navBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      // Update Section visibility
      sections.forEach(sec => {
        sec.classList.remove('active');
        if (sec.id === `view-${tab}`) {
          sec.classList.add('active');
        }
      });

      // Update Header Text
      if (tabMeta[tab]) {
        titleEl.textContent = tabMeta[tab].title;
        subtitleEl.textContent = tabMeta[tab].subtitle;
      }

      // Perform view-specific data refresh
      renderActiveTab();
    });
  });
}

// ==========================================
// DYNAMIC VIEW RENDER ROUTER
// ==========================================
function renderActiveTab() {
  switch (state.activeTab) {
    case 'pos':
      renderPOSMenu();
      renderPOSCart();
      populatePOSTablesDropdown();
      break;
    case 'kds':
      renderKDSTickets();
      break;
    case 'tables':
      renderTablesLayout();
      renderReservationsList();
      break;
    case 'inventory':
      renderInventoryTable();
      populateRestockDropdown();
      renderInventoryAlertsBox();
      break;
    case 'analytics':
      renderAnalyticsDashboard();
      break;
  }
}

// ==========================================
// 3. DATABASE SYNC ENGINE (API FETCHES)
// ==========================================
async function syncDatabase() {
  try {
    // 1. Fetch Menu
    const menuRes = await fetch(`${API_URL}/api/menu`);
    state.menu = await menuRes.json();

    // 2. Fetch Tables
    const tablesRes = await fetch(`${API_URL}/api/tables`);
    state.tables = await tablesRes.json();

    // 3. Fetch Inventory
    const invRes = await fetch(`${API_URL}/api/inventory`);
    state.inventory = await invRes.json();

    // 4. Fetch Active Orders
    const ordersRes = await fetch(`${API_URL}/api/orders`);
    state.orders = await ordersRes.json();

    // 5. Fetch Reservations
    const resRes = await fetch(`${API_URL}/api/reservations`);
    state.reservations = await resRes.json();

    // 6. Fetch Analytics Reports
    const salesReportRes = await fetch(`${API_URL}/api/reports/sales`);
    const salesData = await salesReportRes.json();
    
    const popularItemsRes = await fetch(`${API_URL}/api/reports/popular-items`);
    const popularData = await popularItemsRes.json();

    state.analytics = {
      ...salesData,
      popularItems: popularData
    };

    // Update alerts badges in the sidebar
    updateSidebarBadges();

    // Render active tab with fresh synchronized data
    renderActiveTab();
  } catch (err) {
    console.error('Error syncing database:', err);
    showNotification('❌ Server connection offline. Check MongoDB service!', 'danger');
  }
}

// Update Sidebar indicators (unread pending count, low stock alarms)
function updateSidebarBadges() {
  // Kitchen Ticket Badge (Pending cooking tickets)
  const pendingOrdersCount = state.orders.filter(o => o.status === 'Pending' || o.status === 'Cooking').length;
  const kdsBadge = document.getElementById('kds-alert-badge');
  if (pendingOrdersCount > 0) {
    kdsBadge.textContent = pendingOrdersCount;
    kdsBadge.classList.remove('hidden');
  } else {
    kdsBadge.classList.add('hidden');
  }

  // Inventory Stock Badge (Safety level warning indicator)
  const criticalStockCount = state.inventory.filter(i => i.quantity <= i.reorderLevel).length;
  const invBadge = document.getElementById('inv-alert-badge');
  if (criticalStockCount > 0) {
    invBadge.textContent = '!';
    invBadge.classList.remove('hidden');
  } else {
    invBadge.classList.add('hidden');
  }
}

// ==========================================
// 4. POS TERMINAL BUSINESS LOGIC
// ==========================================
let currentCategory = 'All';

function renderPOSMenu() {
  const grid = document.getElementById('menu-items-grid');
  grid.innerHTML = '';

  // Setup category button listeners once
  const categoryBtns = document.querySelectorAll('.category-btn');
  categoryBtns.forEach(btn => {
    btn.onclick = () => {
      categoryBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentCategory = btn.getAttribute('data-category');
      renderPOSMenu();
    };
  });

  // Filter menu items
  const filtered = currentCategory === 'All' 
    ? state.menu 
    : state.menu.filter(m => m.category === currentCategory);

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="loader-container"><p>No items found in this section.</p></div>`;
    return;
  }

  filtered.forEach(item => {
    const card = document.createElement('div');
    card.className = `menu-card ${!item.available ? 'out-of-stock' : ''}`;
    
    // Check if ingredient stock level is fine
    const availabilityBadge = item.available 
      ? `<span class="badge badge-success">In Stock</span>` 
      : `<span class="badge badge-danger">Out of Stock</span>`;

    card.innerHTML = `
      <div class="menu-image-container">
        <img src="${item.image || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80'}" alt="${item.name}" class="menu-img" onerror="this.src='https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80'">
        <div class="menu-badge">${availabilityBadge}</div>
      </div>
      <div class="menu-info">
        <h4 class="menu-name">${item.name}</h4>
        <p class="menu-desc">${item.description}</p>
        <div class="menu-footer">
          <span class="menu-price">$${item.price.toFixed(2)}</span>
          <span class="btn btn-secondary btn-icon-only" style="width:28px;height:28px;font-size:0.8rem;">＋</span>
        </div>
      </div>
    `;

    // Click handler to add item to POS basket
    if (item.available) {
      card.onclick = () => {
        addToCart(item);
      };
    } else {
      card.onclick = () => {
        // Detailed check on which ingredient is missing
        const missingList = item.recipeIngredients
          .filter(ri => !ri.hasEnough)
          .map(ri => `${ri.name} (${ri.available}/${ri.required} needed)`)
          .join(', ');
        showNotification(`⚠️ Out of stock! Missing raw items: ${missingList}`, 'danger');
      };
    }

    grid.appendChild(card);
  });
}

function addToCart(menuItem) {
  const existing = state.cart.find(c => c.menuItemId === menuItem._id);
  if (existing) {
    existing.quantity += 1;
  } else {
    state.cart.push({
      menuItemId: menuItem._id,
      name: menuItem.name,
      price: menuItem.price,
      quantity: 1
    });
  }
  showNotification(`🛒 Added ${menuItem.name} to cart.`, 'success');
  renderPOSCart();
}

function renderPOSCart() {
  const cartList = document.getElementById('cart-items-list');
  cartList.innerHTML = '';

  if (state.cart.length === 0) {
    cartList.innerHTML = `
      <div class="empty-cart-state">
        <span class="empty-icon">🍽️</span>
        <p>Your shopping basket is empty.</p>
        <span class="empty-hint">Select dishes from the menu to build an order</span>
      </div>
    `;
    updateCartTotals(0);
    return;
  }

  let subtotal = 0;

  state.cart.forEach((item, index) => {
    const totalRowPrice = item.price * item.quantity;
    subtotal += totalRowPrice;

    const row = document.createElement('div');
    row.className = 'cart-item-row';
    row.innerHTML = `
      <div class="cart-item-info">
        <h4 class="cart-item-name">${item.name}</h4>
        <span class="cart-item-price">$${item.price.toFixed(2)}</span>
      </div>
      <div class="cart-item-controls">
        <button class="cart-btn-qty decrement" data-idx="${index}">−</button>
        <span class="cart-item-qty">${item.quantity}</span>
        <button class="cart-btn-qty increment" data-idx="${index}">+</button>
        <button class="cart-item-del" data-idx="${index}">🗑️</button>
      </div>
    `;

    cartList.appendChild(row);
  });

  // Attach quantity adjustment listeners
  document.querySelectorAll('.cart-btn-qty.decrement').forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute('data-idx'));
      if (state.cart[idx].quantity > 1) {
        state.cart[idx].quantity -= 1;
      } else {
        state.cart.splice(idx, 1);
      }
      renderPOSCart();
    };
  });

  document.querySelectorAll('.cart-btn-qty.increment').forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute('data-idx'));
      state.cart[idx].quantity += 1;
      renderPOSCart();
    };
  });

  document.querySelectorAll('.cart-item-del').forEach(btn => {
    btn.onclick = () => {
      const idx = parseInt(btn.getAttribute('data-idx'));
      state.cart.splice(idx, 1);
      renderPOSCart();
    };
  });

  updateCartTotals(subtotal);
}

function updateCartTotals(subtotal) {
  const tax = subtotal * 0.1; // 10% Service Tax
  const grandTotal = subtotal + tax;

  document.getElementById('cart-subtotal').textContent = `$${subtotal.toFixed(2)}`;
  document.getElementById('cart-tax').textContent = `$${tax.toFixed(2)}`;
  document.getElementById('cart-grandtotal').textContent = `$${grandTotal.toFixed(2)}`;
}

function populatePOSTablesDropdown() {
  const dropdown = document.getElementById('order-table');
  dropdown.innerHTML = '';

  state.tables.forEach(table => {
    // Label showing table and its status to prevent ordering at dirty/occupied tables accidentally
    const label = `${table.number} (${table.status}) - Max ${table.capacity} guests`;
    const option = document.createElement('option');
    option.value = table._id;
    option.textContent = label;
    dropdown.appendChild(option);
  });
}

function initPOSCart() {
  // Clear Cart Handler
  document.getElementById('btn-clear-cart').onclick = () => {
    state.cart = [];
    renderPOSCart();
    showNotification('🗑️ Cart cleared.', 'warning');
  };

  // Toggle Table dropdown based on Dine-In / Takeaway
  const orderTypeSelect = document.getElementById('order-type');
  const tableGroup = document.getElementById('table-select-group');
  
  orderTypeSelect.onchange = () => {
    if (orderTypeSelect.value === 'Takeaway') {
      tableGroup.classList.add('hidden');
    } else {
      tableGroup.classList.remove('hidden');
    }
  };

  // Checkout API Submission Handler
  const checkoutBtn = document.getElementById('btn-place-order');
  checkoutBtn.onclick = async () => {
    if (state.cart.length === 0) {
      showNotification('⚠️ Add food items before sending order.', 'warning');
      return;
    }

    checkoutBtn.disabled = true;
    checkoutBtn.textContent = '⏱️ Dispatching...';

    const orderPayload = {
      orderType: orderTypeSelect.value,
      tableId: orderTypeSelect.value === 'Dine-In' ? document.getElementById('order-table').value : null,
      items: state.cart
    };

    try {
      const res = await fetch(`${API_URL}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload)
      });

      const data = await res.json();

      if (!res.ok) {
        // Detailed inventory shortage error
        if (data.details) {
          const shortageList = data.details.map(d => `${d.name} (short of ${d.shortfall} ${d.unit})`).join(', ');
          showNotification(`❌ Order Rejected! Stock Shortages: ${shortageList}`, 'danger');
        } else {
          showNotification(`❌ Error: ${data.message}`, 'danger');
        }
      } else {
        showNotification('🚀 Order placed! Sent to Kitchen Display.', 'success');
        state.cart = []; // reset cart
        syncDatabase(); // refresh global data
      }
    } catch (err) {
      console.error(err);
      showNotification('❌ Failed to place order. Connection issues.', 'danger');
    } finally {
      checkoutBtn.disabled = false;
      checkoutBtn.textContent = '🚀 Send to Kitchen';
    }
  };
}

// ==========================================
// 5. KITCHEN DISPLAY PIPELINE ENGINE (KDS)
// ==========================================
let currentKDSFilter = 'All';

function renderKDSTickets() {
  const grid = document.getElementById('kds-orders-grid');
  grid.innerHTML = '';

  const kdsFilters = document.querySelectorAll('.filter-kds-btn');
  kdsFilters.forEach(btn => {
    btn.onclick = () => {
      kdsFilters.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentKDSFilter = btn.getAttribute('data-status');
      renderKDSTickets();
    };
  });

  // Filter orders based on statuses
  let filtered = [];
  if (currentKDSFilter === 'All') {
    // Show active orders (Dine-In or Takeaway that are Pending, Cooking, Ready, Served)
    filtered = state.orders.filter(o => o.status !== 'Paid' && o.status !== 'Cancelled');
  } else if (currentKDSFilter === 'Pending') {
    filtered = state.orders.filter(o => o.status === 'Pending');
  } else if (currentKDSFilter === 'Cooking') {
    filtered = state.orders.filter(o => o.status === 'Cooking');
  } else if (currentKDSFilter === 'Ready') {
    // Show completed prep tickets that need checkout/service
    filtered = state.orders.filter(o => o.status === 'Ready' || o.status === 'Served');
  }

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="loader-container" style="grid-column:1/-1;"><p>No active kitchen tickets found.</p></div>`;
    return;
  }

  filtered.forEach(order => {
    const ticket = document.createElement('div');
    ticket.className = `kds-ticket glass-card ${order.status}`;
    
    const formattedTime = new Date(order.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const location = order.orderType === 'Dine-In' && order.table ? order.table.number : '🛍️ Takeaway';

    let itemLines = '';
    order.items.forEach(item => {
      itemLines += `
        <div class="kds-item-row">
          <span class="kds-item-qty">${item.quantity}x</span>
          <span class="kds-item-name">${item.name}</span>
        </div>
      `;
    });

    // Determine chef action button based on current status
    let actionButtons = '';
    if (order.status === 'Pending') {
      actionButtons = `<button class="btn btn-primary btn-block" onclick="updateOrderStatus('${order._id}', 'Cooking')">🍳 Cook Order</button>`;
    } else if (order.status === 'Cooking') {
      actionButtons = `<button class="btn btn-primary btn-block" style="background:#10b981;" onclick="updateOrderStatus('${order._id}', 'Ready')">🔔 Food Ready</button>`;
    } else if (order.status === 'Ready') {
      actionButtons = `
        <button class="btn btn-primary mr-2" style="background:#475569;" onclick="updateOrderStatus('${order._id}', 'Served')">🍽️ Serve</button>
        <button class="btn btn-danger btn-primary" style="background:#a855f7;" onclick="settleBillPayment('${order._id}')">💵 Checkout</button>
      `;
    } else if (order.status === 'Served') {
      actionButtons = `<button class="btn btn-block" style="background:#a855f7; border-color: transparent; color:#fff;" onclick="settleBillPayment('${order._id}')">💳 Settle & Paid</button>`;
    }

    ticket.innerHTML = `
      <div class="kds-header">
        <span class="kds-table-num">${location}</span>
        <span class="kds-time">${formattedTime}</span>
      </div>
      <div class="kds-meta">
        <span>Order #${order._id.substring(order._id.length - 4).toUpperCase()}</span>
        <span class="badge ${order.status === 'Pending' ? 'badge-alert' : 'badge-success'}">${order.status}</span>
      </div>
      <div class="kds-items-list">
        ${itemLines}
      </div>
      <div class="kds-actions">
        ${actionButtons}
      </div>
    `;

    grid.appendChild(ticket);
  });
}

async function updateOrderStatus(orderId, nextStatus) {
  try {
    const res = await fetch(`${API_URL}/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus })
    });

    if (res.ok) {
      showNotification(`Ticket updated to "${nextStatus}".`, 'success');
      syncDatabase();
    } else {
      const errData = await res.json();
      showNotification(`❌ Error: ${errData.message}`, 'danger');
    }
  } catch (err) {
    console.error(err);
    showNotification('❌ Failed to update cooking status.', 'danger');
  }
}

async function settleBillPayment(orderId) {
  if (!confirm('Proceed to settle bill and close order? This will release the table.')) return;

  try {
    const res = await fetch(`${API_URL}/api/orders/${orderId}/pay`, {
      method: 'POST'
    });

    if (res.ok) {
      showNotification('💸 Bill settled successfully! Table released.', 'success');
      syncDatabase();
    } else {
      const errData = await res.json();
      showNotification(`❌ Error: ${errData.message}`, 'danger');
    }
  } catch (err) {
    console.error(err);
    showNotification('❌ Settle payment request failed.', 'danger');
  }
}

// ==========================================
// 6. TABLES MAP & RESERVATIONS SYSTEM
// ==========================================
function renderTablesLayout() {
  const grid = document.getElementById('tables-floor-grid');
  grid.innerHTML = '';

  state.tables.forEach(table => {
    const card = document.createElement('div');
    card.className = `table-card glass-card ${table.status}`;
    
    // Status visual badge
    const badgeMap = {
      Available: 'badge-success',
      Occupied: 'badge-danger',
      Reserved: 'badge-alert'
    };

    card.innerHTML = `
      <div class="table-ring">${table.number.split(' ')[1]}</div>
      <div class="table-capacity">Capacity: ${table.capacity}</div>
      <span class="badge ${badgeMap[table.status]}">${table.status}</span>
    `;

    grid.appendChild(card);
  });
}

function initReservationsForm() {
  const form = document.getElementById('reservation-form');
  const dateInput = document.getElementById('res-date');
  const timeSlotSelect = document.getElementById('res-time');
  const tableSelect = document.getElementById('res-table-select');

  // Set default date to today YYYY-MM-DD
  const today = new Date().toISOString().split('T')[0];
  dateInput.value = today;
  dateInput.min = today;

  // Whenever Date or Time slot changes, dynamically query MongoDB for available tables
  const queryAvailableTables = async () => {
    const date = dateInput.value;
    const time = timeSlotSelect.value;
    if (!date || !time) return;

    try {
      const res = await fetch(`${API_URL}/api/tables/availability?date=${date}&timeSlot=${time}`);
      const availableTables = await res.json();

      tableSelect.innerHTML = '<option value="">-- Choose available table --</option>';
      availableTables.forEach(table => {
        const option = document.createElement('option');
        option.value = table._id;
        option.textContent = `${table.number} (Holds ${table.capacity} max)`;
        tableSelect.appendChild(option);
      });
    } catch (err) {
      console.error('Error fetching dynamic availability:', err);
    }
  };

  dateInput.onchange = queryAvailableTables;
  timeSlotSelect.onchange = queryAvailableTables;
  
  // Perform initial load of table dropdown for reservations
  queryAvailableTables();

  // Booking Form submit API hook
  form.onsubmit = async (e) => {
    e.preventDefault();

    const bookingPayload = {
      customerName: document.getElementById('res-name').value,
      customerEmail: document.getElementById('res-email').value,
      customerPhone: document.getElementById('res-phone').value,
      tableId: tableSelect.value,
      date: dateInput.value,
      timeSlot: timeSlotSelect.value,
      guests: parseInt(document.getElementById('res-guests').value)
    };

    try {
      const res = await fetch(`${API_URL}/api/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookingPayload)
      });

      const data = await res.json();

      if (res.ok) {
        showNotification(`📅 Reservation booked successfully for ${data.customerName}!`, 'success');
        form.reset();
        dateInput.value = today;
        queryAvailableTables();
        syncDatabase();
      } else {
        showNotification(`❌ Booking Rejected: ${data.message}`, 'danger');
      }
    } catch (err) {
      console.error(err);
      showNotification('❌ Connection failed booking table.', 'danger');
    }
  };
}

function renderReservationsList() {
  const container = document.getElementById('reservations-list');
  container.innerHTML = '';

  const activeReservations = state.reservations.filter(r => r.status === 'Pending' || r.status === 'Confirmed');

  if (activeReservations.length === 0) {
    container.innerHTML = `<p class="text-muted text-center py-4">No bookings scheduled today.</p>`;
    return;
  }

  activeReservations.forEach(res => {
    const row = document.createElement('div');
    row.className = 'reservation-booking-row';
    
    const tableNum = res.table ? res.table.number : 'Table Deleted';

    row.innerHTML = `
      <div class="res-client-info">
        <span class="res-client-name">${res.customerName}</span>
        <span class="res-client-meta">${res.guests} guests | ${res.date} @ ${res.timeSlot} | ${tableNum}</span>
      </div>
      <div class="res-actions">
        <button class="btn-small-del" onclick="cancelReservation('${res._id}')" title="Cancel Booking">✕</button>
      </div>
    `;

    container.appendChild(row);
  });
}

async function cancelReservation(resId) {
  if (!confirm('Are you sure you want to cancel this booking?')) return;

  try {
    const res = await fetch(`${API_URL}/api/reservations/${resId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Cancelled' })
    });

    if (res.ok) {
      showNotification('Reservation cancelled.', 'warning');
      syncDatabase();
    } else {
      showNotification('Failed to cancel reservation.', 'danger');
    }
  } catch (err) {
    console.error(err);
    showNotification('Network error cancelling reservation.', 'danger');
  }
}

// ==========================================
// 7. INVENTORY STOCK MANAGEMENT SYSTEM
// ==========================================
function renderInventoryTable() {
  const tbody = document.getElementById('inventory-table-body');
  tbody.innerHTML = '';

  state.inventory.forEach(item => {
    const row = document.createElement('tr');
    
    // Status warning calculation
    let safetyLevel = `<span class="badge badge-success">OK</span>`;
    let quantityCell = `<strong>${item.quantity}</strong>`;

    if (item.quantity === 0) {
      safetyLevel = `<span class="badge badge-danger" style="box-shadow:0 0 8px rgba(244,63,94,0.5)">CRITICAL EMPTY</span>`;
      quantityCell = `<strong class="text-danger" style="text-shadow:0 0 4px rgba(244,63,94,0.2)">${item.quantity}</strong>`;
    } else if (item.quantity <= item.reorderLevel) {
      safetyLevel = `<span class="badge badge-alert">LOW STOCK</span>`;
      quantityCell = `<strong class="text-warning">${item.quantity}</strong>`;
    }

    row.innerHTML = `
      <td>${item.name}</td>
      <td>${quantityCell}</td>
      <td>${item.unit}</td>
      <td>Min ${item.reorderLevel} ${item.unit}</td>
      <td>${safetyLevel}</td>
      <td>
        <button class="btn btn-secondary" style="padding: 0.3rem 0.6rem; font-size:0.8rem;" onclick="selectIngredientForRestock('${item._id}', ${item.quantity})">
          ✏️ Adjust
        </button>
      </td>
    `;

    tbody.appendChild(row);
  });
}

function populateRestockDropdown() {
  const select = document.getElementById('restock-ingredient-select');
  const currentVal = select.value;
  select.innerHTML = '';

  state.inventory.forEach(item => {
    const option = document.createElement('option');
    option.value = item._id;
    option.textContent = item.name;
    select.appendChild(option);
  });

  if (currentVal) {
    select.value = currentVal;
  } else {
    // Trigger unit label update
    selectIngredientForRestock(state.inventory[0]?._id, state.inventory[0]?.quantity || 0);
  }
}

function selectIngredientForRestock(ingId, currentQty) {
  const select = document.getElementById('restock-ingredient-select');
  select.value = ingId;

  const item = state.inventory.find(i => i._id === ingId);
  if (item) {
    document.getElementById('restock-unit-badge').textContent = item.unit;
    document.getElementById('restock-qty').value = currentQty;
  }
}

function initInventoryRestock() {
  const select = document.getElementById('restock-ingredient-select');
  select.onchange = () => {
    const item = state.inventory.find(i => i._id === select.value);
    if (item) {
      document.getElementById('restock-unit-badge').textContent = item.unit;
      document.getElementById('restock-qty').value = item.quantity;
    }
  };

  const form = document.getElementById('restock-form');
  form.onsubmit = async (e) => {
    e.preventDefault();

    const ingId = select.value;
    const newQty = parseInt(document.getElementById('restock-qty').value);

    try {
      const res = await fetch(`${API_URL}/api/inventory/${ingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: newQty })
      });

      if (res.ok) {
        showNotification('📦 Inventory stock adjusted successfully.', 'success');
        syncDatabase();
      } else {
        showNotification('Failed to adjust stock levels.', 'danger');
      }
    } catch (err) {
      console.error(err);
      showNotification('Network error adjusting stock.', 'danger');
    }
  };

  // Restock refresh button
  document.getElementById('btn-refresh-inventory').onclick = () => {
    syncDatabase();
    showNotification('🔄 Synced stock room.', 'success');
  };
}

function renderInventoryAlertsBox() {
  const container = document.getElementById('inventory-alerts-box');
  const criticals = state.inventory.filter(i => i.quantity <= i.reorderLevel);

  if (criticals.length === 0) {
    container.innerHTML = `
      <div class="alerts-summary-title" style="color: var(--color-success)">
        <span>✅</span> Safety stock limits clear.
      </div>
      <p class="text-muted" style="font-size:0.75rem;">All raw food ingredients have sufficient reserves to fulfill menu requests.</p>
    `;
    return;
  }

  let lis = '';
  criticals.forEach(c => {
    lis += `
      <li class="alert-item-li">
        <span class="alert-item-name">${c.name}</span>
        <span class="text-danger">${c.quantity} / Min ${c.reorderLevel} ${c.unit}</span>
      </li>
    `;
  });

  container.innerHTML = `
    <div class="alerts-summary-title">
      <span>🚨</span> Supply Alerts Raised!
    </div>
    <ul class="alerts-summary-list">
      ${lis}
    </ul>
  `;
}

// ==========================================
// 8. METRICS & CUSTOM SALES GRAPHICS ENGINE
// ==========================================
function renderAnalyticsDashboard() {
  // Update KPI metric counters
  document.getElementById('metric-revenue').textContent = `$${state.analytics.totalRevenue.toFixed(2)}`;
  document.getElementById('metric-orders').textContent = state.analytics.orderCount;
  document.getElementById('metric-avg-order').textContent = `$${state.analytics.averageOrderValue.toFixed(2)}`;
  
  // Stock alert counts
  const criticals = state.inventory.filter(i => i.quantity <= i.reorderLevel);
  document.getElementById('metric-alerts').textContent = criticals.length;
  if (criticals.length > 0) {
    document.getElementById('metric-alerts-status').textContent = 'Safety reserves low!';
    document.getElementById('metric-alerts').className = 'text-danger';
  } else {
    document.getElementById('metric-alerts-status').textContent = 'All ingredients secure';
    document.getElementById('metric-alerts').className = 'text-success';
  }

  // 1. Render Sales Custom Bar Chart (7-day trend)
  renderSalesTrendBarChart();

  // 2. Render Popular Dishes progress list
  renderPopularDishesList();

  // 3. Populate Supply log terminal
  renderAlertsTerminalLog();
}

function renderSalesTrendBarChart() {
  const container = document.getElementById('sales-chart-bars');
  container.innerHTML = '';

  const trendData = state.analytics.last7DaysTrend || [];
  
  if (trendData.length === 0) {
    container.innerHTML = `<p class="text-muted text-center" style="width:100%;">No sales data to plot.</p>`;
    return;
  }

  // Find max revenue value to scale bar heights as percentages
  const maxRevenue = Math.max(...trendData.map(t => t.revenue), 10); // avoid divide by zero

  trendData.forEach(day => {
    const barHeightPercent = (day.revenue / maxRevenue) * 100;
    
    // Parse date into short day name (e.g. MON)
    const date = new Date(day.date);
    const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });

    const barWrapper = document.createElement('div');
    barWrapper.className = 'chart-bar-wrapper';
    barWrapper.innerHTML = `
      <div class="chart-bar-fill" style="height: ${Math.max(barHeightPercent, 5)}%">
        <span class="chart-bar-val">$${day.revenue}</span>
      </div>
      <span class="chart-bar-label">${dayName}</span>
    `;

    container.appendChild(barWrapper);
  });
}

function renderPopularDishesList() {
  const container = document.getElementById('popular-items-list');
  container.innerHTML = '';

  const list = state.analytics.popularItems || [];

  if (list.length === 0) {
    container.innerHTML = `<p class="text-muted text-center">No orders registered yet.</p>`;
    return;
  }

  const maxQty = Math.max(...list.map(i => i.quantitySold), 1);

  list.forEach(item => {
    const fillPercent = (item.quantitySold / maxQty) * 100;
    
    const row = document.createElement('div');
    row.className = 'popular-row';
    row.innerHTML = `
      <div class="popular-row-header">
        <span class="popular-row-name">${item.name}</span>
        <span class="popular-row-val">${item.quantitySold} sold</span>
      </div>
      <div class="popular-progress-track">
        <div class="popular-progress-fill" style="width: ${fillPercent}%"></div>
      </div>
    `;

    container.appendChild(row);
  });
}

function renderAlertsTerminalLog() {
  const terminal = document.getElementById('supply-alerts-terminal');
  terminal.innerHTML = '';

  const criticals = state.inventory.filter(i => i.quantity <= i.reorderLevel);

  if (criticals.length === 0) {
    terminal.innerHTML = `
      <div class="terminal-line">[${new Date().toLocaleTimeString()}] INFO: Core safety stocks secure. No alerts raised.</div>
      <div class="terminal-line">[${new Date().toLocaleTimeString()}] INFO: Database status monitoring OK.</div>
    `;
    return;
  }

  let lines = `<div class="terminal-line err">[${new Date().toLocaleTimeString()}] ALERT: Raised low stock warnings on raw kitchen supply inventory!</div>`;
  
  criticals.forEach(c => {
    const isZero = c.quantity === 0;
    const levelStr = isZero ? 'CRITICAL SHUTDOWN' : 'WARNING';
    const classStr = isZero ? 'err' : 'warn';
    
    lines += `
      <div class="terminal-line ${classStr}">[${new Date().toLocaleTimeString()}] ${levelStr}: ingredient "${c.name}" fell below safe levels! Current count: ${c.quantity} ${c.unit} (Safety margin: ${c.reorderLevel}). Please restock!</div>
    `;
  });

  terminal.innerHTML = lines;
}

// ==========================================
// 9. HELPER NOTIFICATIONS TOAST BANNER
// ==========================================
function showNotification(message, type = 'success') {
  const container = document.getElementById('alert-banner-container');
  
  const banner = document.createElement('div');
  banner.className = `alert-banner ${type}`;

  const iconMap = {
    success: '✅',
    warning: '⚠️',
    danger: '🚨'
  };

  banner.innerHTML = `
    <span class="alert-banner-icon">${iconMap[type]}</span>
    <span class="alert-banner-text">${message}</span>
    <button class="alert-banner-close">✕</button>
  `;

  // Close button click
  banner.querySelector('.alert-banner-close').onclick = () => {
    banner.remove();
  };

  container.appendChild(banner);

  // Auto-remove banner after 4 seconds
  setTimeout(() => {
    banner.remove();
  }, 4000);
}
