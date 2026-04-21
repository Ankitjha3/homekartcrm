/**
 * ============================================
 * HOMEKART CRM — Properties Module
 * ============================================
 * CRUD operations for properties with Cloudinary image upload
 */

let allProperties = [];
let editingPropertyId = null;

document.addEventListener("DOMContentLoaded", () => {
  requireAuth((user, role) => {
    loadProperties();
    setupPropertyForm();
    setupPropertyFilters();
  });
});

/**
 * Load all properties in real-time
 */
function loadProperties() {
  db.collection("properties").orderBy("createdAt", "desc").onSnapshot(snap => {
    allProperties = [];
    snap.forEach(doc => {
      allProperties.push({ id: doc.id, ...doc.data() });
    });
    renderProperties(allProperties);
  }, err => {
    console.error("Error loading properties:", err);
    showToast("Failed to load properties", "error");
  });
}

/**
 * Render properties to table
 */
function renderProperties(properties) {
  const tbody = document.getElementById("properties-tbody");
  if (!tbody) return;

  if (properties.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="no-data">No properties found</td></tr>`;
    return;
  }

  tbody.innerHTML = properties.map((p, i) => `
    <tr>
      <td data-label="#">${i + 1}</td>
      <td data-label="Image">
        ${p.imageUrl
          ? `<img src="${p.imageUrl}" alt="${p.title}" class="prop-thumb">`
          : `<div class="prop-thumb" style="background:var(--bg-input);display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:.65rem;">No img</div>`
        }
      </td>
      <td data-label="Title" style="font-weight:600;color:var(--text-primary)">${escapeHtml(p.title)}</td>
      <td data-label="Type"><span class="badge badge-${p.type === 'rent' ? 'rent' : 'sell'}">${p.type}</span></td>
      <td data-label="Price">₹${Number(p.price).toLocaleString("en-IN")}</td>
      <td data-label="Location">${escapeHtml(p.location || "—")}</td>
      <td data-label="Actions">
        <div class="actions">
          <button class="btn-icon" onclick="editProperty('${p.id}')" title="Edit"><i data-lucide="edit-2" style="width:16px;height:16px;"></i></button>
          <button class="btn-icon" onclick="deleteProperty('${p.id}')" title="Delete" style="color:var(--danger)"><i data-lucide="trash-2" style="width:16px;height:16px;"></i></button>
        </div>
      </td>
    </tr>
  `).join("");

  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 0);
  }
}

/**
 * Setup property form (Add / Edit)
 */
function setupPropertyForm() {
  const form = document.getElementById("property-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector("button[type='submit']");
    submitBtn.disabled = true;
    submitBtn.textContent = "Saving…";

    try {
      const title    = document.getElementById("prop-title").value.trim();
      const type     = document.getElementById("prop-type").value;
      const price    = document.getElementById("prop-price").value;
      const location = document.getElementById("prop-location").value.trim();
      const fileInput = document.getElementById("prop-image");

      let imageUrl = "";

      // If editing, preserve existing image unless new one is selected
      if (editingPropertyId) {
        const existing = allProperties.find(p => p.id === editingPropertyId);
        if (existing) imageUrl = existing.imageUrl || "";
      }

      // Upload new image if selected
      if (fileInput.files && fileInput.files[0]) {
        showToast("Uploading image…", "info");
        imageUrl = await uploadToCloudinary(fileInput.files[0]);
      }

      const data = {
        title,
        type,
        price: Number(price),
        location,
        imageUrl,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };

      if (editingPropertyId) {
        // Update existing
        await db.collection("properties").doc(editingPropertyId).update(data);
        showToast("Property updated successfully", "success");
        editingPropertyId = null;
      } else {
        // Create new
        data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        await db.collection("properties").add(data);
        showToast("Property added successfully", "success");
      }

      form.reset();
      document.getElementById("image-preview").innerHTML = "";
      closeModal("property-modal");
    } catch (err) {
      console.error("Error saving property:", err);
      showToast("Failed to save property: " + err.message, "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Save Property";
    }
  });

  // Image preview
  const fileInput = document.getElementById("prop-image");
  if (fileInput) {
    fileInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      const preview = document.getElementById("image-preview");
      if (file && preview) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          preview.innerHTML = `<img src="${ev.target.result}" alt="Preview">`;
        };
        reader.readAsDataURL(file);
      }
    });
  }
}

/**
 * Open Add Property modal
 */
function openAddProperty() {
  editingPropertyId = null;
  document.getElementById("property-form").reset();
  document.getElementById("image-preview").innerHTML = "";
  document.getElementById("property-modal-title").textContent = "Add Property";
  openModal("property-modal");
}

/**
 * Edit property — populate form and open modal
 */
function editProperty(id) {
  const prop = allProperties.find(p => p.id === id);
  if (!prop) return;

  editingPropertyId = id;
  document.getElementById("prop-title").value    = prop.title || "";
  document.getElementById("prop-type").value     = prop.type || "sell";
  document.getElementById("prop-price").value    = prop.price || "";
  document.getElementById("prop-location").value = prop.location || "";
  document.getElementById("property-modal-title").textContent = "Edit Property";

  const preview = document.getElementById("image-preview");
  if (prop.imageUrl) {
    preview.innerHTML = `<img src="${prop.imageUrl}" alt="Current">`;
  } else {
    preview.innerHTML = "";
  }

  openModal("property-modal");
}

/**
 * Delete property
 */
async function deleteProperty(id) {
  if (!confirm("Are you sure you want to delete this property?")) return;
  try {
    await db.collection("properties").doc(id).delete();
    showToast("Property deleted", "success");
  } catch (err) {
    console.error("Error deleting property:", err);
    showToast("Failed to delete property", "error");
  }
}

/**
 * Setup filters (search + type)
 */
function setupPropertyFilters() {
  const searchInput = document.getElementById("prop-search");
  const typeFilter  = document.getElementById("prop-filter-type");

  if (searchInput) {
    searchInput.addEventListener("input", applyPropertyFilters);
  }
  if (typeFilter) {
    typeFilter.addEventListener("change", applyPropertyFilters);
  }
}

function applyPropertyFilters() {
  const search = (document.getElementById("prop-search")?.value || "").toLowerCase();
  const type   = document.getElementById("prop-filter-type")?.value || "all";

  let filtered = allProperties;

  if (search) {
    filtered = filtered.filter(p =>
      (p.title || "").toLowerCase().includes(search) ||
      (p.location || "").toLowerCase().includes(search)
    );
  }

  if (type !== "all") {
    filtered = filtered.filter(p => p.type === type);
  }

  renderProperties(filtered);
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
