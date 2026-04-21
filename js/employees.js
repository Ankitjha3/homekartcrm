/**
 * ============================================
 * HOMEKART CRM — Employees Module
 * ============================================
 * Manage employees (add, view, edit, delete)
 */

let allEmployees = [];
let editingEmployeeId = null;

document.addEventListener("DOMContentLoaded", () => {
  requireAuth((user, role) => {
    loadEmployees();
    setupEmployeeForm();
  });
});

/**
 * Load employees in real-time
 */
function loadEmployees() {
  db.collection("users").orderBy("name").onSnapshot(snap => {
    allEmployees = [];
    snap.forEach(doc => {
      allEmployees.push({ id: doc.id, ...doc.data() });
    });
    renderEmployees(allEmployees);
  }, err => {
    console.error("Error loading employees:", err);
    showToast("Failed to load employees", "error");
  });
}

/**
 * Render employees table
 */
function renderEmployees(employees) {
  const tbody = document.getElementById("employees-tbody");
  if (!tbody) return;

  if (employees.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="no-data">No employees found</td></tr>`;
    return;
  }

  tbody.innerHTML = employees.map((emp, i) => {
    const roleBadge = emp.role === "admin"
      ? `<span class="badge badge-admin">Admin</span>`
      : `<span class="badge badge-employee">Employee</span>`;

    return `
      <tr>
        <td data-label="#">${i + 1}</td>
        <td data-label="Name" style="font-weight:600;color:var(--text-primary)">${escapeHtml(emp.name || "—")}</td>
        <td data-label="Email">${escapeHtml(emp.email || "—")}</td>
        <td data-label="Phone">${escapeHtml(emp.phone || "—")}</td>
        <td data-label="Role">${roleBadge}</td>
      <td data-label="Actions">
          <div class="actions" data-role="admin">
            <button class="btn-icon" onclick="editEmployee('${emp.id}')" title="Edit"><i data-lucide="edit-2" style="width:16px;height:16px;"></i></button>
            <button class="btn-icon" onclick="deleteEmployee('${emp.id}')" title="Delete" style="color:var(--danger)"><i data-lucide="trash-2" style="width:16px;height:16px;"></i></button>
          </div>
        </td>
      </tr>
    `;
  }).join("");

  if (window.lucide) {
    setTimeout(() => lucide.createIcons(), 0);
  }
}

/**
 * Setup employee form
 */
function setupEmployeeForm() {
  const form = document.getElementById("employee-form");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector("button[type='submit']");
    submitBtn.disabled = true;
    submitBtn.textContent = "Saving…";

    try {
      const name  = document.getElementById("emp-name").value.trim();
      const email = document.getElementById("emp-email").value.trim();
      const phone = document.getElementById("emp-phone").value.trim();
      const role  = document.getElementById("emp-role").value;
      const password = document.getElementById("emp-password").value.trim();

      const data = {
        name,
        email,
        phone,
        role,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };

      if (editingEmployeeId) {
        await db.collection("users").doc(editingEmployeeId).update(data);
        showToast("Employee updated successfully", "success");
        editingEmployeeId = null;
      } else {
        if (!password || password.length < 6) {
          throw new Error("Password must be at least 6 characters long.");
        }
        
        // 1. Create user in Firebase Auth using the secondary app
        // This prevents the admin from being logged out
        const userCredential = await secondaryApp.auth().createUserWithEmailAndPassword(email, password);
        const newUid = userCredential.user.uid;
        
        // 2. Add extra user data to Firestore matching the new UID
        data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        await db.collection("users").doc(newUid).set(data);
        
        // Sign out the secondary app immediately so it doesn't hold a session
        await secondaryApp.auth().signOut();
        
        showToast("Employee and login account added successfully", "success");
      }

      form.reset();
      closeModal("employee-modal");
    } catch (err) {
      console.error("Error saving employee:", err);
      showToast(err.message || "Failed to save employee", "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Save Employee";
    }
  });
}

/**
 * Open Add Employee modal
 */
function openAddEmployee() {
  editingEmployeeId = null;
  document.getElementById("employee-form").reset();
  document.getElementById("employee-modal-title").textContent = "Add Employee";
  
  // Show password field
  const pwGroup = document.getElementById("emp-password-group");
  if (pwGroup) pwGroup.style.display = "block";
  document.getElementById("emp-password").required = true;
  
  openModal("employee-modal");
}

/**
 * Edit employee
 */
function editEmployee(id) {
  const emp = allEmployees.find(e => e.id === id);
  if (!emp) return;

  editingEmployeeId = id;
  document.getElementById("emp-name").value  = emp.name || "";
  document.getElementById("emp-email").value = emp.email || "";
  document.getElementById("emp-phone").value = emp.phone || "";
  document.getElementById("emp-role").value  = emp.role || "employee";
  document.getElementById("employee-modal-title").textContent = "Edit Employee";

  // Hide password field when editing (Auth should be changed via console/reset email)
  const pwGroup = document.getElementById("emp-password-group");
  if (pwGroup) pwGroup.style.display = "none";
  document.getElementById("emp-password").required = false;

  openModal("employee-modal");
}

/**
 * Delete employee
 */
async function deleteEmployee(id) {
  if (!confirm("Are you sure you want to delete this employee?")) return;
  try {
    await db.collection("users").doc(id).delete();
    showToast("Employee deleted", "success");
  } catch (err) {
    console.error("Error deleting employee:", err);
    showToast("Failed to delete employee", "error");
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
