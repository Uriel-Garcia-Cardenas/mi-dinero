// src/js/info.js
// Pantalla 2: Dashboard del espacio

import { listarMovimientos, listarCategorias, eliminarMovimiento } from "./db.js";

// ---------- Constantes ----------
const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio",
               "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const MESES_CORTOS = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
const DIAS = ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];

// ---------- Estado ----------
let els = {};
let onBack = null;
let onNuevaCaptura = null;
let flashTimer = null;

const estado = {
  espacio: null,
  movimientos: [],
  categorias: [],
  vista: "mes",
  fechaRef: new Date(),
  filtroCategoria: ""
};

// ---------- Helpers ----------
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function formatoNum(n) {
  return new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(Math.round(n || 0));
}

function fechaDeMov(m) {
  return m.fecha?.toDate ? m.fecha.toDate() : new Date(m.fecha);
}

function startOfDay(d) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function endOfDay(d)   { const x = new Date(d); x.setHours(23,59,59,999); return x; }

function startOfWeek(d) {
  const x = startOfDay(d);
  const day = x.getDay();
  x.setDate(x.getDate() + (day === 0 ? -6 : 1 - day));
  return x;
}
function endOfWeek(d) {
  const x = startOfWeek(d);
  x.setDate(x.getDate() + 6);
  return endOfDay(x);
}
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
function endOfMonth(d)   { return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999); }
function startOfYear(d)  { return new Date(d.getFullYear(), 0, 1); }
function endOfYear(d)    { return new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999); }

function getRangoVista() {
  const { vista, fechaRef } = estado;
  switch (vista) {
    case "dia":    return { start: startOfDay(fechaRef), end: endOfDay(fechaRef) };
    case "semana": return { start: startOfWeek(fechaRef), end: endOfWeek(fechaRef) };
    case "mes":    return { start: startOfMonth(fechaRef), end: endOfMonth(fechaRef) };
    case "ano":    return { start: startOfYear(fechaRef), end: endOfYear(fechaRef) };
  }
}

function getLabelVista() {
  const { vista, fechaRef } = estado;
  switch (vista) {
    case "dia": {
      return `${DIAS[fechaRef.getDay()]} ${fechaRef.getDate()} ${MESES_CORTOS[fechaRef.getMonth()]} ${fechaRef.getFullYear()}`;
    }
    case "semana": {
      const s = startOfWeek(fechaRef);
      const e = endOfWeek(fechaRef);
      return `${s.getDate()}–${e.getDate()} ${MESES_CORTOS[e.getMonth()]} ${e.getFullYear()}`;
    }
    case "mes": return `${MESES[fechaRef.getMonth()]} ${fechaRef.getFullYear()}`;
    case "ano": return `${fechaRef.getFullYear()}`;
  }
}

function navegar(dir) {
  const d = new Date(estado.fechaRef);
  switch (estado.vista) {
    case "dia":    d.setDate(d.getDate() + dir); break;
    case "semana": d.setDate(d.getDate() + dir * 7); break;
    case "mes":    d.setMonth(d.getMonth() + dir); break;
    case "ano":    d.setFullYear(d.getFullYear() + dir); break;
  }
  estado.fechaRef = d;
  renderTodo();
}

function sumar(items) {
  let ingresos = 0, gastos = 0;
  items.forEach(m => {
    const v = Number(m.monto) || 0;
    if (m.tipo === "ingreso") ingresos += v;
    else gastos += v;
  });
  return { ingresos, gastos };
}

// ---------- Init ----------
export function initInfo({ onBack: onB, onNuevaCaptura: onN } = {}) {
  onBack = onB || null;
  onNuevaCaptura = onN || null;
  cacheDom();
  bindEvents();
}

function cacheDom() {
  els = {
    screen:      document.getElementById("screen-info"),
    nombre:      document.getElementById("info-nombre"),
    tipo:        document.getElementById("info-tipo"),
    btnNuevo:    document.getElementById("btn-nuevo-mov"),
    btnVolver:   document.getElementById("btn-volver-info"),
    flash:       document.getElementById("info-flash"),
    vistaBtns:   document.querySelectorAll(".vista-btn"),
    btnPrev:     document.getElementById("btn-prev-fecha"),
    btnNext:     document.getElementById("btn-next-fecha"),
    fechaLabel:  document.getElementById("info-fecha-label"),
    kpis:        document.getElementById("info-kpis"),
    chart:       document.getElementById("info-chart"),
    filtro:      document.getElementById("select-filtro-categoria"),
    lista:       document.getElementById("info-lista")
  };
}

function bindEvents() {
  els.btnVolver?.addEventListener("click", () => onBack?.());
  els.btnNuevo?.addEventListener("click", () => onNuevaCaptura?.());
  els.btnPrev?.addEventListener("click", () => navegar(-1));
  els.btnNext?.addEventListener("click", () => navegar(1));

  els.vistaBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const v = btn.dataset.vista;
      if (v === estado.vista) return;
      estado.vista = v;
      els.vistaBtns.forEach(b => b.classList.toggle("active", b === btn));
      renderTodo();
    });
  });

  els.filtro?.addEventListener("change", () => {
    estado.filtroCategoria = els.filtro.value;
    renderTodo();
  });

  els.lista?.addEventListener("click", handleListaClick);
}

// ---------- API pública ----------
export async function abrirInfo(espacio, { flash = null, fechaRef = null } = {}) {
  estado.espacio = espacio;
  estado.vista = "mes";
  estado.fechaRef = fechaRef || new Date();
  estado.filtroCategoria = "";
  estado.movimientos = [];
  estado.categorias = [];

  if (els.nombre) els.nombre.textContent = `${espacio.icono || "📁"} ${espacio.nombre}`;
  if (els.tipo) {
    els.tipo.textContent = { personal: "Personal", negocio: "Negocio", compartido: "Compartido" }[espacio.tipo] || espacio.tipo;
    els.tipo.style.color = espacio.color || "";
  }

  els.vistaBtns.forEach(b => b.classList.toggle("active", b.dataset.vista === "mes"));

  try {
    const [movs, cats] = await Promise.all([
      listarMovimientos(espacio.id),
      listarCategorias(espacio.id)
    ]);
    estado.movimientos = movs;
    estado.categorias = cats;
  } catch (err) {
    console.error("Error cargando info:", err);
    if (els.lista) {
      els.lista.innerHTML = `<div class="error-box">No se pudo cargar: ${escapeHtml(err.message)}</div>`;
    }
    return;
  }

  renderFiltro();
  renderTodo();

  if (flash) mostrarFlash(flash);
}

// ---------- Flash ----------
function mostrarFlash(flash) {
  if (!els.flash) return;
  const signo = flash.tipo === "ingreso" ? "+" : "−";
  const etiqueta = flash.tipo === "ingreso" ? "de ingreso" : "de gasto";
  const plural = flash.cantidad !== 1 ? "s" : "";
  els.flash.textContent = `✅ ${flash.cantidad} movimiento${plural} ${etiqueta} · ${signo}$${formatoNum(flash.total)}`;
  els.flash.classList.remove("hidden");
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => els.flash?.classList.add("hidden"), 4000);
}

// ---------- Filtro ----------
function renderFiltro() {
  if (!els.filtro) return;
  const grupos = { ingreso: [], gasto: [] };
  estado.categorias.forEach(c => {
    if (!grupos[c.tipo]) grupos[c.tipo] = [];
    grupos[c.tipo].push(c);
  });

  let html = `<option value="">Todas las categorías</option>`;
  if (grupos.gasto.length) {
    html += `<optgroup label="Gastos">`;
    grupos.gasto.forEach(c =>
      html += `<option value="${escapeHtml(c.nombre)}">${c.icono || "•"} ${escapeHtml(c.nombre)}</option>`);
    html += `</optgroup>`;
  }
  if (grupos.ingreso.length) {
    html += `<optgroup label="Ingresos">`;
    grupos.ingreso.forEach(c =>
      html += `<option value="${escapeHtml(c.nombre)}">${c.icono || "•"} ${escapeHtml(c.nombre)}</option>`);
    html += `</optgroup>`;
  }

  els.filtro.innerHTML = html;
  els.filtro.value = estado.filtroCategoria;
}

// ---------- Render principal ----------
function renderTodo() {
  const { start, end } = getRangoVista();
  const filtrados = estado.movimientos.filter(m => {
    const d = fechaDeMov(m);
    if (d < start || d > end) return false;
    if (estado.filtroCategoria && m.categoria !== estado.filtroCategoria) return false;
    return true;
  });

  if (els.fechaLabel) els.fechaLabel.textContent = getLabelVista();
  renderKPIs(filtrados);
  renderChart(filtrados);
  renderLista(filtrados);
}

function renderKPIs(movs) {
  if (!els.kpis) return;
  const { ingresos, gastos } = sumar(movs);
  const balance = ingresos - gastos;
  const balClass = balance >= 0 ? "stat-ingreso" : "stat-gasto";
  const sign = balance >= 0 ? "+" : "−";

  els.kpis.innerHTML = `
    <div class="kpi">
      <span class="kpi-label">Ingresos</span>
      <span class="kpi-value stat-ingreso">$${formatoNum(ingresos)}</span>
    </div>
    <div class="kpi">
      <span class="kpi-label">Gastos</span>
      <span class="kpi-value stat-gasto">$${formatoNum(gastos)}</span>
    </div>
    <div class="kpi">
      <span class="kpi-label">Balance</span>
      <span class="kpi-value ${balClass}">${sign}$${formatoNum(Math.abs(balance))}</span>
    </div>
    <div class="kpi">
      <span class="kpi-label">Movim.</span>
      <span class="kpi-value stat-neutral">${movs.length}</span>
    </div>
  `;
}

// ---------- Chart ----------
function renderChart(movs) {
  if (!els.chart) return;
  const { vista, fechaRef } = estado;
  let points = [];

  if (vista === "dia") {
    points = Array.from({ length: 6 }, (_, i) => ({ label: `${i*4}h`, ingresos: 0, gastos: 0 }));
    movs.forEach(m => {
      const d = fechaDeMov(m);
      const block = Math.min(5, Math.floor(d.getHours() / 4));
      const v = Number(m.monto) || 0;
      if (m.tipo === "ingreso") points[block].ingresos += v;
      else points[block].gastos += v;
    });
  } else if (vista === "semana") {
    const start = startOfWeek(fechaRef);
    points = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      return { label: DIAS[d.getDay()], ingresos: 0, gastos: 0 };
    });
    movs.forEach(m => {
      const d = fechaDeMov(m);
      const idx = Math.round((startOfDay(d) - start) / (24*60*60*1000));
      if (idx >= 0 && idx < 7) {
        const v = Number(m.monto) || 0;
        if (m.tipo === "ingreso") points[idx].ingresos += v;
        else points[idx].gastos += v;
      }
    });
  } else if (vista === "mes") {
    const lastDay = new Date(fechaRef.getFullYear(), fechaRef.getMonth() + 1, 0).getDate();
    let ws = 1;
    while (ws <= lastDay) {
      const we = Math.min(ws + 6, lastDay);
      points.push({ label: `${ws}-${we}`, ingresos: 0, gastos: 0 });
      ws = we + 1;
    }
    movs.forEach(m => {
      const d = fechaDeMov(m);
      const idx = Math.floor((d.getDate() - 1) / 7);
      const v = Number(m.monto) || 0;
      if (points[idx]) {
        if (m.tipo === "ingreso") points[idx].ingresos += v;
        else points[idx].gastos += v;
      }
    });
  } else if (vista === "ano") {
    points = Array.from({ length: 12 }, (_, i) => ({ label: MESES_CORTOS[i], ingresos: 0, gastos: 0 }));
    movs.forEach(m => {
      const d = fechaDeMov(m);
      const v = Number(m.monto) || 0;
      if (m.tipo === "ingreso") points[d.getMonth()].ingresos += v;
      else points[d.getMonth()].gastos += v;
    });
  }

  const maxVal = Math.max(1, ...points.map(p => Math.max(p.ingresos, p.gastos)));
  const W = 600, H = 180, pad = { top: 12, right: 12, bottom: 28, left: 12 };
  const chartW = W - pad.left - pad.right;
  const chartH = H - pad.top - pad.bottom;
  const groupW = chartW / Math.max(1, points.length);
  const barW = Math.max(6, Math.min(18, groupW * 0.35));

  let svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" class="chart-svg" role="img" aria-label="Gráfica de ingresos y gastos">`;
  svg += `<line x1="${pad.left}" y1="${H - pad.bottom}" x2="${W - pad.right}" y2="${H - pad.bottom}" stroke="#e4e7eb" stroke-width="1"/>`;

  points.forEach((p, i) => {
    const cx = pad.left + i * groupW + groupW / 2;
    const inH = (p.ingresos / maxVal) * chartH;
    const outH = (p.gastos / maxVal) * chartH;

    if (inH > 0.5) {
      svg += `<rect x="${cx - barW - 1}" y="${H - pad.bottom - inH}" width="${barW}" height="${inH}" fill="#16a34a" rx="2"/>`;
    }
    if (outH > 0.5) {
      svg += `<rect x="${cx + 1}" y="${H - pad.bottom - outH}" width="${barW}" height="${outH}" fill="#dc2626" rx="2"/>`;
    }
    svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#6b7280">${escapeHtml(p.label)}</text>`;
  });

  svg += "</svg>";
  els.chart.innerHTML = svg;
}

// ---------- Lista ----------
function renderLista(movs) {
  if (!els.lista) return;

  if (!movs.length) {
    const sufijo = estado.filtroCategoria ? " con esta categoría" : "";
    els.lista.innerHTML = `<div class="info-empty">No hay movimientos en este periodo${sufijo}.</div>`;
    return;
  }

  const { vista } = estado;

  if (vista === "dia") {
    const sorted = [...movs].sort((a, b) => fechaDeMov(b) - fechaDeMov(a));
    els.lista.innerHTML = `<div class="info-list-flat">${sorted.map(renderMovItem).join("")}</div>`;
    return;
  }

  if (vista === "ano") {
    const byMonth = new Map();
    movs.forEach(m => {
      const d = fechaDeMov(m);
      const k = d.getMonth();
      if (!byMonth.has(k)) byMonth.set(k, []);
      byMonth.get(k).push(m);
    });
    const sorted = Array.from(byMonth.entries()).sort((a, b) => b[0] - a[0]);
    els.lista.innerHTML = sorted.map(([month, items]) => {
      const { ingresos, gastos } = sumar(items);
      return renderGrupo({ title: MESES[month], ingresos, gastos, items });
    }).join("");
    return;
  }

  // SEMANA o MES: agrupar por día
  const byDay = new Map();
  movs.forEach(m => {
    const d = fechaDeMov(m);
    const k = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    if (!byDay.has(k)) byDay.set(k, { date: d, items: [] });
    byDay.get(k).items.push(m);
  });
  const sorted = Array.from(byDay.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  els.lista.innerHTML = sorted.map(([, { date, items }]) => {
    const { ingresos, gastos } = sumar(items);
    return renderGrupo({
      title: `${DIAS[date.getDay()]} ${date.getDate()} ${MESES_CORTOS[date.getMonth()]}`,
      ingresos, gastos, items
    });
  }).join("");
}

function renderGrupo({ title, ingresos, gastos, items }) {
  const balance = ingresos - gastos;
  const balClass = balance >= 0 ? "stat-ingreso" : "stat-gasto";
  const sign = balance >= 0 ? "+" : "−";
  return `
    <details class="info-grupo" open>
      <summary class="info-grupo-header">
        <span class="grupo-titulo">${escapeHtml(title)}</span>
        <span class="grupo-balance ${balClass}">${sign}$${formatoNum(Math.abs(balance))}</span>
      </summary>
      <div class="info-grupo-body">
        ${items.map(renderMovItem).join("")}
      </div>
    </details>
  `;
}

function renderMovItem(m) {
  const d = fechaDeMov(m);
  const hora = `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
  const cat = estado.categorias.find(c => c.nombre === m.categoria);
  const icono = cat?.icono || "•";
  const esIngreso = m.tipo === "ingreso";
  const sign = esIngreso ? "+" : "−";
  const cls = esIngreso ? "stat-ingreso" : "stat-gasto";
  return `
    <div class="mov-item">
      <span class="mov-dot ${cls}"></span>
      <span class="mov-icono">${icono}</span>
      <div class="mov-info">
        <span class="mov-desc">${escapeHtml(m.descripcion || m.categoria)}</span>
        <span class="mov-meta">${escapeHtml(m.categoria)} · ${hora}</span>
      </div>
      <span class="mov-monto ${cls}">${sign}$${formatoNum(m.monto)}</span>
      <button type="button" class="mov-delete" data-id="${m.id}" title="Eliminar">✕</button>
    </div>
  `;
}

// ---------- Eliminar ----------
function handleListaClick(e) {
  const btn = e.target.closest(".mov-delete");
  if (!btn) return;
  e.stopPropagation();
  const id = btn.dataset.id;
  if (!id) return;
  if (!confirm("¿Eliminar este movimiento?")) return;
  eliminarYRefrescar(id);
}

async function eliminarYRefrescar(id) {
  try {
    await eliminarMovimiento(estado.espacio.id, id);
    estado.movimientos = estado.movimientos.filter(m => m.id !== id);
    renderTodo();
  } catch (err) {
    alert("No se pudo eliminar: " + (err.code || err.message));
  }
}