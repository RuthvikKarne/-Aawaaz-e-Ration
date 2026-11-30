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

  // State cache for interactive hover redraws
  let currentStats = null;
  let hoveredStockBar = null;      // { gIdx, bIdx, shopName, itemLabel, val, color, x, y, w, h }
  let hoveredCategorySlice = null; // { idx, key, val, pct, color }
  let hoveredDispatchedBar = null; // { idx, label, val, color, x, y, w, h }

  // Tooltip DOM helper
  function getOrCreateTooltip(canvas) {
    const parent = canvas.parentElement;
    let tip = parent.querySelector('.chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tooltip';
      parent.appendChild(tip);
    }
    return tip;
  }

  function showTooltip(canvas, x, y, html) {
    const tip = getOrCreateTooltip(canvas);
    tip.innerHTML = html;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.classList.add('visible');
  }

  function hideTooltip(canvas) {
    const tip = canvas.parentElement.querySelector('.chart-tooltip');
    if (tip) {
      tip.classList.remove('visible');
    }
  }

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
  let stockHitRegions = [];
  function drawStockChart(shops) {
    if (!shops) return;
    const { ctx, width, height } = setupCanvas(el.stockCanvas);
    ctx.clearRect(0, 0, width, height);

    const shopNames = Object.keys(shops);
    if (!shopNames.length) return;

    stockHitRegions = [];

    const padding = { top: 20, right: 40, bottom: 25, left: 110 };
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

      // Group hover background highlight
      const isGroupHovered = hoveredStockBar && hoveredStockBar.gIdx === gIdx;
      if (isGroupHovered) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.beginPath();
        ctx.roundRect(padding.left - 105, groupY - 4, chartW + 140, barHeight * 3 + 14, 6);
        ctx.fill();
      }

      // Label
      ctx.fillStyle = isGroupHovered ? '#ffffff' : '#94a3b8';
      ctx.font = isGroupHovered ? '700 11px system-ui, sans-serif' : '600 11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const truncatedName = shopName.length > 13 ? shopName.slice(0, 12) + '…' : shopName;
      ctx.fillText(truncatedName, padding.left - 10, groupY + barHeight * 1.5 + 3);

      const items = [
        { key: 'Rice', val: stock.rice_kg || 0, color: colors.rice },
        { key: 'Wheat', val: stock.wheat_kg || 0, color: colors.wheat },
        { key: 'Sugar', val: stock.sugar_kg || 0, color: colors.sugar }
      ];

      items.forEach((item, bIdx) => {
        const barY = groupY + bIdx * (barHeight + 3);
        const barW = Math.max(3, (item.val / maxStock) * chartW);
        const isBarHovered = hoveredStockBar && hoveredStockBar.gIdx === gIdx && hoveredStockBar.bIdx === bIdx;

        // Record hit region
        stockHitRegions.push({
          gIdx,
          bIdx,
          shopName,
          itemLabel: item.key,
          val: item.val,
          color: item.color,
          x: padding.left,
          y: barY,
          w: chartW,
          barW,
          h: barHeight
        });

        // Bar slot track
        ctx.fillStyle = isBarHovered ? '#334155' : '#1e293b';
        ctx.beginPath();
        ctx.roundRect(padding.left, barY, chartW, barHeight, 3);
        ctx.fill();

        // Bar fill with hover glow
        ctx.save();
        if (isBarHovered) {
          ctx.shadowColor = item.color;
          ctx.shadowBlur = 10;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(padding.left, barY - 1, barW + 1, barHeight + 2, 4);
          ctx.fill();
        }

        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.roundRect(padding.left, barY, barW, barHeight, 3);
        ctx.fill();
        ctx.restore();

        // Bar value
        ctx.fillStyle = isBarHovered ? '#ffffff' : '#cbd5e1';
        ctx.font = isBarHovered ? '800 11px monospace' : '700 10px monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${item.val}kg`, padding.left + barW + 6, barY + barHeight / 2);
      });
    });
  }

  // Draw Pie / Doughnut Chart (Beneficiary Categories)
  let categoryHitSlices = [];
  function drawCategoryChart(categories) {
    if (!categories) return;
    const { ctx, width, height } = setupCanvas(el.categoryCanvas);
    ctx.clearRect(0, 0, width, height);

    const keys = Object.keys(categories);
    const total = keys.reduce((acc, k) => acc + categories[k], 0);
    if (!total) return;

    categoryHitSlices = [];

    const colors = ['#fbbf24', '#34d399', '#38bdf8', '#a78bfa'];
    const centerX = width / 2;
    const centerY = height / 2;
    const baseRadius = Math.min(centerX, centerY) - 25;
    const innerRadius = baseRadius * 0.55;

    let startAngle = -Math.PI / 2;

    el.categoryLegend.innerHTML = '';

    keys.forEach((k, idx) => {
      const val = categories[k];
      const sliceAngle = (val / total) * (Math.PI * 2);
      const color = colors[idx % colors.length];
      const endAngle = startAngle + sliceAngle;
      const pct = Math.round((val / total) * 100);

      const isHovered = hoveredCategorySlice && hoveredCategorySlice.idx === idx;
      const radius = isHovered ? baseRadius + 6 : baseRadius;

      categoryHitSlices.push({
        idx,
        key: k,
        val,
        pct,
        color,
        startAngle,
        endAngle,
        centerX,
        centerY,
        innerRadius,
        outerRadius: baseRadius
      });

      // Draw doughnut segment with subtle pop-out on hover
      ctx.save();
      if (isHovered) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 14;
      }

      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, startAngle, endAngle);
      ctx.arc(centerX, centerY, isHovered ? innerRadius - 2 : innerRadius, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();

      if (isHovered) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
      ctx.restore();

      // Legend entry with hover link
      const span = document.createElement('span');
      span.className = `flex items-center gap-1.5 transition-all duration-200 cursor-pointer ${isHovered ? 'scale-105 font-black text-white' : 'text-slate-300'}`;
      span.innerHTML = `<span class="w-3 h-3 rounded-full transition-transform ${isHovered ? 'ring-2 ring-white scale-125' : ''}" style="background:${color}"></span> ${k} (${pct}%)`;
      span.addEventListener('mouseenter', () => {
        hoveredCategorySlice = categoryHitSlices[idx];
        drawCategoryChart(currentStats ? currentStats.category_breakdown : categories);
        showTooltip(el.categoryCanvas, centerX, centerY - innerRadius, `<strong>${k}</strong>: ${val} households (${pct}%)`);
      });
      span.addEventListener('mouseleave', () => {
        hoveredCategorySlice = null;
        drawCategoryChart(currentStats ? currentStats.category_breakdown : categories);
        hideTooltip(el.categoryCanvas);
      });
      el.categoryLegend.appendChild(span);

      startAngle = endAngle;
    });

    // Center text
    if (hoveredCategorySlice) {
      ctx.fillStyle = hoveredCategorySlice.color;
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${hoveredCategorySlice.val}`, centerX, centerY - 8);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(hoveredCategorySlice.key, centerX, centerY + 12);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10px monospace';
      ctx.fillText(`${hoveredCategorySlice.pct}% of total`, centerX, centerY + 25);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${total}`, centerX, centerY - 6);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText('Cards Seeded', centerX, centerY + 12);
    }
  }

  // Draw Dispatched Commodities Chart
  let dispatchedHitRegions = [];
  function drawDispatchedChart(distributed) {
    if (!distributed) return;
    const { ctx, width, height } = setupCanvas(el.dispatchedCanvas);
    ctx.clearRect(0, 0, width, height);

    const labels = ['Rice (चावल)', 'Wheat (गेहूं)', 'Sugar (चीनी)'];
    const values = [distributed.rice || 0, distributed.wheat || 0, distributed.sugar || 0];
    const colors = ['#fbbf24', '#facc15', '#38bdf8'];

    dispatchedHitRegions = [];

    const padding = { top: 25, right: 30, bottom: 40, left: 50 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxVal = Math.max(30, ...values) * 1.25;
    const barWidth = Math.min(50, chartW / 5);
    const spacing = chartW / values.length;

    // Draw grid horizontal lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
      const yLine = height - padding.bottom - (chartH / 3) * i;
      ctx.beginPath();
      ctx.moveTo(padding.left, yLine);
      ctx.lineTo(width - padding.right, yLine);
      ctx.stroke();
    }

    // Draw baseline
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padding.left, height - padding.bottom);
    ctx.lineTo(width - padding.right, height - padding.bottom);
    ctx.stroke();

    values.forEach((val, idx) => {
      const barH = (val / maxVal) * chartH;
      const x = padding.left + idx * spacing + (spacing - barWidth) / 2;
      const y = height - padding.bottom - barH;
      const isHovered = hoveredDispatchedBar && hoveredDispatchedBar.idx === idx;

      dispatchedHitRegions.push({
        idx,
        label: labels[idx],
        val,
        color: colors[idx],
        x,
        y,
        w: barWidth,
        h: barH
      });

      // Hover glow and bar draw
      ctx.save();
      if (isHovered) {
        ctx.shadowColor = colors[idx];
        ctx.shadowBlur = 15;
        // Background column highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.fillRect(x - 12, padding.top, barWidth + 24, chartH);
      }

      ctx.fillStyle = colors[idx];
      ctx.beginPath();
      ctx.roundRect(x, isHovered ? y - 3 : y, barWidth, isHovered ? barH + 3 : barH, [5, 5, 0, 0]);
      ctx.fill();

      if (isHovered) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
      ctx.restore();

      // Bar value
      ctx.fillStyle = isHovered ? '#ffffff' : '#f8fafc';
      ctx.font = isHovered ? '900 13px monospace' : '700 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${val} kg`, x + barWidth / 2, (isHovered ? y - 12 : y - 8));

      // Label
      ctx.fillStyle = isHovered ? '#ffffff' : '#94a3b8';
      ctx.font = isHovered ? '700 12px system-ui, sans-serif' : '600 11px system-ui, sans-serif';
      ctx.fillText(labels[idx], x + barWidth / 2, height - padding.bottom + 18);
    });
  }

  // --- Attach Interactive Hover Listeners ---

  // 1. Stock Chart Hover
  el.stockCanvas.addEventListener('mousemove', (e) => {
    const rect = el.stockCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    let found = null;
    for (const r of stockHitRegions) {
      // Hit test vertical bar band or entire row width
      if (mouseX >= r.x && mouseX <= r.x + r.w && mouseY >= r.y - 2 && mouseY <= r.y + r.h + 2) {
        found = r;
        break;
      }
    }

    if (found !== hoveredStockBar) {
      hoveredStockBar = found;
      drawStockChart(currentStats ? currentStats.shops : {});
    }

    if (found) {
      el.stockCanvas.style.cursor = 'pointer';
      showTooltip(
        el.stockCanvas,
        mouseX,
        mouseY,
        `<strong>${found.shopName}</strong><br/><span style="color:${found.color}">●</span> ${found.itemLabel}: <strong>${found.val} kg</strong> available`
      );
    } else {
      el.stockCanvas.style.cursor = 'default';
      hideTooltip(el.stockCanvas);
    }
  });

  el.stockCanvas.addEventListener('mouseleave', () => {
    if (hoveredStockBar) {
      hoveredStockBar = null;
      drawStockChart(currentStats ? currentStats.shops : {});
    }
    el.stockCanvas.style.cursor = 'default';
    hideTooltip(el.stockCanvas);
  });

  // 2. Beneficiary Doughnut Chart Hover
  el.categoryCanvas.addEventListener('mousemove', (e) => {
    const rect = el.categoryCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    let found = null;
    for (const s of categoryHitSlices) {
      const dx = mouseX - s.centerX;
      const dy = mouseY - s.centerY;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist >= s.innerRadius - 4 && dist <= s.outerRadius + 10) {
        let angle = Math.atan2(dy, dx);
        // Normalize angle to [-PI/2, 3PI/2] matching startAngle
        if (angle < -Math.PI / 2) {
          angle += Math.PI * 2;
        }

        let sliceStart = s.startAngle;
        let sliceEnd = s.endAngle;
        if (angle >= sliceStart && angle <= sliceEnd) {
          found = s;
          break;
        }
      }
    }

    if (found !== hoveredCategorySlice) {
      hoveredCategorySlice = found;
      drawCategoryChart(currentStats ? currentStats.category_breakdown : {});
    }

    if (found) {
      el.categoryCanvas.style.cursor = 'pointer';
      showTooltip(
        el.categoryCanvas,
        mouseX,
        mouseY,
        `<strong>${found.key}</strong><br/><span style="color:${found.color}">●</span> ${found.val} cards (${found.pct}%)`
      );
    } else {
      el.categoryCanvas.style.cursor = 'default';
      hideTooltip(el.categoryCanvas);
    }
  });

  el.categoryCanvas.addEventListener('mouseleave', () => {
    if (hoveredCategorySlice) {
      hoveredCategorySlice = null;
      drawCategoryChart(currentStats ? currentStats.category_breakdown : {});
    }
    el.categoryCanvas.style.cursor = 'default';
    hideTooltip(el.categoryCanvas);
  });

  // 3. Dispatched Commodities Bar Chart Hover
  el.dispatchedCanvas.addEventListener('mousemove', (e) => {
    const rect = el.dispatchedCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    let found = null;
    for (const r of dispatchedHitRegions) {
      // Hit test around the column area
      if (mouseX >= r.x - 10 && mouseX <= r.x + r.w + 10 && mouseY >= r.y - 10 && mouseY <= rect.height - 30) {
        found = r;
        break;
      }
    }

    if (found !== hoveredDispatchedBar) {
      hoveredDispatchedBar = found;
      drawDispatchedChart(currentStats ? currentStats.total_distributed : {});
    }

    if (found) {
      el.dispatchedCanvas.style.cursor = 'pointer';
      showTooltip(
        el.dispatchedCanvas,
        found.x + found.w / 2,
        found.y,
        `<strong>${found.label}</strong><br/><span style="color:${found.color}">●</span> Total Dispatched: <strong>${found.val} kg</strong>`
      );
    } else {
      el.dispatchedCanvas.style.cursor = 'default';
      hideTooltip(el.dispatchedCanvas);
    }
  });

  el.dispatchedCanvas.addEventListener('mouseleave', () => {
    if (hoveredDispatchedBar) {
      hoveredDispatchedBar = null;
      drawDispatchedChart(currentStats ? currentStats.total_distributed : {});
    }
    el.dispatchedCanvas.style.cursor = 'default';
    hideTooltip(el.dispatchedCanvas);
  });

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
      block.className = 'space-y-2 p-2 rounded-xl bg-slate-950/40 border border-white/5 hover:border-amber-400/20 transition';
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
          <div class="forecast-item space-y-1">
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
      card.className = 'bg-slate-950 border border-slate-800 hover:border-amber-400/40 hover:-translate-y-0.5 transition duration-200 rounded-xl p-4 space-y-3 shadow-md';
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

      currentStats = stats;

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