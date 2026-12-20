// src/js/firebase-config.js
// Firebase v10 modular — CDN oficial (gstatic)

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth }       from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore }  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBlCBq7xCbaXOWW0Bz3C1mZJFNyUXEKPSg",
  authDomain: "mi-dinero-app-a2ef8.firebaseapp.com",
  projectId: "mi-dinero-app-a2ef8",
  storageBucket: "mi-dinero-app-a2ef8.firebasestorage.app",
  messagingSenderId: "424409646905",
  appId: "1:424409646905:web:871d80ac96f4f46c500ae8"
};

export const app  = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db   = getFirestore(app);

console.log("🔥 Firebase inicializado:", firebaseConfig.projectId);