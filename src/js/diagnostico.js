// src/js/diagnostico.js
// Pantalla 3: Diagnóstico automático del espacio

import {
  listarMovimientos,
  obtenerEspacio,
  actualizarMetaEspacio
} from "./db.js";

import {
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ---------- Estado ----------
let els = {};
let onBack = null;
let estado = {
  espacio: null,
  movimientos: []
};

// ---------- Helpers ----------
function fechaDeMov(m) {
  return m.fecha?.toDate ? m.fecha.toDate() : new Date(m.fecha);
}

function formatoNum(n) {
  return new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(Math.round(n || 0));
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function safeDiv(a, b) {
  return b > 0 ? a / b : 0;
}

// ---------- Cálculo del diagnóstico ----------
function calcularDiagnostico(movimientos) {
  const ahora = new Date();
  const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const finMes    = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59, 999);

  const delMes = movimientos.filter(m => {
    const f = fechaDeMov(m);
    return f >= inicioMes && f <= finMes;
  });

  // Totales del mes
  const ingresosMes = delMes
    .filter(m => m.tipo === "ingreso")
    .reduce((s, m) => s + (Number(m.monto) || 0), 0);
  const gastosMes = delMes
    .filter(m => m.tipo === "gasto")
    .reduce((s, m) => s + (Number(m.monto) || 0), 0);
  const balanceMes = ingresosMes - gastosMes;
  const tasaAhorro = safeDiv(balanceMes, ingresosMes);

  // Balance acumulado (para meta)
  const balanceTotal = movimientos.reduce((s, m) => {
    const v = Number(m.monto) || 0;
    return s + (m.tipo === "ingreso" ? v : -v);
  }, 0);

  // Por categoría (gastos del mes)
  const porCat = {};
  delMes.filter(m => m.tipo === "gasto").forEach(m => {
    const k = m.categoria || "(Sin categoría)";
    porCat[k] = (porCat[k] || 0) + (Number(m.monto) || 0);
  });

  const catsOrdenadas = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const maxCat = catsOrdenadas[0] || [null, 0];
  const concentracion = safeDiv(maxCat[1], gastosMes);

  const hormiga = porCat["Gastos hormiga"] || 0;
  const ratioHormiga = safeDiv(hormiga, gastosMes);

  const deudas = porCat["Deudas"] || 0;
  const ratioDeudas = safeDiv(deudas, gastosMes);

  // Días del mes
  const diasMes = finMes.getDate();
  const diaHoy = ahora.getDate();
  const diasRestantes = Math.max(0, diasMes - diaHoy);

  // Proyección
  const gastoProm   = diaHoy > 0 ? gastosMes   / diaHoy : 0;
  const ingresoProm = diaHoy > 0 ? ingresosMes / diaHoy : 0;
  const proyGastos   = gastoProm   * diasMes;
  const proyIngresos = ingresoProm * diasMes;
  const proyBalance  = proyIngresos - proyGastos;

  // ---------- Score (0–100) ----------
  let score = 50;

  // Tasa de ahorro (max +40 / min -20)
  if (ingresosMes > 0) {
    if (tasaAhorro >= 0.30)      score += 40;
    else if (tasaAhorro >= 0.20) score += 30;
    else if (tasaAhorro >= 0.10) score += 20;
    else if (tasaAhorro >= 0)    score += 10;
    else                          score -= 20;
  }

  // Deudas (max +20 / min -15)
  if (gastosMes > 0) {
    if (ratioDeudas === 0)        score += 20;
    else if (ratioDeudas < 0.10)  score += 15;
    else if (ratioDeudas < 0.25)  score += 5;
    else if (ratioDeudas < 0.40)  score -= 5;
    else                          score -= 15;
  }

  // Concentración (max +15 / min -5)
  if (gastosMes > 0) {
    if (concentracion < 0.30)     score += 15;
    else if (concentracion < 0.50) score += 8;
    else                          score -= 5;
  }

  // Gastos hormiga (max +10 / min -10)
  if (gastosMes > 0) {
    if (ratioHormiga < 0.05)      score += 10;
    else if (ratioHormiga < 0.15) score += 5;
    else                          score -= 10;
  }

  // Días restantes con balance positivo (+10)
  if (diasRestantes > 0 && balanceMes > 0) score += 10;

  // Penalización extra por balance negativo
  if (balanceMes < 0) score -= 10;

  score = Math.max(0, Math.min(100, Math.round(score)));

  return {
    ingresosMes, gastosMes, balanceMes, tasaAhorro,
    balanceTotal,
    porCat, catsOrdenadas, maxCat, concentracion,
    hormiga, ratioHormiga, deudas, ratioDeudas,
    diasMes, diaHoy, diasRestantes,
    proyGastos, proyIngresos, proyBalance,
    score,
    totalMovs: delMes.length
  };
}

function generarAlertas(d, espacio) {
  const alertas = [];

  if (d.totalMovs === 0) return alertas;

  // Balance negativo
  if (d.balanceMes < 0) {
    alertas.push({
      severidad: "danger",
      icono: "🚨",
      titulo: "Balance negativo",
      mensaje: `Estás gastando $${formatoNum(Math.abs(d.balanceMes))} más de lo que ingresas este mes.`,
      sugerencia: "Revisa tus gastos más grandes y ajusta el presupuesto."
    });
  }

  // Tasa de ahorro baja
  if (d.ingresosMes > 0 && d.tasaAhorro < 0.10) {
    alertas.push({
      severidad: "warning",
      icono: "📉",
      titulo: "Ahorro bajo",
      mensaje: `Estás ahorrando ${Math.round(d.tasaAhorro * 100)}% de tus ingresos. La meta recomendada es 20%.`,
      sugerencia: "Recorta un 10% de tus gastos variables este mes."
    });
  }

  // Deudas altas
  if (d.ratioDeudas > 0.30) {
    alertas.push({
      severidad: "danger",
      icono: "💳",
      titulo: "Deudas altas",
      mensaje: `Las deudas son el ${Math.round(d.ratioDeudas * 100)}% de tus gastos ($${formatoNum(d.deudas)}).`,
      sugerencia: "Prioriza pagar deudas antes de gastos no esenciales."
    });
  }

  // Gastos hormiga
  if (d.ratioHormiga > 0.15) {
    alertas.push({
      severidad: "warning",
      icono: "🍬",
      titulo: "Gastos hormiga altos",
      mensaje: `Los gastos hormiga son $${formatoNum(d.hormiga)} (${Math.round(d.ratioHormiga * 100)}% del total).`,
      sugerencia: "Pon un tope semanal y regístralos al momento para que no se te escapen."
    });
  }

  // Concentración
  if (d.concentracion > 0.40 && d.maxCat[0]) {
    alertas.push({
      severidad: "info",
      icono: "🎯",
      titulo: "Gasto concentrado",
      mensaje: `"${d.maxCat[0]}" representa el ${Math.round(d.concentracion * 100)}% de tus gastos.`,
      sugerencia: `Evalúa si puedes negociar o reducir esa categoría.`
    });
  }

  // Proyección negativa
  if (d.proyBalance < 0 && d.diasRestantes > 0) {
    alertas.push({
      severidad: "warning",
      icono: "⚠️",
      titulo: "Proyección a fin de mes",
      mensaje: `Al ritmo actual cerrarás el mes con $${formatoNum(Math.abs(d.proyBalance))} de déficit.`,
      sugerencia: `Tienes ${d.diasRestantes} días para frenar el gasto.`
    });
  }

  // Positivo: vamos bien
  if (d.balanceMes > 0 && d.tasaAhorro >= 0.20 && d.ratioDeudas < 0.15) {
    alertas.push({
      severidad: "success",
      icono: "✅",
      titulo: "Vas muy bien",
      mensaje: `Balance positivo de $${formatoNum(d.balanceMes)} y ahorro del ${Math.round(d.tasaAhorro * 100)}%.`,
      sugerencia: "Sigue así y considera invertir tu ahorro."
    });
  }

  // Ordenar: danger → warning → info → success
  const orden = { danger: 0, warning: 1, info: 2, success: 3 };
  alertas.sort((a, b) => orden[a.severidad] - orden[b.severidad]);

  return alertas;
}

function clasificarScore(score) {
  if (score >= 80) return { clase: "score-excelente", label: "Excelente", hint: "Tu salud financiera es muy buena." };
  if (score >= 60) return { clase: "score-bueno",     label: "Bueno",     hint: "Vas bien. Hay espacio para mejorar." };
  if (score >= 40) return { clase: "score-regular",   label: "Regular",   hint: "Revisa tus hábitos y ajusta." };
  if (score >= 20) return { clase: "score-bajo",      label: "Bajo",      hint: "Necesitas ajustar tus finanzas." };
  return              { clase: "score-critico",   label: "Crítico",   hint: "Toma acción cuanto antes." };
}

// ---------- Init ----------
export function initDiagnostico({ onBack: onB } = {}) {
  onBack = onB || null;
  cacheDom();
  bindEvents();
}

function cacheDom() {
  els = {
    screen:    document.getElementById("screen-diagnostico"),
    espacio:   document.getElementById("diag-espacio-nombre"),
    contenido: document.getElementById("diag-contenido"),
    btnVolver: document.getElementById("btn-volver-diagnostico"),
    modalMeta: document.getElementById("modal-meta"),
    formMeta:  document.getElementById("form-meta"),
    metaNom:   document.getElementById("meta-nombre"),
    metaMonto: document.getElementById("meta-monto"),
    metaFecha: document.getElementById("meta-fecha"),
    btnGuardarMeta: document.getElementById("btn-guardar-meta")
  };
}

function bindEvents() {
  els.btnVolver?.addEventListener("click", () => onBack?.());

  // Cierre de modales con data-modal-close
  document.querySelectorAll("[data-modal-close]").forEach(el => {
    el.addEventListener("click", () => {
      const id = el.dataset.modalClose;
      document.getElementById(id)?.classList.add("hidden");
    });
  });

  els.formMeta?.addEventListener("submit", handleGuardarMeta);
}

// ---------- API pública ----------
export async function abrirDiagnostico(espacio) {
  estado.espacio = espacio;

  // Refresca el espacio para traer la meta más reciente
  try {
    const fresh = await obtenerEspacio(espacio.id);
    if (fresh) estado.espacio = fresh;
  } catch (e) { /* seguimos con el espacio que nos pasaron */ }

  if (els.espacio) {
    els.espacio.textContent = `${estado.espacio.icono || "📁"} ${estado.espacio.nombre}`;
  }

  if (els.contenido) {
    els.contenido.innerHTML = `<div class="cargando">Calculando diagnóstico…</div>`;
  }

  try {
    estado.movimientos = await listarMovimientos(estado.espacio.id);
  } catch (err) {
    console.error("Error cargando movimientos:", err);
    if (els.contenido) {
      els.contenido.innerHTML = `<div class="error-box">No se pudo cargar: ${escapeHtml(err.message)}</div>`;
    }
    return;
  }

  renderDiagnostico();
}

// ---------- Render ----------
function renderDiagnostico() {
  if (!els.contenido) return;

  if (!estado.movimientos.length) {
    els.contenido.innerHTML = `
      <div class="diag-empty">
        <div class="empty-icon">📊</div>
        <h3>Aún no hay datos</h3>
        <p>Registra al menos un movimiento en este espacio para generar tu diagnóstico.</p>
      </div>
    `;
    return;
  }

  const d = calcularDiagnostico(estado.movimientos);
  const alertas = generarAlertas(d, estado.espacio);
  const sc = clasificarScore(d.score);

  // --- Score ---
  const scoreHTML = `
    <div class="score-card ${sc.clase}">
      <div class="score-card-header">Salud financiera · ${new Date().toLocaleDateString("es-MX", { month: "long", year: "numeric" })}</div>
      <div class="score-number">${d.score}<span>/100</span></div>
      <div class="score-bar">
        <div class="score-bar-fill" style="width:${d.score}%"></div>
      </div>
      <div class="score-label">${sc.label}</div>
      <div class="score-hint">${sc.hint}</div>
    </div>
  `;

  // --- Mini stats ---
  const ahorroPct = Math.round(d.tasaAhorro * 100);
  const ahorroClase = ahorroPct >= 20 ? "good" : ahorroPct >= 10 ? "warn" : "bad";
  const deudasPct = Math.round(d.ratioDeudas * 100);
  const deudasClase = deudasPct === 0 ? "good" : deudasPct < 15 ? "good" : deudasPct < 30 ? "warn" : "bad";
  const hormigaPct = Math.round(d.ratioHormiga * 100);
  const hormigaClase = hormigaPct < 5 ? "good" : hormigaPct < 15 ? "warn" : "bad";

  const statsHTML = `
    <div class="diag-stats">
      <div class="diag-stat ${ahorroClase}">
        <div class="diag-stat-label">Ahorro</div>
        <div class="diag-stat-value">${ahorroPct}%</div>
        <div class="diag-stat-hint">Meta: 20%</div>
      </div>
      <div class="diag-stat ${deudasClase}">
        <div class="diag-stat-label">Deudas</div>
        <div class="diag-stat-value">${deudasPct}%</div>
        <div class="diag-stat-hint">$${formatoNum(d.deudas)}</div>
      </div>
      <div class="diag-stat ${hormigaClase}">
        <div class="diag-stat-label">Hormiga</div>
        <div class="diag-stat-value">${hormigaPct}%</div>
        <div class="diag-stat-hint">$${formatoNum(d.hormiga)}</div>
      </div>
    </div>
  `;

  // --- Alertas ---
  const alertasHTML = alertas.length ? `
    <div class="diag-section">
      <h3 class="diag-section-title">⚠️ Alertas (${alertas.length})</h3>
      ${alertas.map(a => `
        <div class="alerta ${a.severidad}">
          <div class="alerta-icono">${a.icono}</div>
          <div class="alerta-body">
            <p class="alerta-titulo">${escapeHtml(a.titulo)}</p>
            <p class="alerta-mensaje">${escapeHtml(a.mensaje)}</p>
            <p class="alerta-sugerencia">💡 ${escapeHtml(a.sugerencia)}</p>
          </div>
        </div>
      `).join("")}
    </div>
  ` : "";

  // --- Proyección ---
  const signProy = d.proyBalance >= 0 ? "+" : "−";
  const proyClase = d.proyBalance >= 0 ? "pos" : "neg";
  const proyHTML = `
    <div class="diag-section">
      <h3 class="diag-section-title">📈 Proyección a fin de mes</h3>
      <div class="proyeccion-card">
        <div class="proyeccion-grid">
          <div class="proyeccion-item ingreso">
            <span class="label">Ingresos</span>
            <span class="value">$${formatoNum(d.proyIngresos)}</span>
          </div>
          <div class="proyeccion-item gasto">
            <span class="label">Gastos</span>
            <span class="value">$${formatoNum(d.proyGastos)}</span>
          </div>
          <div class="proyeccion-item balance ${proyClase}">
            <span class="label">Balance</span>
            <span class="value">${signProy}$${formatoNum(Math.abs(d.proyBalance))}</span>
          </div>
        </div>
        <div class="proyeccion-hint">
          Basado en tu ritmo actual con <strong>${d.diaHoy}</strong> día${d.diaHoy === 1 ? "" : "s"} transcurrido${d.diaHoy === 1 ? "" : "s"} y <strong>${d.diasRestantes}</strong> restante${d.diasRestantes === 1 ? "" : "s"}.
        </div>
      </div>
    </div>
  `;

  // --- Meta ---
  const metaHTML = renderMetaHTML();

  els.contenido.innerHTML = scoreHTML + statsHTML + alertasHTML + proyHTML + metaHTML;

  // Bind de botones de meta (después de inyectar HTML)
  els.contenido.querySelectorAll("[data-meta-action]").forEach(btn => {
    btn.addEventListener("click", handleMetaAction);
  });
}

// ---------- Meta ----------
function renderMetaHTML() {
  const e = estado.espacio;
  const tieneMeta = e?.metaMonto > 0;

  if (!tieneMeta) {
    return `
      <div class="diag-section">
        <h3 class="diag-section-title">🎯 Meta de ahorro</h3>
        <div class="meta-vacia">
          <p>Aún no has definido una meta de ahorro para este espacio.</p>
          <button type="button" class="btn-primary" data-meta-action="editar">＋ Crear meta</button>
        </div>
      </div>
    `;
  }

  const d = calcularDiagnostico(estado.movimientos);
  const acumulado = Math.max(0, d.balanceTotal);
  const meta = Number(e.metaMonto);
  const pct = Math.max(0, Math.min(100, Math.round((acumulado / meta) * 100)));
  const faltante = Math.max(0, meta - acumulado);
  const complete = acumulado >= meta;

  // Días restantes si hay fecha
  const fechaLim = e.metaFechaLimite?.toDate ? e.metaFechaLimite.toDate() : null;
  let diasTxt = "";
  if (fechaLim) {
    const diff = Math.ceil((fechaLim - new Date()) / (24 * 3600 * 1000));
    if (diff < 0) diasTxt = `Venció hace ${Math.abs(diff)} día${Math.abs(diff) === 1 ? "" : "s"}.`;
    else if (diff === 0) diasTxt = "Vence hoy.";
    else diasTxt = `${diff} día${diff === 1 ? "" : "s"} restante${diff === 1 ? "" : "s"}.`;
  }

  return `
    <div class="diag-section">
      <h3 class="diag-section-title">🎯 Meta de ahorro</h3>
      <div class="meta-card">
        <h4 class="meta-titulo">${escapeHtml(e.metaNombre || "Meta de ahorro")}</h4>
        <div class="meta-bar">
          <div class="meta-bar-fill ${complete ? "complete" : ""}" style="width:${pct}%"></div>
        </div>
        <div class="meta-montos">
          <span><strong>$${formatoNum(acumulado)}</strong> ahorrado</span>
          <span>Meta: <strong>$${formatoNum(meta)}</strong></span>
        </div>
        <p class="meta-faltante">
          ${complete
            ? "🎉 ¡Meta cumplida!"
            : `Faltan $${formatoNum(faltante)} · ${pct}% completado.`}
          ${diasTxt ? " · " + diasTxt : ""}
        </p>
        <div class="meta-actions">
          <button type="button" class="btn-cancel" data-meta-action="editar">Editar</button>
        </div>
      </div>
    </div>
  `;
}

function handleMetaAction(e) {
  const action = e.currentTarget.dataset.metaAction;
  if (action === "editar") openMetaModal();
}

function openMetaModal() {
  const e = estado.espacio;
  if (els.metaNom)   els.metaNom.value   = e?.metaNombre || "";
  if (els.metaMonto) els.metaMonto.value = e?.metaMonto || "";
  if (els.metaFecha) {
    const f = e?.metaFechaLimite?.toDate ? e.metaFechaLimite.toDate() : null;
    if (f) {
      const pad = n => String(n).padStart(2, "0");
      els.metaFecha.value = `${f.getFullYear()}-${pad(f.getMonth()+1)}-${pad(f.getDate())}`;
    } else {
      els.metaFecha.value = "";
    }
  }
  els.modalMeta?.classList.remove("hidden");
  setTimeout(() => els.metaNom?.focus(), 60);
}

async function handleGuardarMeta(e) {
  e.preventDefault();
  const nombre = els.metaNom.value.trim() || "Meta de ahorro";
  const monto = parseFloat(els.metaMonto.value);
  if (!monto || monto <= 0) {
    els.metaMonto.focus();
    return;
  }

  const fechaStr = els.metaFecha.value;
  let fechaLimite = null;
  if (fechaStr) {
    const d = new Date(fechaStr + "T23:59:59");
    if (!isNaN(d.getTime())) fechaLimite = Timestamp.fromDate(d);
  }

  const origText = els.btnGuardarMeta.textContent;
  els.btnGuardarMeta.disabled = true;
  els.btnGuardarMeta.textContent = "Guardando…";

  try {
    await actualizarMetaEspacio(estado.espacio.id, {
      nombre,
      monto,
      fechaLimite
    });

    // Actualizar el espacio local + refetch
    const fresh = await obtenerEspacio(estado.espacio.id);
    if (fresh) estado.espacio = fresh;

    els.modalMeta.classList.add("hidden");
    renderDiagnostico();
  } catch (err) {
    console.error("Error guardando meta:", err);
    alert("No se pudo guardar: " + (err.code || err.message));
  } finally {
    els.btnGuardarMeta.disabled = false;
    els.btnGuardarMeta.textContent = origText;
  }
}