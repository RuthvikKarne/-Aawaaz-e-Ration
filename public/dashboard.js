(() => {
  // DOM Elements
  const el = {
    kpiBeneficiaries: document.getElementById('kpi-beneficiaries'),
    kpiTransactions: document.getElementById('kpi-transactions'),
    kpiShops: document.getElementById('kpi-shops'),
    kpiShopsSub: document.getElementById('kpi-shops-sub'),
    kpiAlerts: document.getElementById('kpi-alerts'),
    alertsBanner: document.getElementById('alerts-banner'),
    alertsText: document.getElementById('alerts-text'),
    refreshBtn: document.getElementById('refresh-dashboard-btn'),
    categoryLegend: document.getElementById('category-legend'),
    forecastBarsContainer: document.getElementById('forecast-bars-container'),
    shopsGeoCards: document.getElementById('shops-geo-cards'),
    stockCanvas: document.getElementById('stock-chart'),
    categoryCanvas: document.getElementById('category-chart'),
    dispatchedCanvas: document.getElementById('dispatched-chart')
  };

  // Canvas DPI Fixer
  function setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    return { ctx, width: rect.width, height: rect.height };
  }

  // Draw Horizontal Grouped Bar Chart (Stock Levels by Shop)
  function drawStockChart(shops) {
    const { ctx, width, height } = setupCanvas(el.stockCanvas);
    ctx.clearRect(0, 0, width, height);

    const shopNames = Object.keys(shops);
    if (!shopNames.length) return;

    const padding = { top: 20, right: 35, bottom: 25, left: 110 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    // Find max stock
    let maxStock = 100;
    shopNames.forEach(name => {
      const s = shops[name].stock || {};
      maxStock = Math.max(maxStock, s.rice_kg || 0, s.wheat_kg || 0, s.sugar_kg || 0);
    });
    maxStock = Math.ceil(maxStock / 100) * 100;

    const groupHeight = chartH / shopNames.length;
    const barHeight = Math.min(14, (groupHeight - 12) / 3);

    const colors = {
      rice: '#fbbf24',
      wheat: '#facc15',
      sugar: '#38bdf8'
    };

    shopNames.forEach((shopName, gIdx) => {
      const shop = shops[shopName];
      const stock = shop.stock || {};
      const groupY = padding.top + gIdx * groupHeight + (groupHeight - barHeight * 3 - 6) / 2;

      // Label
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const truncatedName = shopName.length > 13 ? shopName.slice(0, 12) + '…' : shopName;
      ctx.fillText(truncatedName, padding.left - 10, groupY + barHeight * 1.5 + 3);

      const items = [
        { val: stock.rice_kg || 0, color: colors.rice },
        { val: stock.wheat_kg || 0, color: colors.wheat },
        { val: stock.sugar_kg || 0, color: colors.sugar }
      ];

      items.forEach((item, bIdx) => {
        const barY = groupY + bIdx * (barHeight + 3);
        const barW = Math.max(3, (item.val / maxStock) * chartW);

        // Bar background
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.roundRect(padding.left, barY, chartW, barHeight, 3);
        ctx.fill();

        // Bar fill
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.roundRect(padding.left, barY, barW, barHeight, 3);
        ctx.fill();

        // Bar value
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${item.val}kg`, padding.left + barW + 5, barY + barHeight / 2);
      });
    });
  }

  // Draw Pie / Doughnut Chart (Beneficiary Categories)
  function drawCategoryChart(categories) {
    const { ctx, width, height } = setupCanvas(el.categoryCanvas);
    ctx.clearRect(0, 0, width, height);

    const keys = Object.keys(categories);
    const total = keys.reduce((acc, k) => acc + categories[k], 0);
    if (!total) return;

    const colors = ['#fbbf24', '#34d399', '#38bdf8', '#a78bfa'];
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(centerX, centerY) - 25;
    const innerRadius = radius * 0.55;

    let startAngle = -Math.PI / 2;

    el.categoryLegend.innerHTML = '';

    keys.forEach((k, idx) => {
      const val = categories[k];
      const sliceAngle = (val / total) * (Math.PI * 2);
      const color = colors[idx % colors.length];

      // Draw doughnut segment
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, startAngle, startAngle + sliceAngle);
      ctx.arc(centerX, centerY, innerRadius, startAngle + sliceAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();

      // Legend entry
      const pct = Math.round((val / total) * 100);
      const span = document.createElement('span');
      span.className = 'flex items-center gap-1.5';
      span.innerHTML = `<span class="w-3 h-3 rounded-full" style="background:${color}"></span> ${k} (${pct}%)`;
      el.categoryLegend.appendChild(span);

      startAngle += sliceAngle;
    });

    // Center text
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${total}`, centerX, centerY - 6);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText('Cards Seeded', centerX, centerY + 12);
  }

  // Draw Dispatched Commodities Chart
  function drawDispatchedChart(distributed) {
    const { ctx, width, height } = setupCanvas(el.dispatchedCanvas);
    ctx.clearRect(0, 0, width, height);

    const labels = ['Rice (चावल)', 'Wheat (गेहूं)', 'Sugar (चीनी)'];
    const values = [distributed.rice || 0, distributed.wheat || 0, distributed.sugar || 0];
    const colors = ['#fbbf24', '#facc15', '#38bdf8'];

    const padding = { top: 20, right: 30, bottom: 40, left: 50 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxVal = Math.max(30, ...values) * 1.2;
    const barWidth = Math.min(50, chartW / 5);
    const spacing = chartW / values.length;

    // Draw baseline
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, height - padding.bottom);
    ctx.lineTo(width - padding.right, height - padding.bottom);
    ctx.stroke();

    values.forEach((val, idx) => {
      const barH = (val / maxVal) * chartH;
      const x = padding.left + idx * spacing + (spacing - barWidth) / 2;
      const y = height - padding.bottom - barH;

      // Bar fill
      ctx.fillStyle = colors[idx];
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, [4, 4, 0, 0]);
      ctx.fill();

      // Bar value
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${val} kg`, x + barWidth / 2, y - 8);

      // Label
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(labels[idx], x + barWidth / 2, height - padding.bottom + 18);
    });
  }

  // Render Runout Velocity Bars
  function renderForecast(forecastData) {
    el.forecastBarsContainer.innerHTML = '';
    const shops = Object.keys(forecastData);
    if (!shops.length) {
      el.forecastBarsContainer.innerHTML = '<p class="text-xs text-slate-500">No transactions recorded yet to forecast depletion velocity.</p>';
      return;
    }

    shops.forEach(shopName => {
      const comms = forecastData[shopName];
      const block = document.createElement('div');
      block.className = 'space-y-2';

      let innerHtml = `<div class="flex items-center justify-between text-xs font-bold text-slate-300">
        <span>🏪 ${shopName}</span>
        <span class="text-slate-500 text-[11px]">Estimated from sample history</span>
      </div>`;

      for (const [key, info] of Object.entries(comms)) {
        const days = info.days_remaining > 90 ? '90+' : info.days_remaining;
        const color = info.severity === 'CRITICAL' ? 'bg-rose-500' : info.severity === 'WARNING' ? 'bg-amber-400' : 'bg-emerald-400';
        const textCol = info.severity === 'CRITICAL' ? 'text-rose-400' : info.severity === 'WARNING' ? 'text-amber-300' : 'text-emerald-400';
        const pct = Math.min(100, Math.max(5, (info.days_remaining / 45) * 100));

        innerHtml += `
          <div class="space-y-1">
            <div class="flex justify-between text-[11px]">
              <span class="text-slate-400">${info.label} (${info.current_stock} kg)</span>
        <span class="font-bold ${textCol}">~${days} days (estimate)</span>
            </div>
            <div class="h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div class="h-full ${color} rounded-full transition-all duration-700" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      }

      block.innerHTML = innerHtml;
      el.forecastBarsContainer.appendChild(block);
    });
  }

  // Render Geographic Vector Cards
  function renderGeoCards(shops) {
    el.shopsGeoCards.innerHTML = '';
    for (const [name, shop] of Object.entries(shops)) {
      const qColor = shop.queue_count <= 2 ? 'emerald' : shop.queue_count <= 5 ? 'amber' : 'rose';
      const card = document.createElement('div');
      card.className = 'bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3';
      card.innerHTML = `
        <div class="flex items-start justify-between">
          <div>
            <h3 class="text-sm font-extrabold text-white">${name}</h3>
            <p class="text-xs text-slate-400">Shop ${shop.id} · ${shop.dealer_name}</p>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-${qColor}-500/20 text-${qColor}-300 border border-${qColor}-500/40">
            ${shop.status}
          </span>
        </div>

        <div class="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between text-xs">
          <span class="text-slate-400">Sample queue estimate</span>
          <span class="font-black text-${qColor}-400 text-sm">${shop.queue_count} people</span>
        </div>

        <div class="grid grid-cols-3 gap-1.5 text-center text-[11px]">
          <div class="bg-slate-900/80 p-1.5 rounded border border-slate-800">
            <div class="text-slate-400">Rice</div>
            <div class="font-bold text-amber-300">${shop.stock.rice_kg || 0}kg</div>
          </div>
          <div class="bg-slate-900/80 p-1.5 rounded border border-slate-800">
            <div class="text-slate-400">Wheat</div>
            <div class="font-bold text-yellow-300">${shop.stock.wheat_kg || 0}kg</div>
          </div>
          <div class="bg-slate-900/80 p-1.5 rounded border border-slate-800">
            <div class="text-slate-400">Sugar</div>
            <div class="font-bold text-sky-300">${shop.stock.sugar_kg || 0}kg</div>
          </div>
        </div>
      `;
      el.shopsGeoCards.appendChild(card);
    }
  }

  // Fetch and update all dashboard metrics
  async function loadDashboard() {
    try {
      const [statsRes, forecastRes, alertsRes] = await Promise.all([
        fetch('/api/dashboard/stats'),
        fetch('/api/forecast'),
        fetch('/api/alerts')
      ]);

      const stats = await statsRes.json();
      const forecast = await forecastRes.json();
      const alerts = await alertsRes.json();

      // KPI Numbers
      el.kpiBeneficiaries.textContent = stats.summary.total_beneficiaries || 0;
      el.kpiTransactions.textContent = stats.summary.total_transactions || 0;
      el.kpiShops.textContent = `${stats.summary.open_shops} / ${stats.summary.total_shops}`;
      el.kpiShopsSub.textContent = `${stats.summary.open_shops} Open Fair Price Depots`;
      el.kpiAlerts.textContent = alerts.count || 0;

      // Alerts Banner
      if (alerts.count > 0) {
        el.alertsBanner.classList.remove('hidden');
        el.alertsText.textContent = alerts.alerts.map(a => a.message).join(' | ');
      } else {
        el.alertsBanner.classList.add('hidden');
      }

      // Charts
      drawStockChart(stats.shops || {});
      drawCategoryChart(stats.category_breakdown || {});
      drawDispatchedChart(stats.total_distributed || {});
      renderForecast(forecast.forecast || {});
      renderGeoCards(stats.shops || {});
    } catch (err) {
      console.error('Failed to load dashboard:', err);
      const banner = document.getElementById('alerts-banner');
      const message = document.getElementById('alerts-text');
      if (banner && message) {
        banner.classList.remove('hidden');
        message.textContent = 'Could not load sample data. Check that the local demo server is running, then refresh.';
      }
    }
  }

  // Refresh trigger
  el.refreshBtn.addEventListener('click', () => {
    el.refreshBtn.classList.add('animate-spin');
    loadDashboard().finally(() => {
      setTimeout(() => el.refreshBtn.classList.remove('animate-spin'), 400);
    });
  });

  // Re-draw on window resize
  window.addEventListener('resize', () => {
    loadDashboard();
  });

  // Init
  loadDashboard();
})();
