/**
 * ============================================
 * HOMEKART CRM — Dashboard Module (v2)
 * ============================================
 * Displays:
 *  - Summary stat cards with real-time counts
 *  - Hot / Interested leads cards
 *  - Recent leads table with latest comments
 *  - Recent properties showcase grid
 */

let dashEmployees = [];

document.addEventListener("DOMContentLoaded", () => {
  requireAuth((user, role) => {
    loadDashboardStats();
    loadDashboardEmployees();
    loadHotLeads();
    loadRecentLeads();
    loadRecentProperties();
  });
});

/**
 * Load dashboard statistics in real-time
 */
function loadDashboardStats() {
  // Total Properties
  db.collection("properties").onSnapshot(snap => {
    const el = document.getElementById("stat-properties");
    if (el) el.textContent = snap.size;
  });

  // Total Leads
  db.collection("leads").onSnapshot(snap => {
    const el = document.getElementById("stat-leads");
    if (el) el.textContent = snap.size;

    // Count by status
    let newCount = 0, progressCount = 0, closedCount = 0;
    snap.forEach(doc => {
      const s = doc.data().status;
      if (s === "New") newCount++;
      else if (["Contacted", "In Progress", "Site Visit", "Negotiation"].includes(s)) progressCount++;
      else if (["Closed", "Closed Won", "Closed Lost"].includes(s)) closedCount++;
    });
    const newEl = document.getElementById("stat-leads-new");
    const progEl = document.getElementById("stat-leads-progress");
    const closedEl = document.getElementById("stat-leads-closed");
    if (newEl) newEl.textContent = newCount;
    if (progEl) progEl.textContent = progressCount;
    if (closedEl) closedEl.textContent = closedCount;
  });

  // Total Employees
  db.collection("users").where("role", "==", "employee").onSnapshot(snap => {
    const el = document.getElementById("stat-employees");
    if (el) el.textContent = snap.size;
  });

  // Today's attendance
  const today = new Date().toISOString().split("T")[0];
  db.collection("attendance_checkins")
    .where("date", "==", today)
    .onSnapshot(snap => {
      let approvedCount = 0;
      snap.forEach(doc => {
        if (doc.data().status === "approved") approvedCount++;
      });
      const el = document.getElementById("stat-attendance");
      if (el) el.textContent = approvedCount;
    });
}

/**
 * Load employees for reference (lead assignment names)
 */
function loadDashboardEmployees() {
  db.collection("users").onSnapshot(snap => {
    dashEmployees = [];
    snap.forEach(doc => {
      dashEmployees.push({ id: doc.id, ...doc.data() });
    });
  });
}

function getEmployeeName(id) {
  if (!id) return "Unassigned";
  const emp = dashEmployees.find(e => e.id === id);
  return emp ? (emp.name || emp.email || id) : "Unknown";
}

// ──────────────────────────────────────────
//  HOT / INTERESTED LEADS
// ──────────────────────────────────────────

function loadHotLeads() {
  const grid = document.getElementById("hot-leads-grid");
  if (!grid) return;

  db.collection("leads").onSnapshot(snap => {
    const leads = [];
    snap.forEach(doc => {
      leads.push({ id: doc.id, ...doc.data() });
    });

    // Hot leads = In active pipeline stages (Contacted, Site Visit, Negotiation) + New with follow-up today/overdue
    const today = new Date().toISOString().split("T")[0];
    const hotLeads = leads.filter(l => {
      const isActive = ["Contacted", "Site Visit", "Negotiation"].includes(l.status);
      const isUrgentNew = l.status === "New" && l.followUpDate && l.followUpDate <= today;
      return isActive || isUrgentNew;
    });

    // Sort: overdue follow-ups first, then by status priority
    const statusPriority = { "Negotiation": 0, "Site Visit": 1, "Contacted": 2, "New": 3 };
    hotLeads.sort((a, b) => {
      // Overdue first
      const aOverdue = a.followUpDate && a.followUpDate < today ? -1 : 0;
      const bOverdue = b.followUpDate && b.followUpDate < today ? -1 : 0;
      if (aOverdue !== bOverdue) return aOverdue - bOverdue;
      return (statusPriority[a.status] || 9) - (statusPriority[b.status] || 9);
    });

    // Show max 6
    const display = hotLeads.slice(0, 6);

    if (display.length === 0) {
      grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:2rem;color:var(--text-muted);background:var(--white);border:1px solid var(--border-light);border-radius:var(--radius-lg);">
          <div style="margin-bottom:0.5rem;display:flex;justify-content:center;color:var(--primary);"><i data-lucide="target" style="width:32px;height:32px;"></i></div>
          No hot leads right now. All caught up!
        </div>`;
      return;
    }

    grid.innerHTML = display.map(l => {
      const assigneeName = getEmployeeName(l.assignedTo);
      const statusBadge = getDashStatusBadge(l.status);
      const isOverdue = l.followUpDate && l.followUpDate < today;
      const isToday = l.followUpDate === today;

      let followUpHtml = "";
      if (isOverdue) {
        followUpHtml = `<div style="color:var(--danger);font-weight:600;font-size:0.75rem;margin-top:0.5rem;display:flex;align-items:center;gap:4px;"><i data-lucide="alert-triangle" style="width:14px;height:14px;"></i> Overdue: ${l.followUpDate}</div>`;
      } else if (isToday) {
        followUpHtml = `<div style="color:var(--warning);font-weight:600;font-size:0.75rem;margin-top:0.5rem;display:flex;align-items:center;gap:4px;"><i data-lucide="pin" style="width:14px;height:14px;"></i> Follow-up Today</div>`;
      } else if (l.followUpDate) {
        followUpHtml = `<div style="color:var(--text-muted);font-size:0.75rem;margin-top:0.5rem;display:flex;align-items:center;gap:4px;"><i data-lucide="calendar" style="width:14px;height:14px;"></i> ${l.followUpDate}</div>`;
      }

      // Get latest comment
      const latestComment = l.comments && l.comments.length > 0
        ? l.comments[l.comments.length - 1]
        : null;

      let commentHtml = "";
      if (latestComment) {
        commentHtml = `
          <div style="margin-top:0.5rem;padding:0.5rem;background:var(--bg-secondary);border-radius:var(--radius-sm);border-left:2px solid var(--info);">
            <div style="font-size:0.7rem;color:var(--text-muted);margin-bottom:0.15rem;">${escapeHtml(latestComment.by || "")} · ${latestComment.date || ""}</div>
            <div style="font-size:0.78rem;color:var(--text-secondary);">${escapeHtml((latestComment.text || "").substring(0, 80))}${(latestComment.text || "").length > 80 ? "…" : ""}</div>
          </div>`;
      }

      return `
        <div class="hot-lead-card" onclick="window.location.href='leads.html'">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.5rem;">
            <div style="font-weight:700;font-size:0.92rem;color:var(--text-primary);">${escapeHtml(l.name)}</div>
            ${statusBadge}
          </div>
          ${l.requirement ? `<div style="font-size:0.8rem;color:var(--text-secondary);margin-bottom:0.35rem;">${escapeHtml(l.requirement.substring(0, 60))}${l.requirement.length > 60 ? "…" : ""}</div>` : ""}
          ${l.budget ? `<div style="font-size:0.78rem;color:var(--text-muted);display:flex;align-items:center;gap:4px;"><i data-lucide="banknote" style="width:14px;height:14px;"></i> ${escapeHtml(l.budget)}</div>` : ""}
          <div style="font-size:0.78rem;color:var(--text-muted);margin-top:0.25rem;display:flex;align-items:center;gap:4px;"><i data-lucide="user" style="width:14px;height:14px;"></i> ${escapeHtml(assigneeName)}</div>
          ${followUpHtml}
          ${commentHtml}
        </div>`;
    }).join("");

    if (window.lucide) {
      setTimeout(() => lucide.createIcons(), 0);
    }
  });
}

// ──────────────────────────────────────────
//  RECENT LEADS TABLE (with latest comment)
// ──────────────────────────────────────────

function loadRecentLeads() {
  const tbody = document.getElementById("recent-leads-tbody");
  if (!tbody) return;

  db.collection("leads").onSnapshot(snap => {
    const leads = [];
    snap.forEach(doc => {
      leads.push({ id: doc.id, ...doc.data() });
    });

    // Sort newest first
    leads.sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() || 0;
      const bTime = b.createdAt?.toMillis?.() || 0;
      return bTime - aTime;
    });

    // Show top 8
    const recent = leads.slice(0, 8);

    if (recent.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="no-data">No leads yet</td></tr>`;
      return;
    }

    tbody.innerHTML = recent.map((l, i) => {
      const assigneeName = getEmployeeName(l.assignedTo);
      const statusBadge = getDashStatusBadge(l.status);

      // Follow-up
      let followUp = "—";
      if (l.followUpDate) {
        const today = new Date().toISOString().split("T")[0];
        const isOverdue = l.followUpDate < today;
        const isToday = l.followUpDate === today;
        followUp = isOverdue
          ? `<span style="color:var(--danger);font-weight:600;font-size:0.8rem;display:inline-flex;align-items:center;gap:2px;"><i data-lucide="alert-triangle" style="width:12px;height:12px;"></i> ${l.followUpDate}</span>`
          : isToday
          ? `<span style="color:var(--warning);font-weight:600;font-size:0.8rem;display:inline-flex;align-items:center;gap:2px;"><i data-lucide="pin" style="width:12px;height:12px;"></i> Today</span>`
          : `<span style="font-size:0.8rem;">${l.followUpDate}</span>`;
      }

      // Latest comment
      let commentHtml = `<span style="color:var(--text-faint);font-size:0.8rem;">No comments</span>`;
      if (l.comments && l.comments.length > 0) {
        const latest = l.comments[l.comments.length - 1];
        commentHtml = `
          <div style="font-size:0.78rem;color:var(--text-secondary);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:4px;" title="${escapeHtml(latest.text || "")}">
            <i data-lucide="message-square" style="width:12px;height:12px;flex-shrink:0;"></i> ${escapeHtml((latest.text || "").substring(0, 50))}${(latest.text || "").length > 50 ? "…" : ""}
          </div>
          <div style="font-size:0.68rem;color:var(--text-muted);">${escapeHtml(latest.by || "")} · ${latest.date || ""}</div>`;
      }

      return `
        <tr>
          <td data-label="#">${i + 1}</td>
          <td data-label="Name">
            <div style="font-weight:600;color:var(--text-primary);">${escapeHtml(l.name)}</div>
            ${l.phone ? `<div style="font-size:0.72rem;color:var(--text-muted);">${escapeHtml(l.phone)}</div>` : ""}
          </td>
          <td data-label="Status">${statusBadge}</td>
          <td data-label="Assigned To" style="font-size:0.82rem;">${escapeHtml(assigneeName)}</td>
          <td data-label="Latest Comment">${commentHtml}</td>
          <td data-label="Follow-Up">${followUp}</td>
        </tr>`;
    }).join("");

    if (window.lucide) {
      setTimeout(() => lucide.createIcons(), 0);
    }
  });
}

// ──────────────────────────────────────────
//  RECENT PROPERTIES (card grid)
// ──────────────────────────────────────────

function loadRecentProperties() {
  const grid = document.getElementById("dash-properties-grid");
  if (!grid) return;

  db.collection("properties").onSnapshot(snap => {
    const properties = [];
    snap.forEach(doc => {
      properties.push({ id: doc.id, ...doc.data() });
    });

    // Sort newest first
    properties.sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() || 0;
      const bTime = b.createdAt?.toMillis?.() || 0;
      return bTime - aTime;
    });

    // Show top 6
    const recent = properties.slice(0, 6);

    if (recent.length === 0) {
      grid.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:2rem;color:var(--text-muted);background:var(--white);border:1px solid var(--border-light);border-radius:var(--radius-lg);">
          <div style="margin-bottom:0.5rem;display:flex;justify-content:center;color:var(--primary);"><i data-lucide="home" style="width:32px;height:32px;"></i></div>
          No properties added yet.
          <a href="properties.html" style="color:var(--info);margin-left:0.25rem;">Add one →</a>
        </div>`;
      return;
    }

    grid.innerHTML = recent.map(p => {
      const typeBadge = p.type === "rent"
        ? `<span class="badge badge-rent">${p.type}</span>`
        : `<span class="badge badge-sell">${p.type}</span>`;

      return `
        <div class="dash-property-card" onclick="window.location.href='properties.html'">
          <div class="dash-property-img">
            ${p.imageUrl
              ? `<img src="${p.imageUrl}" alt="${escapeHtml(p.title)}">`
              : `<div class="dash-property-noimg"><i data-lucide="image" style="width:32px;height:32px;"></i></div>`
            }
            <div class="dash-property-type">${typeBadge}</div>
          </div>
          <div class="dash-property-info">
            <div class="dash-property-title">${escapeHtml(p.title)}</div>
            <div class="dash-property-price">₹${Number(p.price || 0).toLocaleString("en-IN")}</div>
            ${p.location ? `<div class="dash-property-location" style="display:flex;align-items:center;gap:4px;"><i data-lucide="map-pin" style="width:12px;height:12px;"></i> ${escapeHtml(p.location)}</div>` : ""}
          </div>
        </div>`;
    }).join("");

    if (window.lucide) {
      setTimeout(() => lucide.createIcons(), 0);
    }
  });
}

// ──────────────────────────────────────────
//  HELPERS
// ──────────────────────────────────────────

function getDashStatusBadge(status) {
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

function escapeHtml(str) {
  if (!str) return "";
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
