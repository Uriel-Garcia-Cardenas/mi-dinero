// src/js/db.js
// Módulo de acceso a Firestore — CRUD para espacios, movimientos y categorías

import { db, auth } from "./firebase-config.js";
import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
  Timestamp,
  onSnapshot,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ---------- Referencias ----------
const espaciosRef      = collection(db, "espacios");
const espacioDocRef    = (id) => doc(db, "espacios", id);
const movimientosRef   = (espacioId) => collection(db, "espacios", espacioId, "movimientos");
const movimientoDocRef = (espacioId, id) => doc(db, "espacios", espacioId, "movimientos", id);
const categoriasRef    = (espacioId) => collection(db, "espacios", espacioId, "categorias");

function ensureUser() {
  const user = auth.currentUser;
  if (!user) throw new Error("No hay sesión activa");
  return user;
}

// ================================================================
//  ESPACIOS
// ================================================================

/**
 * Lista todos los espacios donde el usuario es dueño o miembro.
 * @returns {Promise<Array>}
 */
export async function listarEspacios() {
  const user = ensureUser();

  const q1 = query(espaciosRef, where("ownerId", "==", user.uid));
  const q2 = query(espaciosRef, where("miembros", "array-contains", user.uid));

  const [snap1, snap2] = await Promise.all([getDocs(q1), getDocs(q2)]);

  const map = new Map();
  snap1.docs.forEach(d => map.set(d.id, { id: d.id, ...d.data() }));
  snap2.docs.forEach(d => map.set(d.id, { id: d.id, ...d.data() }));

  return Array.from(map.values())
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
}

export async function obtenerEspacio(id) {
  const snap = await getDoc(espacioDocRef(id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Crea un espacio y sus categorías por defecto.
 * @param {{nombre:string,tipo:string,icono?:string,color?:string}} datos
 * @returns {Promise<string>} id del espacio creado
 */
export async function crearEspacio({ nombre, tipo = "personal", icono = "📁", color = "#2563eb" }) {
  const user = ensureUser();

  const ref = await addDoc(espaciosRef, {
    nombre: String(nombre).trim(),
    tipo,
    icono,
    color,
    ownerId: user.uid,
    miembros: [],
    creadoEn: serverTimestamp(),
    orden: 0
  });

  await crearCategoriasDefault(ref.id, tipo);
  return ref.id;
}

export async function actualizarEspacio(id, datos) {
  ensureUser();
  await updateDoc(espacioDocRef(id), datos);
}

export async function eliminarEspacio(id) {
  ensureUser();
  await deleteDoc(espacioDocRef(id));
}

// ================================================================
//  MOVIMIENTOS
// ================================================================

function normalizarMovimiento(m, uid) {
  return {
    tipo:        m.tipo === "ingreso" ? "ingreso" : "gasto",
    categoria:   m.categoria   || "",
    descripcion: m.descripcion || "",
    monto:       Number(m.monto) || 0,
    fecha:       m.fecha instanceof Date
                   ? Timestamp.fromDate(m.fecha)
                   : (m.fecha || Timestamp.now()),
    creadoEn:    serverTimestamp(),
    creadoPor:   uid,
    nota:        m.nota || ""
  };
}

export async function crearMovimiento(espacioId, movimiento) {
  const user = ensureUser();
  const ref = await addDoc(
    movimientosRef(espacioId),
    normalizarMovimiento(movimiento, user.uid)
  );
  return ref.id;
}

/**
 * Guarda varios movimientos en un solo lote (batch).
 */
export async function crearMovimientosBatch(espacioId, movimientos) {
  const user = ensureUser();
  if (!movimientos.length) return;

  const batch = writeBatch(db);
  movimientos.forEach(m => {
    const ref = doc(movimientosRef(espacioId));
    batch.set(ref, normalizarMovimiento(m, user.uid));
  });
  await batch.commit();
}

export async function listarMovimientos(espacioId) {
  const q = query(movimientosRef(espacioId), orderBy("fecha", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/**
 * Suscripción en tiempo real. Devuelve función unsubscribe.
 */
export function suscribirMovimientos(espacioId, callback) {
  const q = query(movimientosRef(espacioId), orderBy("fecha", "desc"));
  return onSnapshot(q, (snap) => {
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    callback(items);
  });
}

export async function actualizarMovimiento(espacioId, movimientoId, datos) {
  ensureUser();
  await updateDoc(movimientoDocRef(espacioId, movimientoId), datos);
}

export async function eliminarMovimiento(espacioId, movimientoId) {
  ensureUser();
  await deleteDoc(movimientoDocRef(espacioId, movimientoId));
}

// ================================================================
//  CATEGORÍAS
// ================================================================

const CATEGORIAS_PERSONAL = [
  { nombre: "Comida",         icono: "🍔", tipo: "gasto" },
  { nombre: "Gasolina",       icono: "⛽", tipo: "gasto" },
  { nombre: "Transporte",     icono: "🚗", tipo: "gasto" },
  { nombre: "Gastos hormiga", icono: "🍬", tipo: "gasto" },
  { nombre: "Deudas",         icono: "💳", tipo: "gasto" },
  { nombre: "Vacaciones",     icono: "✈️", tipo: "gasto" },
  { nombre: "Servicios",      icono: "💡", tipo: "gasto" },
  { nombre: "Salud",          icono: "🏥", tipo: "gasto" },
  { nombre: "Hogar",          icono: "🏠", tipo: "gasto" },
  { nombre: "Ocio",           icono: "🎬", tipo: "gasto" },
  { nombre: "Otros gastos",   icono: "📦", tipo: "gasto" },
  { nombre: "Trabajo",        icono: "💼", tipo: "ingreso" },
  { nombre: "Tienda",         icono: "🏪", tipo: "ingreso" },
  { nombre: "Albitraje",      icono: "💱", tipo: "ingreso" },
  { nombre: "Otros ingresos", icono: "💰", tipo: "ingreso" }
];

const CATEGORIAS_NEGOCIO = [
  { nombre: "Insumos",          icono: "📦", tipo: "gasto" },
  { nombre: "Impresión/copias", icono: "🧾", tipo: "gasto" },
  { nombre: "Portarretrato",    icono: "🖼️", tipo: "gasto" },
  { nombre: "Placa NFC",        icono: "📡", tipo: "gasto" },
  { nombre: "Gasolina",         icono: "⛽", tipo: "gasto" },
  { nombre: "Otros gastos",     icono: "📦", tipo: "gasto" },
  { nombre: "Venta NFC",        icono: "💼", tipo: "ingreso" },
  { nombre: "Venta portarretrato", icono: "🖼️", tipo: "ingreso" },
  { nombre: "Otros ingresos",   icono: "💰", tipo: "ingreso" }
];

const CATEGORIAS_COMPARTIDO = [
  { nombre: "Casa",       icono: "🏠", tipo: "gasto" },
  { nombre: "Comida",     icono: "🍔", tipo: "gasto" },
  { nombre: "Servicios",  icono: "💡", tipo: "gasto" },
  { nombre: "Ocio",       icono: "🎬", tipo: "gasto" },
  { nombre: "Otros",      icono: "📦", tipo: "gasto" },
  { nombre: "Aportación", icono: "💰", tipo: "ingreso" },
  { nombre: "Reembolso",  icono: "↩️", tipo: "ingreso" }
];

export async function crearCategoriasDefault(espacioId, tipo) {
  let lista = CATEGORIAS_PERSONAL;
  if (tipo === "negocio")    lista = CATEGORIAS_NEGOCIO;
  if (tipo === "compartido") lista = CATEGORIAS_COMPARTIDO;

  const batch = writeBatch(db);
  lista.forEach((cat, i) => {
    const ref = doc(categoriasRef(espacioId));
    batch.set(ref, { ...cat, orden: i, personalizada: false });
  });
  await batch.commit();
}

export async function listarCategorias(espacioId) {
  const q = query(categoriasRef(espacioId), orderBy("orden"));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// ================================================================
//  META DE AHORRO (en el documento del espacio)
// ================================================================

export async function actualizarMetaEspacio(espacioId, meta) {
  ensureUser();
  const data = {};
  if (meta.nombre !== undefined)      data.metaNombre      = meta.nombre;
  if (meta.monto !== undefined)       data.metaMonto       = meta.monto;
  if (meta.fechaLimite !== undefined) data.metaFechaLimite = meta.fechaLimite;
  data.metaActualizadaEn = serverTimestamp();
  await updateDoc(espacioDocRef(espacioId), data);
}