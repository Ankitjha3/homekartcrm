/**
 * ============================================
 * HOMEKART CRM — Firebase Configuration
 * ============================================
 * Firebase Auth + Firestore + Cloudinary
 */

// ──────────────────────────────────────────
//  Firebase Config
// ──────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyAAA7bV42K9e5KuVSl_e5WEclkYPE3iw54",
  authDomain: "homekart-crm.firebaseapp.com",
  projectId: "homekart-crm",
  storageBucket: "homekart-crm.firebasestorage.app",
  messagingSenderId: "92957101225",
  appId: "1:92957101225:web:c5bb616c0707612f9b2db8",
  measurementId: "G-FEP3PBEWP4"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Global references
const auth = firebase.auth();
const db   = firebase.firestore();

// ──────────────────────────────────────────
//  Cloudinary Config (update when ready)
// ──────────────────────────────────────────
// ⚠️  REPLACE with your Cloudinary cloud name & unsigned upload preset
const CLOUDINARY_CLOUD_NAME   = "dnozipnsx";
const CLOUDINARY_UPLOAD_PRESET = "homekart crm";

/**
 * Compress image before upload using Canvas
 * Shrinks dimensions to max 1024x1024 and converts to 70% quality JPEG
 */
function compressImage(file, maxWidth = 1024, maxHeight = 1024, quality = 0.7) {
  return new Promise((resolve, reject) => {
    // Ignore non-images just in case
    if (!file.type || !file.type.startsWith('image/')) return resolve(file);
    
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = event => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round(height * (maxWidth / width));
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round(width * (maxHeight / height));
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; // White bg for transparent PNGs
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        
        canvas.toBlob((blob) => {
          resolve(new File([blob], file.name || "compressed.jpg", {
            type: 'image/jpeg',
            lastModified: Date.now()
          }));
        }, 'image/jpeg', quality);
      };
      img.onerror = error => reject(error);
    };
    reader.onerror = error => reject(error);
  });
}

/**
 * Upload image to Cloudinary (Compresses first to save storage!)
 */
async function uploadToCloudinary(originalFile) {
  if (CLOUDINARY_CLOUD_NAME === "YOUR_CLOUD_NAME") {
    showToast("Cloudinary not configured — using local preview", "info");
    return URL.createObjectURL(originalFile);
  }

  try {
    // 1. Compress image client-side to save massive storage space
    const compressedFile = await compressImage(originalFile, 1024, 1024, 0.7);

    // 2. Upload compressed file
    const formData = new FormData();
    formData.append("file", compressedFile);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: "POST", body: formData }
    );

    if (!res.ok) throw new Error("Image upload failed");
    const data = await res.json();
    return data.secure_url;
  } catch (err) {
    console.error("Compression/Upload error:", err);
    throw err;
  }
}

// ──────────────────────────────────────────
//  Shared Utilities
// ──────────────────────────────────────────

/** Show toast notification */
function showToast(message, type = "info") {
  let container = document.querySelector(".toast-container");
  if (!container) {
    container = document.createElement("div");
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span style="display:flex;">${type === "success" ? '<i data-lucide="check-circle" style="width:16px;height:16px;"></i>' : type === "error" ? '<i data-lucide="x-circle" style="width:16px;height:16px;"></i>' : '<i data-lucide="info" style="width:16px;height:16px;"></i>'}</span>
    <span>${message}</span>
  `;
  container.appendChild(toast);

  if (window.lucide) {
    lucide.createIcons();
  }

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(30px)";
    toast.style.transition = "all .3s ease";
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

/** Get current user role from Firestore */
async function getUserRole(uid) {
  const doc = await db.collection("users").doc(uid).get();
  if (doc.exists) {
    return doc.data().role || "employee";
  }
  return "employee";
}

/** Sidebar navigation — highlight active page */
function initSidebar() {
  const currentPage = window.location.pathname.split("/").pop() || "dashboard.html";
  document.querySelectorAll(".sidebar-nav a").forEach(link => {
    const href = link.getAttribute("href");
    if (href === currentPage) {
      link.classList.add("active");
    }
  });

  // Hamburger menu toggle (mobile)
  const hamburger = document.getElementById("hamburger");
  const sidebar   = document.querySelector(".sidebar");
  const overlay   = document.querySelector(".sidebar-overlay");

  if (hamburger) {
    hamburger.addEventListener("click", () => {
      sidebar.classList.toggle("open");
      overlay.classList.toggle("active");
    });
  }
  if (overlay) {
    overlay.addEventListener("click", () => {
      sidebar.classList.remove("open");
      overlay.classList.remove("active");
    });
  }
}

/** Show / hide elements based on user role */
let currentAppRole = "employee";
function applyRoleVisibility(role) {
  currentAppRole = role;
  document.querySelectorAll("[data-role='admin']").forEach(el => {
    if (role !== "admin") el.style.display = "none";
  });

  // Observe future DOM changes to apply role visibility on dynamic content
  if (!window._roleObserverSet) {
    window._roleObserverSet = true;
    const observer = new MutationObserver(() => {
      if (currentAppRole !== "admin") {
        document.querySelectorAll("[data-role='admin']").forEach(el => {
          if (el.style.display !== "none") el.style.display = "none";
        });
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}

/** Set user info in sidebar footer */
function setSidebarUser(name, role) {
  const nameEl = document.getElementById("sidebar-user-name");
  const roleEl = document.getElementById("sidebar-user-role");
  const avatarEl = document.getElementById("sidebar-user-avatar");
  if (nameEl) nameEl.textContent = name;
  if (roleEl) roleEl.textContent = role;
  if (avatarEl) avatarEl.textContent = name.charAt(0).toUpperCase();
}

/** Modal helpers */
function openModal(id) {
  document.getElementById(id).classList.add("active");
}
function closeModal(id) {
  document.getElementById(id).classList.remove("active");
}

/** Format date helper */
function formatDate(timestamp) {
  if (!timestamp) return "—";
  const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

// Initialize sidebar on DOM ready
document.addEventListener("DOMContentLoaded", initSidebar);

// ──────────────────────────────────────────
//  Secondary Firebase App (For Admin User Creation)
// ──────────────────────────────────────────
// This is a known workaround to allow creating users without 
// logging out the currently logged-in admin user.
const secondaryApp = firebase.initializeApp(firebaseConfig, "Secondary");
