// src/js/auth.js
// Módulo de autenticación — usa Firebase Auth v10 (CDN gstatic)

import { auth } from "./firebase-config.js";

import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

// La sesión se recuerda en el navegador (localStorage) aunque cierres la pestaña
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn("⚠️ No se pudo fijar persistencia:", err);
});

// Proveedor de Google — fuerza que siempre muestre el selector de cuenta
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/**
 * Inicia sesión con Google usando popup.
 * @returns {Promise<object>} el usuario autenticado
 */
export async function loginWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error("❌ Error en login:", error.code, error.message);
    throw error;
  }
}

/**
 * Cierra sesión.
 */
export async function logout() {
  try {
    await signOut(auth);
  } catch (error) {
    console.error("❌ Error en logout:", error.code, error.message);
    throw error;
  }
}

/**
 * Suscribe un callback que se ejecuta cada vez que cambia el estado de sesión.
 * Llama primero con `null` si no hay sesión, luego con `user` si la hay.
 * @param {(user: object|null) => void} callback
 * @returns {Function} unsubscribe
 */
export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Devuelve el usuario actual o null.
 */
export function getCurrentUser() {
  return auth.currentUser;
}