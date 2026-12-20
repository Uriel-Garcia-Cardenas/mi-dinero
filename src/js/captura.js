// src/js/captura.js
// Pantalla 1: Captura rápida con filas múltiples

import { listarCategorias, crearMovimientosBatch } from "./db.js";

// ---------- Estado ----------
let els = {};
let estado = {
  espacio: null,
  categorias: [],
  tipo: "gasto",
  fecha: new Date(),
  filas: []
};
let onComplete = null;
let onCancel = null;
let filaCounter = 0;

// ---------- Helpers ----------
function nuevaFila() {
  return { id: ++filaCounter, categoria: "", descripcion: "", monto: "" };
}

function toDatetimeLocal(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function escapeAttr(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function parseMonto(v) {
  if (v == null) return 0;
  const n = parseFloat(String(v).replace(",", "."));
  return isNaN(n) ? 0 : n;
}

function formatoNum(n) {
  return new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(Math.round(n || 0));
}

// ---------- Init ----------
export function initCaptura({ onComplete: onC, onCancel: onCanc }) {
  onComplete = onC;
  onCancel = onCanc;
  cacheDom();
  bindEvents();
}

function cacheDom() {
  els.screen      = document.getElementById("screen-captura");
  els.titulo      = document.getElementById("captura-titulo");
  els.datetime    = document.getElementById("input-datetime");
  els.switchBtns  = document.querySelectorAll(".tipo-switch-btn");
  els.filas       = document.getElementById("captura-filas");
  els.btnAddRow   = document.getElementById("btn-agregar-fila");
  els.rapidos     = document.getElementById("captura-rapidos");
  els.total       = document.getElementById("captura-total-valor");
  els.btnAceptar  = document.getElementById("btn-aceptar-captura");
  els.btnCancelar = document.getElementById("btn-cancelar-captura");
  els.btnVolver   = document.getElementById("btn-volver-espacios");
}

function bindEvents() {
  // Switch tipo
  els.switchBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nuevo = btn.dataset.tipo;
      if (nuevo === estado.tipo) return;
      estado.tipo = nuevo;
      // Limpiar categorías que ya no coinciden
      estado.filas.forEach((f) => {
        const cat = estado.categorias.find((c) => c.nombre === f.categoria);
        if (cat && cat.tipo !== nuevo) f.categoria = "";
      });
      renderTipoSwitch();
      renderFilas();
      renderRapidos();
      updateTotal();
    });
  });

  // Agregar fila
  els.btnAddRow?.addEventListener("click", () => {
    estado.filas.push(nuevaFila());
    renderFilas();
    updateTotal();
    const rows = els.filas.querySelectorAll(".captura-row");
    const last = rows[rows.length - 1];
    last?.querySelector(".row-categoria")?.focus();
  });

  // Fecha/hora
  els.datetime?.addEventListener("change", () => {
    if (els.datetime.value) {
      const d = new Date(els.datetime.value);
      if (!isNaN(d.getTime())) estado.fecha = d;
    }
  });

  // Aceptar / Cancelar / Volver
  els.btnAceptar?.addEventListener("click", handleSubmit);
  els.btnCancelar?.addEventListener("click", handleCancel);
  els.btnVolver?.addEventListener("click", handleCancel);

  // Delegación: rápidos
  els.rapidos?.addEventListener("click", handleRapido);

  // Delegación: filas (input / change / click)
  els.filas?.addEventListener("input", handleFilaInput);
  els.filas?.addEventListener("change", handleFilaChange);
  els.filas?.addEventListener("click", handleFilaClick);
}

// ---------- API pública ----------
export async function abrirCaptura(espacio) {
  estado.espacio = espacio;
  estado.tipo = "gasto";
  estado.fecha = new Date();
  estado.filas = [nuevaFila()];

  if (els.titulo) els.titulo.textContent = `${espacio.icono || "📁"} ${espacio.nombre}`;
  if (els.datetime) els.datetime.value = toDatetimeLocal(estado.fecha);

  try {
    estado.categorias = await listarCategorias(espacio.id);
  } catch (err) {
    console.error("Error cargando categorías:", err);
    estado.categorias = [];
  }

  renderTipoSwitch();
  renderFilas();
  renderRapidos();
  updateTotal();
  actualizarFechaInput();
}

// ---------- Render ----------
function renderTipoSwitch() {
  els.switchBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tipo === estado.tipo);
  });
}

function renderFilas() {
  if (!els.filas) return;
  const cats = estado.categorias.filter((c) => c.tipo === estado.tipo);

  els.filas.innerHTML = estado.filas.map((f) => {
    const options = cats.map((c) =>
      `<option value="${escapeAttr(c.nombre)}"${f.categoria === c.nombre ? " selected" : ""}>${c.icono || "•"} ${escapeAttr(c.nombre)}</option>`
    ).join("");

    return `
      <div class="captura-row" data-id="${f.id}">
        <select class="row-categoria" aria-label="Categoría">
          <option value="">— Categoría —</option>
          ${options}
        </select>
        <input type="text" class="row-descripcion" placeholder="Descripción"
               value="${escapeAttr(f.descripcion)}" autocomplete="off">
        <input type="number" class="row-monto" placeholder="0" min="0" step="0.01"
               value="${escapeAttr(f.monto)}" inputmode="decimal">
        <button type="button" class="row-delete" title="Eliminar fila">✕</button>
      </div>
    `;
  }).join("");
}

function renderRapidos() {
  if (!els.rapidos) return;
  const cats = estado.categorias.filter((c) => c.tipo === estado.tipo).slice(0, 8);
  els.rapidos.innerHTML = cats.map((c) =>
    `<button type="button" class="rapido-btn" data-cat="${escapeAttr(c.nombre)}">${c.icono || "•"} ${escapeAttr(c.nombre)}</button>`
  ).join("");
}

function updateTotal() {
  const total = estado.filas.reduce((sum, f) => sum + parseMonto(f.monto), 0);
  if (els.total) els.total.textContent = `$${formatoNum(total)}`;
}

function actualizarFechaInput() {
  if (els.datetime) els.datetime.value = toDatetimeLocal(estado.fecha);
}

// ---------- Handlers ----------
function handleRapido(e) {
  const btn = e.target.closest(".rapido-btn");
  if (!btn) return;
  const catNombre = btn.dataset.cat;
  const cat = estado.categorias.find((c) => c.nombre === catNombre);
  if (!cat) return;

  // Rellena la primera fila sin categoría; si no hay, agrega una nueva
  let target = estado.filas.find((f) => !f.categoria);
  if (!target) {
    target = nuevaFila();
    estado.filas.push(target);
  }
  target.categoria = catNombre;
  if (!target.descripcion) target.descripcion = cat.nombre;

  renderFilas();
  updateTotal();

  const row = els.filas.querySelector(`.captura-row[data-id="${target.id}"]`);
  row?.querySelector(".row-monto")?.focus();
}

function handleFilaInput(e) {
  const row = e.target.closest(".captura-row");
  if (!row) return;
  const f = estado.filas.find((x) => x.id === Number(row.dataset.id));
  if (!f) return;

  if (e.target.classList.contains("row-descripcion")) {
    f.descripcion = e.target.value;
  } else if (e.target.classList.contains("row-monto")) {
    f.monto = e.target.value;
    updateTotal();
  }
}

function handleFilaChange(e) {
  const row = e.target.closest(".captura-row");
  if (!row) return;
  const f = estado.filas.find((x) => x.id === Number(row.dataset.id));
  if (!f) return;

  if (e.target.classList.contains("row-categoria")) {
    f.categoria = e.target.value;
  }
}

function handleFilaClick(e) {
  if (!e.target.classList.contains("row-delete")) return;
  const row = e.target.closest(".captura-row");
  if (!row) return;
  const id = Number(row.dataset.id);

  if (estado.filas.length === 1) {
    estado.filas = [nuevaFila()];
  } else {
    estado.filas = estado.filas.filter((f) => f.id !== id);
  }
  renderFilas();
  updateTotal();
}

// ---------- Guardar ----------
async function handleSubmit() {
  // Filas "completas": categoría + descripción no vacía + monto > 0
  const validas = estado.filas.filter((f) => {
    const monto = parseMonto(f.monto);
    return f.categoria && f.descripcion.trim() && monto > 0;
  });

  if (!validas.length) {
    alert("Agrega al menos una fila con categoría, descripción y monto mayor a 0.");
    return;
  }

  if (validas.length < estado.filas.length) {
    const incompletas = estado.filas.length - validas.length;
    if (!confirm(`Hay ${incompletas} fila(s) incompleta(s). ¿Guardar solo las ${validas.length} completas?`)) {
      return;
    }
  }

  const orig = els.btnAceptar.textContent;
  els.btnAceptar.disabled = true;
  els.btnAceptar.textContent = "Guardando…";

  try {
    const movimientos = validas.map((f) => ({
      tipo: estado.tipo,
      categoria: f.categoria,
      descripcion: f.descripcion.trim(),
      monto: parseMonto(f.monto),
      fecha: estado.fecha
    }));

    await crearMovimientosBatch(estado.espacio.id, movimientos);

    if (onComplete) {
      onComplete({ espacio: estado.espacio, movimientos });
    }
  } catch (err) {
    console.error("Error guardando:", err);
    alert("No se pudo guardar: " + (err.code || err.message));
  } finally {
    els.btnAceptar.disabled = false;
    els.btnAceptar.textContent = orig;
  }
}

function handleCancel() {
  const tieneDatos = estado.filas.some((f) =>
    f.categoria || (f.descripcion && f.descripcion.trim()) || parseMonto(f.monto) > 0
  );
  if (tieneDatos) {
    if (!confirm("¿Descartar los cambios de esta captura?")) return;
  }
  if (onCancel) onCancel();
}