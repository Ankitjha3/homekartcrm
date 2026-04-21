/**
 * ============================================
 * HOMEKART CRM — Leads Module (v2)
 * ============================================
 * Lead management with:
 * - Full CRUD with extended fields
 * - Employee assignment workflow
 * - Status pipeline (New → Contacted → Site Visit → Negotiation → Closed)
 * - Excel export (SheetJS)
 * - Role-based views (admin sees all, employee sees assigned)
 */

let allLeads = [];
let allEmployeesForLeads = [];
let editingLeadId = null;
let currentLeadRole = "employee";
let currentLeadUserId = null;

document.addEventListener("DOMContentLoaded", () => {
  requireAuth((user, role) => {
    currentLeadRole = role;
    currentLeadUserId = user.uid;
    loadLeads();
    loadEmployeesForAssignment();
    setupLeadForm();
    setupLeadFilters();
  });
});

// ──────────────────────────────────────────
//  LOAD DATA
// ──────────────────────────────────────────

/** Load leads — no orderBy to avoid composite index issues */
function loadLeads() {
  db.collection("leads").onSnapshot(snap => {
    allLeads = [];
    snap.forEach(doc => {
      allLeads.push({ id: doc.id, ...doc.data() });
    });

    // Sort client-side (newest first by createdAt)
    allLeads.sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() || 0;
      const bTime = b.createdAt?.toMillis?.() || 0;
      return bTime - aTime;
    });

    updateLeadStats();
    applyLeadFilters();
  }, err => {
    console.error("Error loading leads:", err);
    showToast("Failed to load leads", "error");
  });
}

/** Load employees for assignment dropdown */
function loadEmployeesForAssignment() {
  db.collection("users").onSnapshot(snap => {
    allEmployeesForLeads = [];
    snap.forEach(doc => {
      const data = doc.data();
      if (data.role === "employee" || data.role === "admin") {
        allEmployeesForLeads.push({ id: doc.id, ...data });
      }
    });
    populateAssignDropdown();
    populateAssigneeFilter();
  });
}

/** Populate employee assignment dropdown in form */
function populateAssignDropdown() {
  const select = document.getElementById("lead-assignee");
  if (!select) return;
  const current = select.value;
  select.innerHTML = `<option value="">— Unassigned —</option>`;
  allEmployeesForLeads.forEach(emp => {
    select.innerHTML += `<option value="${emp.id}">${escapeHtml(emp.name || emp.email || emp.id)}</option>`;
  });
  if (current) select.value = current;
}

/** Populate employee filter dropdown in toolbar */
function populateAssigneeFilter() {
  const select = document.getElementById("lead-filter-assignee");
  if (!select) return;
  const current = select.value;
  select.innerHTML = `<option value="all">All Employees</option><option value="unassigned">Unassigned</option>`;
  allEmployeesForLeads.forEach(emp => {
    select.innerHTML += `<option value="${emp.id}">${escapeHtml(emp.name || emp.email || emp.id)}</option>`;
  });
  if (current) select.value = current;
}

// ──────────────────────────────────────────
//  STATS
// ──────────────────────────────────────────

function updateLeadStats() {
  const leads = getVisibleLeads();
  document.getElementById("stat-total-leads").textContent = leads.length;
  document.getElementById("stat-new-leads").textContent = leads.filter(l => l.status === "New").length;
  document.getElementById("stat-progress-leads").textContent = leads.filter(l =>
    ["Contacted", "Site Visit", "Negotiation", "In Progress"].includes(l.status)
  ).length;
  document.getElementById("stat-closed-leads").textContent = leads.filter(l =>
    ["Closed Won", "Closed Lost", "Closed"].includes(l.status)
  ).length;
}

/** Get leads visible to current user role */
function getVisibleLeads() {
  if (currentLeadRole === "admin") return allLeads;
  // Employees see only their assigned leads
  return allLeads.filter(l => l.assignedTo === currentLeadUserId);
}

// ──────────────────────────────────────────
//  RENDER TABLE
// ──────────────────────────────────────────

function renderLeads(leads) {
  const tbody = document.getElementById("leads-tbody");
  if (!tbody) return;

  if (leads.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="no-data">No leads found</td></tr>`;
    return;
  }

  tbody.innerHTML = leads.map((l, i) => {
    const assignee = allEmployeesForLeads.find(e => e.id === l.assignedTo);
    const assigneeName = assignee ? (assignee.name || assignee.email) : "Unassigned";

    const statusBadge = getStatusBadge(l.status);

    // Follow-up indicator
    let followUp = "—";
    if (l.followUpDate) {
      const today = new Date().toISOString().split("T")[0];
      const isOverdue = l.followUpDate < today;
      const isToday = l.followUpDate === today;
      followUp = isOverdue
        ? `<span style="color:var(--danger);font-weight:600;font-size:0.8rem;display:inline-flex;align-items:center;gap:4px;"><i data-lucide="alert-triangle" style="width:14px;height:14px;"></i> ${l.followUpDate}</span>`
        : isToday
        ? `<span style="color:var(--warning);font-weight:600;font-size:0.8rem;display:inline-flex;align-items:center;gap:4px;"><i data-lucide="pin" style="width:14px;height:14px;"></i> Today</span>`
        : `<span style="font-size:0.8rem;">${l.followUpDate}</span>`;
    }

    return `
      <tr>
        <td data-label="#">${i + 1}</td>
        <td data-label="Name">
          <div style="font-weight:600;color:var(--text-primary);cursor:pointer;" onclick="viewLeadDetail('${l.id}')">${escapeHtml(l.name)}</div>
          ${l.source ? `<div style="font-size:0.72rem;color:var(--text-muted);">${escapeHtml(l.source)}</div>` : ''}
        </td>
        <td data-label="Phone">
          ${l.phone ? `<a href="tel:${l.phone}" style="color:var(--info);">${escapeHtml(l.phone)}</a>` : '—'}
        </td>
        <td data-label="Requirement" style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(l.requirement || "—")}</td>
        <td data-label="Status">${statusBadge}</td>
        <td data-label="Assigned To" style="font-size:0.82rem;">${escapeHtml(assigneeName)}</td>
        <td data-label="Follow-Up">${followUp}</td>
        <td data-label="Actions">
          <div class="actions">
            <button class="btn-icon" onclick="viewLeadDetail('${l.id}')" title="View Details"><i data-lucide="eye" style="width:16px;height:16px;"></i></button>
            ${currentLeadRole === "admin" ? `
              <button class="btn-icon" onclick="editLead('${l.id}')" title="Edit"><i data-lucide="edit-2" style="width:16px;height:16px;"></i></button>
              <button class="btn-icon" onclick="deleteLead('${l.id}')" title="Delete" style="color:var(--danger);"><i data-lucide="trash-2" style="width:16px;height:16px;"></i></button>
            ` : (l.assignedTo === currentLeadUserId ? `
              <button class="btn-icon" onclick="quickUpdateStatus('${l.id}')" title="Update Status"><i data-lucide="check-square" style="width:16px;height:16px;"></i></button>
            ` : '')}
          </div>
        </td>
      </tr>
    `;
  }).join("");

  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 0);
  }
}

function getStatusBadge(status) {
  const map = {
    "New":         { class: "badge-new", iconStr: "sparkles" },
    "Contacted":   { class: "badge-progress", iconStr: "phone" },
    "In Progress": { class: "badge-progress", iconStr: "hourglass" },
    "Site Visit":  { class: "badge-progress", iconStr: "home" },
    "Negotiation": { class: "badge-progress", iconStr: "banknote" },
    "Closed Won":  { class: "badge-closed", iconStr: "check-circle" },
    "Closed Lost": { class: "", iconStr: "x-circle", style: "background:#fef2f2;color:#dc2626;border:1px solid #fecaca;" },
    "Closed":      { class: "badge-closed", iconStr: "check-circle" }
  };
  const m = map[status] || { class: "badge-new", iconStr: "circle" };
  const style = m.style ? `style="${m.style}"` : "";
  return `<span class="badge ${m.class}" ${style}><i data-lucide="${m.iconStr}" style="width:12px;height:12px;display:inline-block;vertical-align:middle;margin-right:2px;"></i> ${status}</span>`;
}

// ──────────────────────────────────────────
//  LEAD DETAIL VIEW
// ──────────────────────────────────────────

let currentViewingLeadId = null;

function viewLeadDetail(id) {
  const lead = allLeads.find(l => l.id === id);
  if (!lead) return;

  currentViewingLeadId = id;

  const assignee = allEmployeesForLeads.find(e => e.id === lead.assignedTo);
  const assigneeName = assignee ? (assignee.name || assignee.email) : "Unassigned";

  document.getElementById("lead-detail-title").textContent = lead.name;
  document.getElementById("lead-detail-body").innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(140px, 1fr));gap:1rem;">
      <div>
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Phone</div>
        <div style="font-size:0.9rem;">${lead.phone ? `<a href="tel:${lead.phone}" style="color:var(--info);">${escapeHtml(lead.phone)}</a>` : '—'}</div>
      </div>
      <div>
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Email</div>
        <div style="font-size:0.9rem;">${lead.email ? `<a href="mailto:${lead.email}" style="color:var(--info);">${escapeHtml(lead.email)}</a>` : '—'}</div>
      </div>
      <div>
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Source</div>
        <div style="font-size:0.9rem;">${escapeHtml(lead.source || "—")}</div>
      </div>
      <div>
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Budget</div>
        <div style="font-size:0.9rem;">${escapeHtml(lead.budget || "—")}</div>
      </div>
      <div>
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Status</div>
        <div>${getStatusBadge(lead.status)}</div>
      </div>
      <div>
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Assigned To</div>
        <div style="font-size:0.9rem;font-weight:500;">${escapeHtml(assigneeName)}</div>
      </div>
      <div style="grid-column:1/-1;">
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Requirement</div>
        <div style="font-size:0.9rem;">${escapeHtml(lead.requirement || "—")}</div>
      </div>
      <div>
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Follow-Up</div>
        <div style="font-size:0.9rem;">${lead.followUpDate || "—"}</div>
      </div>
      <div style="grid-column:1/-1;">
        <div style="font-size:0.72rem;font-weight:600;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:0.25rem;">Notes</div>
        <div style="font-size:0.9rem;white-space:pre-wrap;background:var(--bg-secondary);padding:0.75rem;border-radius:8px;margin-top:0.25rem;">${escapeHtml(lead.notes || "No notes added.")}</div>
      </div>
    </div>
    <div style="margin-top:1.25rem;padding-top:1rem;border-top:1px solid var(--border-light);display:flex;gap:0.5rem;flex-wrap:wrap;">
      ${currentLeadRole === "admin" ? `<button class="btn btn-outline btn-sm" onclick="editLead('${id}');closeModal('lead-detail-modal');"><i data-lucide="edit-2" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:4px;"></i> Edit</button>` : ''}
      ${currentLeadRole !== "admin" && lead.assignedTo === currentLeadUserId ? `<button class="btn btn-outline btn-sm" onclick="quickUpdateStatus('${id}')"><i data-lucide="check-square" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:4px;"></i> Update Status</button>` : ''}
      ${lead.phone ? `<a href="https://wa.me/91${lead.phone}?text=${encodeURIComponent(`Hi ${lead.name}, this is from Homekart. Following up on your property requirement.`)}" target="_blank" class="btn btn-outline btn-sm" style="color:#25d366;border-color:#25d366;"><i data-lucide="message-circle" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:4px;"></i> WhatsApp</a>` : ''}
      ${lead.phone ? `<a href="tel:${lead.phone}" class="btn btn-outline btn-sm"><i data-lucide="phone" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:4px;"></i> Call</a>` : ''}
    </div>
  `;

  // Render comments
  renderLeadComments(lead);

  // Enter key to add comment
  const commentInput = document.getElementById("lead-comment-input");
  if (commentInput) {
    commentInput.onkeydown = (e) => {
      if (e.key === "Enter") addComment();
    };
  }

  openModal("lead-detail-modal");

  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 0);
  }
}

// ──────────────────────────────────────────
//  FORM HANDLING
// ──────────────────────────────────────────

function setupLeadForm() {
  const form = document.getElementById("lead-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector("button[type='submit']");
    submitBtn.disabled = true;
    submitBtn.textContent = "Saving…";

    try {
      const data = {
        name:        document.getElementById("lead-name").value.trim(),
        phone:       document.getElementById("lead-phone").value.trim(),
        email:       document.getElementById("lead-email").value.trim(),
        source:      document.getElementById("lead-source").value,
        requirement: document.getElementById("lead-requirement").value.trim(),
        budget:      document.getElementById("lead-budget").value.trim(),
        status:      document.getElementById("lead-status").value,
        assignedTo:  document.getElementById("lead-assignee").value || null,
        followUpDate:document.getElementById("lead-followup").value || null,
        notes:       document.getElementById("lead-notes").value.trim(),
        updatedAt:   firebase.firestore.FieldValue.serverTimestamp()
      };

      // Get assignee name for quick reference
      if (data.assignedTo) {
        const emp = allEmployeesForLeads.find(e => e.id === data.assignedTo);
        data.assigneeName = emp ? (emp.name || emp.email) : "";
      } else {
        data.assigneeName = "";
      }

      if (editingLeadId) {
        await db.collection("leads").doc(editingLeadId).update(data);
        showToast("Lead updated", "success");
        editingLeadId = null;
      } else {
        data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        data.createdBy = currentLeadUserId;
        await db.collection("leads").add(data);
        showToast("Lead added", "success");
      }

      form.reset();
      closeModal("lead-modal");
    } catch (err) {
      console.error("Error saving lead:", err);
      showToast(err.message || "Failed to save lead", "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Save Lead";
    }
  });
}

function openAddLead() {
  editingLeadId = null;
  document.getElementById("lead-form").reset();
  document.getElementById("lead-modal-title").textContent = "Add Lead";
  populateAssignDropdown();
  openModal("lead-modal");
}

function editLead(id) {
  const lead = allLeads.find(l => l.id === id);
  if (!lead) return;

  editingLeadId = id;
  document.getElementById("lead-name").value        = lead.name || "";
  document.getElementById("lead-phone").value       = lead.phone || "";
  document.getElementById("lead-email").value       = lead.email || "";
  document.getElementById("lead-source").value      = lead.source || "";
  document.getElementById("lead-requirement").value = lead.requirement || "";
  document.getElementById("lead-budget").value      = lead.budget || "";
  document.getElementById("lead-status").value      = lead.status || "New";
  document.getElementById("lead-followup").value    = lead.followUpDate || "";
  document.getElementById("lead-notes").value       = lead.notes || "";
  document.getElementById("lead-modal-title").textContent = "Edit Lead";

  populateAssignDropdown();
  setTimeout(() => {
    document.getElementById("lead-assignee").value = lead.assignedTo || "";
  }, 50);

  openModal("lead-modal");
}

async function deleteLead(id) {
  if (!confirm("Are you sure you want to delete this lead?")) return;
  try {
    await db.collection("leads").doc(id).delete();
    showToast("Lead deleted", "success");
  } catch (err) {
    console.error("Error deleting lead:", err);
    showToast("Failed to delete lead", "error");
  }
}

// ──────────────────────────────────────────
//  EMPLOYEE: Quick Status Update
// ──────────────────────────────────────────

async function quickUpdateStatus(id) {
  const lead = allLeads.find(l => l.id === id);
  if (!lead) return;

  const statuses = ["New", "Contacted", "Site Visit", "Negotiation", "Closed Won", "Closed Lost"];
  const currentIdx = statuses.indexOf(lead.status);
  const statusList = statuses.map((s, i) => `${i + 1}. ${s}${i === currentIdx ? " (current)" : ""}`).join("\n");

  const choice = prompt(`Update status for "${lead.name}":\n\n${statusList}\n\nEnter number (1-${statuses.length}):`);
  if (!choice) return;

  const idx = parseInt(choice) - 1;
  if (idx < 0 || idx >= statuses.length) {
    showToast("Invalid selection", "error");
    return;
  }

  const note = prompt("Add a note (optional):");

  try {
    const updateData = {
      status: statuses[idx],
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    if (note) {
      updateData.notes = (lead.notes ? lead.notes + "\n" : "") + `[${new Date().toLocaleDateString("en-IN")}] ${note}`;
    }
    await db.collection("leads").doc(id).update(updateData);
    showToast(`Status updated to "${statuses[idx]}"`, "success");
  } catch (err) {
    console.error("Error updating status:", err);
    showToast("Failed to update. You may not have permission.", "error");
  }
}

// ──────────────────────────────────────────
//  FILTERS
// ──────────────────────────────────────────

function setupLeadFilters() {
  const searchInput    = document.getElementById("lead-search");
  const statusFilter   = document.getElementById("lead-filter-status");
  const assigneeFilter = document.getElementById("lead-filter-assignee");

  if (searchInput) searchInput.addEventListener("input", applyLeadFilters);
  if (statusFilter) statusFilter.addEventListener("change", applyLeadFilters);
  if (assigneeFilter) assigneeFilter.addEventListener("change", applyLeadFilters);
}

function applyLeadFilters() {
  const search   = (document.getElementById("lead-search")?.value || "").toLowerCase();
  const status   = document.getElementById("lead-filter-status")?.value || "all";
  const assignee = document.getElementById("lead-filter-assignee")?.value || "all";

  let filtered = getVisibleLeads();

  if (search) {
    filtered = filtered.filter(l =>
      (l.name || "").toLowerCase().includes(search) ||
      (l.phone || "").toLowerCase().includes(search) ||
      (l.requirement || "").toLowerCase().includes(search) ||
      (l.email || "").toLowerCase().includes(search) ||
      (l.source || "").toLowerCase().includes(search)
    );
  }

  if (status !== "all") {
    filtered = filtered.filter(l => l.status === status);
  }

  if (assignee === "unassigned") {
    filtered = filtered.filter(l => !l.assignedTo);
  } else if (assignee !== "all") {
    filtered = filtered.filter(l => l.assignedTo === assignee);
  }

  renderLeads(filtered);
}

// ──────────────────────────────────────────
//  EXCEL IMPORT & EXPORT
// ──────────────────────────────────────────

async function importLeadsFromExcel(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (typeof XLSX === "undefined") {
    showToast("Excel library is loading. Please try again.", "error");
    return;
  }

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const json = XLSX.utils.sheet_to_json(worksheet, { defval: "" });

      if (json.length === 0) {
        showToast("The Excel file is empty", "warning");
        return;
      }

      let importedCount = 0;
      let errorCount = 0;

      showToast("Importing leads...", "info");

      for (const row of json) {
        const normalizedRow = {};
        for (const key in row) {
          normalizedRow[key.toString().trim().toLowerCase()] = row[key];
        }

        const name = normalizedRow["name"] || normalizedRow["lead name"] || "";
        const phone = normalizedRow["phone"] || normalizedRow["phone number"] || normalizedRow["mobile"] || "";
        const email = normalizedRow["email"] || "";
        const requirement = normalizedRow["requirement"] || "";
        const budget = normalizedRow["budget"] || "";
        const source = normalizedRow["source"] || "Other";
        const status = normalizedRow["status"] || "New";

        if (!name) {
          errorCount++;
          continue; // Skip without name
        }

        const leadData = {
          name: name.toString().trim(),
          phone: phone.toString().trim(),
          email: email.toString().trim(),
          requirement: requirement.toString().trim(),
          budget: budget.toString().trim(),
          source: source.toString().trim(),
          status: status.toString().trim(),
          assignedTo: "",
          followUpDate: "",
          notes: "Imported from Excel",
          comments: [],
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };

        await db.collection("leads").add(leadData);
        importedCount++;
      }

      showToast(`Imported ${importedCount} leads successfully${errorCount > 0 ? ` (${errorCount} skipped)` : ''}.`, "success");
      
    } catch (err) {
      console.error("Error importing Excel:", err);
      showToast("Failed to parse Excel file.", "error");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsArrayBuffer(file);
}

function exportLeadsToExcel() {
  if (typeof XLSX === "undefined") {
    showToast("Excel library is loading. Please try again.", "error");
    return;
  }

  const leads = getVisibleLeads();
  if (leads.length === 0) {
    showToast("No leads to export", "error");
    return;
  }

  // Build rows
  const rows = leads.map((l, i) => {
    const assignee = allEmployeesForLeads.find(e => e.id === l.assignedTo);
    return {
      "#": i + 1,
      "Name": l.name || "",
      "Phone": l.phone || "",
      "Email": l.email || "",
      "Source": l.source || "",
      "Requirement": l.requirement || "",
      "Budget": l.budget || "",
      "Status": l.status || "",
      "Assigned To": assignee ? (assignee.name || assignee.email) : "Unassigned",
      "Follow-Up Date": l.followUpDate || "",
      "Notes": l.notes || "",
      "Created": l.createdAt?.toDate?.()?.toLocaleDateString("en-IN") || ""
    };
  });

  // Create workbook
  const ws = XLSX.utils.json_to_sheet(rows);

  // Auto-size columns
  const colWidths = Object.keys(rows[0]).map(key => ({
    wch: Math.max(key.length, ...rows.map(r => String(r[key]).length).slice(0, 50)) + 2
  }));
  ws["!cols"] = colWidths;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Leads");

  // Download
  const dateStr = new Date().toISOString().split("T")[0];
  XLSX.writeFile(wb, `Homekart_Leads_${dateStr}.xlsx`);
  showToast("Leads exported to Excel ✓", "success");
}

// ──────────────────────────────────────────
//  UTILITIES
// ──────────────────────────────────────────

if (typeof escapeHtml === "undefined") {
  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }
}

// ──────────────────────────────────────────
//  COMMENTS SYSTEM
// ──────────────────────────────────────────

/** Render comments for a lead inside the detail modal */
function renderLeadComments(lead) {
  const listEl = document.getElementById("lead-comments-list");
  if (!listEl) return;

  const comments = lead.comments || [];

  if (comments.length === 0) {
    listEl.innerHTML = `<div style="color:var(--text-muted);font-size:0.82rem;padding:0.5rem 0;">No comments yet. Be the first to add one.</div>`;
    return;
  }

  // Show comments newest last (chronological)
  listEl.innerHTML = comments.map(c => {
    const initial = (c.by || "?").charAt(0).toUpperCase();
    return `
      <div class="lead-comment-item">
        <div class="lead-comment-avatar">${initial}</div>
        <div class="lead-comment-body">
          <div class="lead-comment-meta">
            <span class="lead-comment-author">${escapeHtml(c.by || "Unknown")}</span>
            <span class="lead-comment-date">${c.date || ""} ${c.time || ""}</span>
          </div>
          <div class="lead-comment-text">${escapeHtml(c.text || "")}</div>
        </div>
      </div>`;
  }).join("");

  // Scroll to bottom
  listEl.scrollTop = listEl.scrollHeight;
}

/** Add a comment to the currently viewed lead */
async function addComment() {
  if (!currentViewingLeadId) return;

  const input = document.getElementById("lead-comment-input");
  const text = input?.value?.trim();
  if (!text) {
    showToast("Please enter a comment", "error");
    return;
  }

  const btn = document.getElementById("btn-add-comment");
  btn.disabled = true;
  btn.textContent = "Sending…";

  try {
    // Get current user name
    const user = auth.currentUser;
    let userName = user.email?.split("@")[0] || "User";
    try {
      const userDoc = await db.collection("users").doc(user.uid).get();
      if (userDoc.exists && userDoc.data().name) {
        userName = userDoc.data().name;
      }
    } catch (e) { /* fallback to email */ }

    const now = new Date();
    const comment = {
      text: text,
      by: userName,
      uid: user.uid,
      date: now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
      time: now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }),
      timestamp: now.toISOString()
    };

    // Add comment to the lead's comments array
    await db.collection("leads").doc(currentViewingLeadId).update({
      comments: firebase.firestore.FieldValue.arrayUnion(comment)
    });

    input.value = "";
    showToast("Comment added ✓", "success");

    // Refresh view — the onSnapshot will update allLeads, but we need to
    // re-render comments manually since modal is already open
    const updatedDoc = await db.collection("leads").doc(currentViewingLeadId).get();
    if (updatedDoc.exists) {
      const updatedLead = { id: updatedDoc.id, ...updatedDoc.data() };
      renderLeadComments(updatedLead);
    }

  } catch (err) {
    console.error("Error adding comment:", err);
    showToast("Failed to add comment: " + err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Send";
  }
}
