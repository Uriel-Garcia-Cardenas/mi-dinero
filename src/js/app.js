// src/js/app.js
// Punto de entrada — auth + Pantalla 0 (Selector de espacios)

import { auth, db } from "./firebase-config.js";
import { loginWithGoogle, logout, onAuthChange } from "./auth.js";
import { initCaptura, abrirCaptura } from "./captura.js";
import { initInfo, abrirInfo } from "./info.js";
import { initDiagnostico, abrirDiagnostico } from "./diagnostico.js";
import {
  listarEspacios,
  crearEspacio,
  eliminarEspacio,
  listarMovimientos,
  eliminarMovimiento
} from "./db.js";

// ---------- DOM: auth ----------
const loginScreen = document.getElementById("login-screen");
const appScreen   = document.getElementById("app-screen");
const loginBtn    = document.getElementById("login-btn");
const logoutBtn   = document.getElementById("logout-btn");
const userInfo    = document.getElementById("user-info");

// ---------- DOM: pantallas ----------
const screenEspacios = document.getElementById("screen-espacios");
const screenCaptura  = document.getElementById("screen-captura");
const screenInfo     = document.getElementById("screen-info");

// ---------- DOM: selector ----------
const espaciosGrid    = document.getElementById("espacios-grid");
const espaciosEmpty   = document.getElementById("espacios-empty");
const btnNuevoEspacio = document.getElementById("btn-nuevo-espacio");
const mesLabel        = document.getElementById("mes-label");
const capturaTitulo   = document.getElementById("captura-titulo");

// ---------- DOM: modal ----------
const modalNuevo       = document.getElementById("modal-nuevo-espacio");
const modalBackdrop    = modalNuevo?.querySelector(".modal-backdrop");
const btnCerrarModal   = document.getElementById("btn-cerrar-modal");
const btnCancelarModal = document.getElementById("btn-cancelar-modal");
const formNuevo        = document.getElementById("form-nuevo-espacio");
const inputNombre      = document.getElementById("input-nombre");
const iconoOptions     = document.getElementById("icono-options");
const colorOptions     = document.getElementById("color-options");
const screenDiagnostico = document.getElementById("screen-diagnostico");

// ---------- State ----------
let espaciosConTotales = [];
let espacioActivo = null;
let iconoSeleccionado = "👤";
let colorSeleccionado = "#2563eb";

// ---------- Helpers ----------
const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio",
               "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];

function getMesActual() {
  const d = new Date();
  return `${MESES[d.getMonth()]} ${d.getFullYear()}`;
}

function formatoNum(n) {
  return new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(Math.round(n || 0));
}

function tipoLabel(t) {
  return { personal: "Personal", negocio: "Negocio", compartido: "Compartido" }[t] || t;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function calcularTotalesMes(movimientos) {
  const ahora  = new Date();
  const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const fin    = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59, 999);

  let ingresos = 0, gastos = 0;
  for (const m of movimientos) {
    const f = m.fecha?.toDate ? m.fecha.toDate() : new Date(m.fecha);
    if (f >= inicio && f <= fin) {
      if (m.tipo === "ingreso") ingresos += Number(m.monto) || 0;
      else                      gastos   += Number(m.monto) || 0;
    }
  }
  return { ingresos, gastos, balance: ingresos - gastos };
}

// ---------- Auth ----------
onAuthChange(async (user) => {
  if (user) {
    loginScreen.classList.add("hidden");
    appScreen.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    userInfo.classList.remove("hidden");

    const avatar = user.photoURL
      ? `<img src="${user.photoURL}" alt="" class="avatar" referrerpolicy="no-referrer">`
      : `<div class="avatar avatar-fallback">${(user.displayName || user.email || "?").charAt(0).toUpperCase()}</div>`;
    userInfo.innerHTML = `${avatar}<span>${user.displayName || user.email}</span>`;
    console.log("✅ Sesión activa:", user.email);

    mostrarPantalla("espacios");
    await cargarEspacios();
  } else {
    loginScreen.classList.remove("hidden");
    appScreen.classList.add("hidden");
    logoutBtn.classList.add("hidden");
    userInfo.classList.add("hidden");
    userInfo.innerHTML = "";
    console.log("👤 Sin sesión");
  }
});

loginBtn?.addEventListener("click", async () => {
  const orig = loginBtn.innerHTML;
  loginBtn.disabled = true;
  loginBtn.innerHTML = "Conectando…";
  try {
    await loginWithGoogle();
  } catch (err) {
    loginBtn.disabled = false;
    loginBtn.innerHTML = orig;
    let msg = "No se pudo iniciar sesión.";
    switch (err.code) {
      case "auth/popup-blocked":         msg = "Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes."; break;
      case "auth/popup-closed-by-user":  msg = "Cerraste la ventana antes de terminar."; break;
      case "auth/unauthorized-domain":   msg = "Este dominio no está autorizado en Firebase."; break;
      case "auth/operation-not-allowed": msg = "Google no está habilitado en Firebase Auth."; break;
      default:                           msg = `${msg} (${err.code || err.message})`;
    }
    alert(msg);
  }
});

logoutBtn?.addEventListener("click", async () => {
  if (!confirm("¿Cerrar sesión?")) return;
  try { await logout(); } catch (err) { alert("Error: " + err.message); }
});

// ---------- Navegación entre pantallas ----------
function mostrarPantalla(nombre) {
  screenEspacios.classList.toggle("hidden", nombre !== "espacios");
  screenCaptura.classList.toggle("hidden", nombre !== "captura");
  screenInfo.classList.toggle("hidden", nombre !== "info");
  screenDiagnostico?.classList.toggle("hidden", nombre !== "diagnostico");
}

// ---------- Cargar espacios + totales ----------
async function cargarEspacios() {
  try {
    espaciosGrid.innerHTML = `<div class="cargando">Cargando espacios…</div>`;
    const espacios = await listarEspacios();

    espaciosConTotales = await Promise.all(espacios.map(async (e) => {
      try {
        const movs = await listarMovimientos(e.id);
        return { ...e, totales: calcularTotalesMes(movs) };
      } catch (err) {
        console.warn(`No se pudieron cargar movimientos de ${e.nombre}:`, err);
        return { ...e, totales: { ingresos: 0, gastos: 0, balance: 0 } };
      }
    }));

    renderEspacios();
  } catch (err) {
    console.error("Error cargando espacios:", err);
    espaciosGrid.innerHTML = `<div class="error-box">No se pudieron cargar los espacios: ${escapeHtml(err.message)}</div>`;
  }
}

function renderEspacios() {
  if (!espaciosConTotales.length) {
    espaciosGrid.innerHTML = "";
    espaciosEmpty.classList.remove("hidden");
    return;
  }
  espaciosEmpty.classList.add("hidden");

  espaciosGrid.innerHTML = espaciosConTotales.map(e => {
    const t = e.totales;
    const balanceClass = t.balance >= 0 ? "stat-ingreso" : "stat-gasto";
    const sign         = t.balance >= 0 ? "+" : "−";
    const absBal       = Math.abs(t.balance);
    return `
      <div class="espacio-card" data-id="${e.id}">
        <button class="espacio-card-delete" data-id="${e.id}" title="Borrar espacio">✕</button>

        <div class="espacio-card-header">
          <div class="espacio-icono"
               style="background:${e.color}22;color:${e.color};border:2px solid ${e.color}44">
            ${escapeHtml(e.icono || "📁")}
          </div>
          <div class="espacio-info">
            <h3>${escapeHtml(e.nombre)}</h3>
            <span class="espacio-tipo" style="color:${e.color}">${tipoLabel(e.tipo)}</span>
          </div>
        </div>

        <div class="espacio-stats">
          <div class="stat">
            <span class="stat-label">Ingresos</span>
            <span class="stat-value stat-ingreso">$${formatoNum(t.ingresos)}</span>
          </div>
          <div class="stat">
            <span class="stat-label">Gastos</span>
            <span class="stat-value stat-gasto">$${formatoNum(t.gastos)}</span>
          </div>
          <div class="stat">
            <span class="stat-label">Balance</span>
            <span class="stat-value ${balanceClass}">${sign}$${formatoNum(absBal)}</span>
          </div>
        </div>

                <div class="espacio-card-actions">
          <button class="btn-ver-info" data-id="${e.id}" type="button">📊 Ver info</button>
          <button class="btn-entrar" data-id="${e.id}" type="button">＋ Registrar</button>
        </div>
      </div>
    `;
  }).join("");

  espaciosGrid.querySelectorAll(".btn-entrar").forEach(btn => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      entrarAEspacio(btn.dataset.id);
    });
  });

    espaciosGrid.querySelectorAll(".btn-ver-info").forEach(btn => {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      verInfo(btn.dataset.id);
    });
  });

  espaciosGrid.querySelectorAll(".espacio-card-delete").forEach(btn => {
    btn.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      await borrarEspacio(btn.dataset.id);
    });
  });
}

async function borrarEspacio(id) {
  const e = espaciosConTotales.find(x => x.id === id);
  if (!e) return;
  if (!confirm(`¿Borrar el espacio "${e.nombre}"?\n\nSe borrarán también sus movimientos. Esta acción no se puede deshacer.`)) return;
  try {
    // Borrar movimientos primero, luego el espacio
    const movs = await listarMovimientos(id);
    for (const m of movs) {
      await eliminarMovimiento(id, m.id);
    }
    await eliminarEspacio(id);
    await cargarEspacios();
  } catch (err) {
    alert("No se pudo borrar: " + (err.code || err.message));
  }
}

async function entrarAEspacio(id) {
  const e = espaciosConTotales.find(x => x.id === id);
  if (!e) return;
  espacioActivo = e;
  mostrarPantalla("captura");
  await abrirCaptura(e);
}

async function verInfo(id) {
  const e = espaciosConTotales.find(x => x.id === id);
  if (!e) return;
  espacioActivo = e;
  mostrarPantalla("info");
  await abrirInfo(e);
}

// ---------- Modal: nuevo espacio ----------
function abrirModalNuevo() {
  iconoSeleccionado = "👤";
  colorSeleccionado = "#2563eb";
  inputNombre.value = "";

  const radioPersonal = document.querySelector('input[name="tipo"][value="personal"]');
  if (radioPersonal) radioPersonal.checked = true;

  iconoOptions.querySelectorAll(".icono-btn").forEach(b =>
    b.classList.toggle("active", b.dataset.icono === "👤"));
  colorOptions.querySelectorAll(".color-btn").forEach(b =>
    b.classList.toggle("active", b.dataset.color === "#2563eb"));

  modalNuevo.classList.remove("hidden");
  setTimeout(() => inputNombre?.focus(), 60);
}

function cerrarModalNuevo() {
  modalNuevo.classList.add("hidden");
}

btnNuevoEspacio?.addEventListener("click", abrirModalNuevo);
btnCerrarModal?.addEventListener("click", cerrarModalNuevo);
btnCancelarModal?.addEventListener("click", cerrarModalNuevo);
modalBackdrop?.addEventListener("click", cerrarModalNuevo);

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && modalNuevo && !modalNuevo.classList.contains("hidden")) {
    cerrarModalNuevo();
  }
});

iconoOptions?.addEventListener("click", (e) => {
  const btn = e.target.closest(".icono-btn");
  if (!btn) return;
  iconoSeleccionado = btn.dataset.icono;
  iconoOptions.querySelectorAll(".icono-btn").forEach(b =>
    b.classList.toggle("active", b === btn));
});

colorOptions?.addEventListener("click", (e) => {
  const btn = e.target.closest(".color-btn");
  if (!btn) return;
  colorSeleccionado = btn.dataset.color;
  colorOptions.querySelectorAll(".color-btn").forEach(b =>
    b.classList.toggle("active", b === btn));
});

formNuevo?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = inputNombre.value.trim();
  if (!nombre) { inputNombre.focus(); return; }

  const tipo = document.querySelector('input[name="tipo"]:checked')?.value || "personal";
  const submitBtn = formNuevo.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = "Creando…";

  try {
    await crearEspacio({
      nombre,
      tipo,
      icono: iconoSeleccionado,
      color: colorSeleccionado
    });
    cerrarModalNuevo();
    await cargarEspacios();
  } catch (err) {
    alert("No se pudo crear: " + (err.code || err.message));
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Crear";
  }
});

// ---------- Init ----------
if (mesLabel) mesLabel.textContent = getMesActual();
localStorage.removeItem("TEST_ESPACIO_ID"); // limpieza del test anterior

console.log("🚀 app.js cargado (Paso 4)");
console.log("   Auth:", auth ? "ok" : "sin auth");
console.log("   DB  :", db   ? "ok" : "sin db");

// ---------- Init captura (Paso 5) + info (Paso 6) ----------
initCaptura({
  onComplete: async (resultado) => {
    espacioActivo = resultado.espacio;
    mostrarPantalla("info");
    await abrirInfo(resultado.espacio, {
      flash: {
        tipo: resultado.movimientos[0].tipo,
        cantidad: resultado.movimientos.length,
        total: resultado.movimientos.reduce((s, m) => s + m.monto, 0)
      }
    });
  },
  onCancel: async () => {
    espacioActivo = null;
    mostrarPantalla("espacios");
    await cargarEspacios();
  }
});

initInfo({
  onBack: async () => {
    espacioActivo = null;
    mostrarPantalla("espacios");
    await cargarEspacios();
  },
  onNuevaCaptura: async () => {
    if (!espacioActivo) return;
    mostrarPantalla("captura");
    await abrirCaptura(espacioActivo);
  }
});


// ---------- Botón Diagnóstico (dentro del dashboard) ----------
document.getElementById("btn-diagnostico")?.addEventListener("click", async () => {
  if (!espacioActivo) return;
  mostrarPantalla("diagnostico");
  await abrirDiagnostico(espacioActivo);
});

// ---------- Init diagnóstico (Paso 7) ----------
initDiagnostico({
  onBack: async () => {
    if (!espacioActivo) {
      mostrarPantalla("espacios");
      await cargarEspacios();
      return;
    }
    mostrarPantalla("info");
    await abrirInfo(espacioActivo);
  }
});

// ---------- PWA: registrar Service Worker ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/service-worker.js")
      .then((reg) => console.log("✅ Service Worker registrado:", reg.scope))
      .catch((err) => console.warn("⚠️ SW falló:", err.message));
  });
}