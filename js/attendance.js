/**
 * ============================================
 * HOMEKART CRM — Attendance Module (v2)
 * ============================================
 * Employee: Selfie + GPS check-in
 * Admin: Review, approve/reject, WhatsApp share
 */

let currentUserRole = "employee";
let currentUserId   = null;
let currentUserName = "";
let adminDateFilter  = new Date().toISOString().split("T")[0];
let cameraStream     = null;
let capturedBlob     = null;
let capturedLocation = null;

document.addEventListener("DOMContentLoaded", () => {
  requireAuth(async (user, role) => {
    currentUserRole = role;
    currentUserId   = user.uid;

    // Get user name from Firestore
    const userDoc = await db.collection("users").doc(user.uid).get();
    if (userDoc.exists) {
      currentUserName = userDoc.data().name || user.email.split("@")[0];
    } else {
      currentUserName = user.email.split("@")[0];
    }

    if (role === "admin") {
      // Show admin view
      document.getElementById("admin-attendance-section").style.display = "block";
      document.getElementById("employee-checkin-section").style.display = "none";

      const dateInput = document.getElementById("admin-date-filter");
      dateInput.value = adminDateFilter;
      dateInput.addEventListener("change", (e) => {
        adminDateFilter = e.target.value;
        loadAllCheckins();
      });

      loadAllCheckins();
    } else {
      // Show employee view
      document.getElementById("employee-checkin-section").style.display = "block";
      document.getElementById("admin-attendance-section").style.display = "none";
      loadMyCheckinStatus();
    }
  });
});

// ──────────────────────────────────────────
//  EMPLOYEE: Check-In Flow
// ──────────────────────────────────────────

/** Load today's check-in status for the employee */
function loadMyCheckinStatus() {
  const today = new Date().toISOString().split("T")[0];
  const statusEl = document.getElementById("checkin-status");

  db.collection("attendance_checkins")
    .where("employeeId", "==", currentUserId)
    .onSnapshot(snap => {
      // Filter for today's date client-side to avoid composite index
      const todayDocs = [];
      snap.forEach(doc => {
        const data = doc.data();
        if (data.date === today) todayDocs.push({ id: doc.id, ...data });
      });

      if (todayDocs.length === 0) {
        // No check-in today
        statusEl.innerHTML = `
          <div class="checkin-not-done">
            <div style="margin-bottom:0.75rem;color:var(--primary);"><i data-lucide="camera" style="width:40px;height:40px;"></i></div>
            <h3 style="margin-bottom:0.5rem;">You haven't checked in today</h3>
            <p style="color:var(--text-muted);font-size:0.85rem;margin-bottom:1.5rem;">
              Take a selfie and share your location to mark your attendance.
            </p>
            <button class="btn btn-primary" onclick="startCheckin()">
              📷 Start Check-In
            </button>
          </div>
        `;
      } else {
        const data = todayDocs[0];
        const statusBadge = data.status === "approved"
          ? '<span class="badge badge-closed">✓ Approved</span>'
          : data.status === "rejected"
          ? '<span class="badge" style="background:#fef2f2;color:#dc2626;border:1px solid #fecaca;">✕ Rejected</span>'
          : '<span class="badge badge-progress">⏳ Pending Review</span>';

        const time = data.checkinTime || "—";
        const mapLink = data.latitude && data.longitude
          ? `<a href="https://www.google.com/maps?q=${data.latitude},${data.longitude}" target="_blank" style="color:var(--info);font-weight:500;">📍 View Location</a>`
          : "Location unavailable";

        statusEl.innerHTML = `
          <div class="checkin-done">
            <div style="display:flex;align-items:center;gap:1rem;flex-wrap:wrap;">
              ${data.selfieUrl ? `<img src="${data.selfieUrl}" style="width:80px;height:80px;object-fit:cover;border-radius:12px;border:1px solid var(--border-light);" alt="Selfie">` : ''}
              <div>
                <h3 style="margin-bottom:0.35rem;">Today's Check-In ${statusBadge}</h3>
                <p style="color:var(--text-muted);font-size:0.85rem;display:flex;align-items:center;gap:4px;"><i data-lucide="clock" style="width:14px;height:14px;"></i> ${time}</p>
                <p style="font-size:0.85rem;margin-top:0.25rem;">${mapLink}</p>
                ${data.locationAddress ? `<p style="font-size:0.82rem;color:var(--text-secondary);margin-top:0.2rem;display:flex;align-items:center;gap:4px;"><i data-lucide="map-pin" style="width:14px;height:14px;"></i> ${escapeHtml(data.locationAddress)}</p>` : ''}
              </div>
            </div>
          </div>
        `;
      }
    }, err => {
      console.error("Error loading check-in status:", err);
      statusEl.innerHTML = `<p style="color:var(--danger);">Failed to load check-in status. Please refresh.</p>`;
    });

  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 0);
  }
}

/** Start the check-in process — open camera + get location */
function startCheckin() {
  const cameraSection = document.getElementById("camera-section");
  cameraSection.style.display = "block";
  capturedBlob = null;
  capturedLocation = null;

  // Reset UI
  document.getElementById("selfie-preview-wrap").style.display = "none";
  document.getElementById("camera-feed").style.display = "block";
  document.getElementById("btn-capture").style.display = "inline-flex";
  document.getElementById("btn-retake").style.display = "none";
  document.getElementById("btn-submit-checkin").style.display = "none";

  // Start camera
  startCamera();

  // Get location
  getLocation();
}

/** Start camera stream */
async function startCamera() {
  try {
    const video = document.getElementById("camera-feed");
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false
    });
    video.srcObject = cameraStream;
  } catch (err) {
    console.error("Camera error:", err);
    showToast("Camera access denied. Please allow camera permission.", "error");
  }
}

/** Get GPS location */
function getLocation() {
  const locInfo = document.getElementById("location-info");

  if (!navigator.geolocation) {
    locInfo.textContent = "⚠️ Geolocation not supported by your browser.";
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      capturedLocation = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy)
      };

      // Try reverse geocoding with free API
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&zoom=18`);
        const geo = await res.json();
        capturedLocation.address = geo.display_name || "";
        locInfo.innerHTML = `📍 <strong>${escapeHtml(capturedLocation.address)}</strong><br><span style="font-size:0.75rem;color:var(--text-faint);">Accuracy: ±${capturedLocation.accuracy}m</span>`;
      } catch {
        locInfo.innerHTML = `📍 ${capturedLocation.latitude.toFixed(6)}, ${capturedLocation.longitude.toFixed(6)}<br><span style="font-size:0.75rem;color:var(--text-faint);">Accuracy: ±${capturedLocation.accuracy}m</span>`;
      }
    },
    (err) => {
      console.error("Location error:", err);
      // Fallback if location fails so employee is not blocked, but we record it failed
      capturedLocation = { latitude: 0, longitude: 0, address: "Location Access Denied / Timeout", accuracy: 0 };
      locInfo.innerHTML = "⚠️ <span style='color:var(--danger);'>Location access denied or failed. Check-in will be marked without GPS.</span>";
    },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 10000 }
  );
}

/** Capture selfie from video feed */
function captureSelfie() {
  const video  = document.getElementById("camera-feed");
  const canvas = document.getElementById("camera-canvas");
  const preview = document.getElementById("selfie-preview");

  // Draw video frame to canvas (compressed)
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, 640, 480);

  // Convert to blob
  canvas.toBlob((blob) => {
    capturedBlob = blob;
    preview.src = URL.createObjectURL(blob);

    // Show preview, hide video
    video.style.display = "none";
    document.getElementById("selfie-preview-wrap").style.display = "block";
    document.getElementById("btn-capture").style.display = "none";
    document.getElementById("btn-retake").style.display = "inline-flex";
    document.getElementById("btn-submit-checkin").style.display = "inline-flex";

    // Stop camera to save battery
    stopCamera();
  }, "image/jpeg", 0.7);
}

/** Retake selfie */
function retakeSelfie() {
  capturedBlob = null;
  document.getElementById("selfie-preview-wrap").style.display = "none";
  document.getElementById("camera-feed").style.display = "block";
  document.getElementById("btn-capture").style.display = "inline-flex";
  document.getElementById("btn-retake").style.display = "none";
  document.getElementById("btn-submit-checkin").style.display = "none";
  startCamera();
}

/** Cancel camera */
function cancelCamera() {
  stopCamera();
  document.getElementById("camera-section").style.display = "none";
}

/** Stop camera stream */
function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(t => t.stop());
    cameraStream = null;
  }
}

/** Submit check-in to Firestore */
async function submitCheckin() {
  const submitBtn = document.getElementById("btn-submit-checkin");
  submitBtn.disabled = true;
  submitBtn.textContent = "Submitting…";

  try {
    if (!capturedBlob) throw new Error("Please capture a selfie first.");
    if (!capturedLocation) throw new Error("Location not available. Please enable location access.");

    // Upload selfie
    let selfieUrl = "";
    if (CLOUDINARY_CLOUD_NAME !== "YOUR_CLOUD_NAME") {
      // Upload to Cloudinary
      selfieUrl = await uploadToCloudinary(new File([capturedBlob], "selfie.jpg", { type: "image/jpeg" }));
    } else {
      // Store as data URL (fallback)
      selfieUrl = await blobToDataUrl(capturedBlob);
    }

    const now = new Date();
    const checkinData = {
      employeeId: currentUserId,
      employeeName: currentUserName,
      selfieUrl: selfieUrl,
      latitude: capturedLocation.latitude,
      longitude: capturedLocation.longitude,
      locationAddress: capturedLocation.address || "",
      date: now.toISOString().split("T")[0],
      checkinTime: now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }),
      status: "approved", // Automatically approved upon submission
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    await db.collection("attendance_checkins").add(checkinData);

    showToast("Attendance automatically marked as Present (Approved)! ✓", "success");
    cancelCamera();

  } catch (err) {
    console.error("Check-in error:", err);
    showToast(err.message || "Failed to submit check-in", "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "✓ Submit Check-In";
  }
}

/** Convert blob to data URL */
function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

// ──────────────────────────────────────────
//  ADMIN: Review Check-Ins
// ──────────────────────────────────────────

/** Load all check-ins for the selected date */
function loadAllCheckins() {
  // Pending check-ins
  db.collection("attendance_checkins")
    .where("date", "==", adminDateFilter)
    .onSnapshot(snap => {
      const pending = [];
      const all = [];

      snap.forEach(doc => {
        const data = { id: doc.id, ...doc.data() };
        all.push(data);
        if (data.status === "pending") pending.push(data);
      });

      // Sort by time (newest first) — client-side to avoid composite index
      all.sort((a, b) => (b.checkinTime || "").localeCompare(a.checkinTime || ""));
      pending.sort((a, b) => (b.checkinTime || "").localeCompare(a.checkinTime || ""));

      renderPendingCheckins(pending);
      renderAllRecords(all);
    }, err => {
      console.error("Error loading check-ins:", err);
      // Might need a composite index — show the link
      if (err.code === "failed-precondition") {
        document.getElementById("pending-checkins-grid").innerHTML = `
          <p style="color:var(--warning);padding:1rem;">
            ⚠️ Firestore needs a composite index for this query. 
            <a href="${err.message.match(/https:\/\/[^\s]+/)}" target="_blank" style="color:var(--info);text-decoration:underline;">Click here to create it</a>, then refresh.
          </p>
        `;
      }
    });
}

/** Render pending check-in cards for admin */
function renderPendingCheckins(checkins) {
  const grid = document.getElementById("pending-checkins-grid");

  if (checkins.length === 0) {
    grid.innerHTML = `<p style="color:var(--text-muted);padding:1rem;">No pending check-ins for this date.</p>`;
    return;
  }

  grid.innerHTML = checkins.map(c => {
    const mapLink = c.latitude && c.longitude
      ? `https://www.google.com/maps?q=${c.latitude},${c.longitude}`
      : "#";
    const whatsappText = encodeURIComponent(
      `📋 Attendance Check-In\n👤 ${c.employeeName}\n🕐 ${c.checkinTime}\n📍 ${c.locationAddress || `${c.latitude}, ${c.longitude}`}\n🗺️ ${mapLink}\n${c.selfieUrl && !c.selfieUrl.startsWith('data:') ? `📸 ${c.selfieUrl}` : ''}`
    );
    const whatsappUrl = `https://wa.me/?text=${whatsappText}`;

    return `
      <div class="checkin-review-card">
        <div class="checkin-review-top">
          ${c.selfieUrl
            ? `<img src="${c.selfieUrl}" class="checkin-selfie" onclick="viewSelfie('${c.id}')" alt="Selfie" title="Click to enlarge">`
            : `<div class="checkin-selfie-placeholder">No Selfie</div>`
          }
          <div class="checkin-review-info">
            <div style="font-weight:700;font-size:0.95rem;color:var(--text-primary);">${escapeHtml(c.employeeName)}</div>
            <div style="font-size:0.82rem;color:var(--text-muted);margin-top:0.2rem;display:flex;align-items:center;gap:4px;"><i data-lucide="clock" style="width:12px;height:12px;"></i> ${c.checkinTime}</div>
            <div style="font-size:0.82rem;margin-top:0.2rem;">
              <a href="${mapLink}" target="_blank" style="color:var(--info);font-weight:500;">📍 View on Map</a>
            </div>
            ${c.locationAddress ? `<div style="font-size:0.75rem;color:var(--text-muted);margin-top:0.15rem;">${escapeHtml(c.locationAddress.substring(0, 60))}…</div>` : ''}
          </div>
        </div>
        <div class="checkin-review-actions">
          <button class="btn btn-success btn-sm" onclick="approveCheckin('${c.id}')">✓ Approve</button>
          <button class="btn btn-outline btn-sm" style="color:var(--danger);border-color:var(--danger-border);" onclick="rejectCheckin('${c.id}')">✕ Reject</button>
          <a href="${whatsappUrl}" target="_blank" class="btn btn-outline btn-sm" style="color:#25d366;border-color:#25d366;">💬 WhatsApp</a>
        </div>
      </div>
    `;
  }).join("");

  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 0);
  }
}

/** Render all records table */
function renderAllRecords(records) {
  const tbody = document.getElementById("attendance-records-tbody");

  if (records.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="no-data">No records for this date</td></tr>`;
    return;
  }

  tbody.innerHTML = records.map((c, i) => {
    const statusBadge = c.status === "approved"
      ? '<span class="badge badge-closed">Approved</span>'
      : c.status === "rejected"
      ? '<span class="badge" style="background:#fef2f2;color:#dc2626;border:1px solid #fecaca;">Rejected</span>'
      : '<span class="badge badge-progress">Pending</span>';

    const mapLink = c.latitude && c.longitude
      ? `<a href="https://www.google.com/maps?q=${c.latitude},${c.longitude}" target="_blank" style="color:var(--info);font-size:0.8rem;">View Map</a>`
      : "—";

    const selfieThumb = c.selfieUrl
      ? `<img src="${c.selfieUrl}" class="prop-thumb" style="cursor:pointer;width:40px;height:40px;border-radius:50%;object-fit:cover;" onclick="viewSelfie('${c.id}')" title="View selfie">`
      : `<span class="no-img" style="border-radius:50%;width:40px;height:40px;">—</span>`;

    const whatsappText = encodeURIComponent(
      `📋 ${c.employeeName} - ${c.status.toUpperCase()}\n🕐 ${c.checkinTime}\n📍 ${c.locationAddress || 'N/A'}`
    );

    return `
      <tr>
        <td data-label="#">${i + 1}</td>
        <td data-label="Employee" style="font-weight:600;color:var(--text-primary);">${escapeHtml(c.employeeName)}</td>
        <td data-label="Time">${c.checkinTime || "—"}</td>
        <td data-label="Location">${mapLink}</td>
        <td data-label="Selfie">${selfieThumb}</td>
        <td data-label="Status">${statusBadge}</td>
        <td data-label="Actions">
          <div class="actions">
            ${c.status === "pending" ? `
              <button class="btn-icon" onclick="approveCheckin('${c.id}')" title="Approve" style="color:var(--success);"><i data-lucide="check" style="width:16px;height:16px;"></i></button>
              <button class="btn-icon" onclick="rejectCheckin('${c.id}')" title="Reject" style="color:var(--danger);"><i data-lucide="x" style="width:16px;height:16px;"></i></button>
            ` : ''}
            <a href="https://wa.me/?text=${whatsappText}" target="_blank" class="btn-icon" title="Share via WhatsApp" style="color:#25d366;"><i data-lucide="message-circle" style="width:16px;height:16px;"></i></a>
          </div>
        </td>
      </tr>
    `;
  }).join("");

  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 0);
  }
}

// Store all check-ins data for modal reference
let allCheckinData = {};
function viewSelfie(checkinId) {
  // Find the data from DOM or query Firestore
  db.collection("attendance_checkins").doc(checkinId).get().then(doc => {
    if (!doc.exists) return;
    const data = doc.data();
    const mapLink = data.latitude && data.longitude
      ? `https://www.google.com/maps?q=${data.latitude},${data.longitude}`
      : "#";

    document.getElementById("selfie-modal-title").textContent = `${data.employeeName} — Check-In`;
    document.getElementById("selfie-modal-img").src = data.selfieUrl || "";
    document.getElementById("selfie-modal-info").innerHTML = `
      <p style="margin-bottom:0.35rem;"><strong>🕐 Time:</strong> ${data.checkinTime}</p>
      <p style="margin-bottom:0.35rem;"><strong>📍 Location:</strong> <a href="${mapLink}" target="_blank" style="color:var(--info);">${escapeHtml(data.locationAddress || `${data.latitude}, ${data.longitude}`)}</a></p>
      <p><strong>Status:</strong> ${data.status.charAt(0).toUpperCase() + data.status.slice(1)}</p>
    `;
    openModal("selfie-modal");
  });
}

/** Approve check-in */
async function approveCheckin(checkinId) {
  try {
    await db.collection("attendance_checkins").doc(checkinId).update({
      status: "approved",
      approvedBy: currentUserId,
      approvedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    showToast("Attendance approved ✓", "success");
  } catch (err) {
    console.error("Error approving:", err);
    showToast("Failed to approve", "error");
  }
}

/** Reject check-in */
async function rejectCheckin(checkinId) {
  const reason = prompt("Reason for rejection (optional):");
  try {
    await db.collection("attendance_checkins").doc(checkinId).update({
      status: "rejected",
      rejectedBy: currentUserId,
      rejectionReason: reason || "",
      rejectedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    showToast("Attendance rejected", "info");
  } catch (err) {
    console.error("Error rejecting:", err);
    showToast("Failed to reject", "error");
  }
}

// Reuse escapeHtml
if (typeof escapeHtml === "undefined") {
  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }
}
