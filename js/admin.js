let db = ApiService.getLocalDB();
let schoolBarChartInstance = null;
let schoolPieChartInstance = null;
let adminMap = null;
let adminMapInitialized = false;
let adminSchoolMarkers = [];
let activeMasterDistrictFilter = "all";

const CURRENT_LOCKED_YEAR = new Date().getFullYear();

document.addEventListener("DOMContentLoaded", async () => {
  initMasterSchoolFormHandler();
  refreshAdminUI();
  await reloadFromCloud();

  document.getElementById("addBookForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnAddBook");
    btn.disabled = true;
    btn.textContent = "Menyimpan...";

    const newBook = {
      id: "BK-" + Date.now().toString().slice(-4),
      title: document.getElementById("bookTitle").value.trim(),
      category: document.getElementById("bookCategory").value,
      level: document.getElementById("bookLevel").value.trim(),
      url: document.getElementById("bookUrl").value.trim()
    };

    const res = await ApiService.saveBook(newBook, db);
    btn.disabled = false;
    btn.textContent = "Simpan Buku ke Sheet";

    refreshAdminUI();
    updateStatusLabel(res.mode);
    e.target.reset();
    alert(res.mode === "cloud"
      ? "Buku berhasil disimpan ke Google Sheets!"
      : "Buku tersimpan secara lokal.");
  });
});

function initMasterSchoolFormHandler() {
  const form = document.getElementById("masterSchoolForm");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("msEditId").value.trim();
    const distId = document.getElementById("msDistrict").value;
    const distObj = ApiService.getDistrictById(distId);
    const schoolName = document.getElementById("msName").value.trim();
    const address = document.getElementById("msAddress").value.trim();
    const lat = Number(document.getElementById("msLat").value);
    const lng = Number(document.getElementById("msLng").value);

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      alert("Koordinat Latitude dan Longitude harus berupa angka yang valid.");
      return;
    }

    const btn = document.getElementById("btnSaveMasterSchool");
    btn.disabled = true;
    btn.innerHTML = `<i class="ri-loader-4-line"></i> Menyimpan...`;

    const schoolPayload = {
      id: editId || ("SCH-" + Date.now().toString().slice(-5)),
      districtId: distId,
      districtName: distObj.name,
      schoolName,
      address,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6))
    };

    const res = await ApiService.saveMasterSchool(schoolPayload, db);
    btn.disabled = false;
    btn.innerHTML = `<i class="ri-save-3-line"></i> Simpan ke Google Sheet`;

    resetMasterSchoolForm();
    refreshAdminUI();
    updateStatusLabel(res.mode);
    alert(res.mode === "cloud"
      ? "Data master sekolah berhasil disimpan ke Google Sheet!"
      : "Data master sekolah tersimpan secara lokal.");
  });
}

function editMasterSchool(schoolId) {
  const target = (db.masterSchools || []).find(s => s.id === schoolId);
  if (!target) return;

  document.getElementById("msEditId").value = target.id;
  document.getElementById("msDistrict").value = target.districtId;
  document.getElementById("msName").value = target.schoolName;
  document.getElementById("msAddress").value = target.address;
  document.getElementById("msLat").value = target.lat;
  document.getElementById("msLng").value = target.lng;
  document.getElementById("btnCancelEditMaster").style.display = "inline-flex";
  document.getElementById("masterSchoolForm").scrollIntoView({ behavior: "smooth" });
}

function resetMasterSchoolForm() {
  const form = document.getElementById("masterSchoolForm");
  if (form) form.reset();
  const editInput = document.getElementById("msEditId");
  if (editInput) editInput.value = "";
  const cancelBtn = document.getElementById("btnCancelEditMaster");
  if (cancelBtn) cancelBtn.style.display = "none";
}

async function deleteMasterSchoolItem(schoolId) {
  if (!confirm("Hapus sekolah ini dari Master Data Sekolah dan Google Sheet?")) return;
  const res = await ApiService.deleteMasterSchool(schoolId, db);
  refreshAdminUI();
  updateStatusLabel(res.mode);
}

function filterMasterSchoolsByDistrict(districtId) {
  activeMasterDistrictFilter = districtId;
  renderMasterSchoolSection();
}

function renderMasterSchoolSection() {
  const navEl = document.getElementById("msDistrictNav");
  const tbody = document.getElementById("masterSchoolTableBody");
  const badge = document.getElementById("msTotalBadge");
  if (!navEl || !tbody) return;

  const list = Array.isArray(db.masterSchools) ? db.masterSchools : [];
  if (badge) badge.textContent = `${list.length} Sekolah Terdaftar`;

  const districts = typeof PONTIANAK_DISTRICTS !== "undefined" ? PONTIANAK_DISTRICTS : [];
  navEl.innerHTML =
    `<button type="button" class="btn-sm ${activeMasterDistrictFilter === "all" ? "btn-approve" : ""}" style="border:1px solid #cbd5e1;" onclick="filterMasterSchoolsByDistrict('all')">
      Semua Kecamatan (${list.length})
    </button>` +
    districts.map(d => {
      const countInDist = list.filter(s => s.districtId === d.id).length;
      const isActive = activeMasterDistrictFilter === d.id;
      return `
        <button type="button" class="btn-sm ${isActive ? "btn-approve" : ""}" style="border:1px solid #cbd5e1;" onclick="filterMasterSchoolsByDistrict('${d.id}')">
          ${d.name} (${countInDist})
        </button>
      `;
    }).join("");

  const filtered = activeMasterDistrictFilter === "all"
    ? list
    : list.filter(s => s.districtId === activeMasterDistrictFilter);

  tbody.innerHTML = filtered.length === 0
    ? `<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada data master sekolah pada kecamatan ini.</td></tr>`
    : filtered.map(s => `
        <tr>
          <td><strong>${s.schoolName}</strong></td>
          <td>${s.districtName}</td>
          <td>${s.address || "-"}</td>
          <td>
            <a href="${getGoogleMapsLink(s.lat, s.lng)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;font-weight:600;">
              ${s.lat}, ${s.lng} (Maps)
            </a>
          </td>
          <td>
            <button type="button" class="btn-sm btn-approve" onclick="editMasterSchool('${s.id}')">Edit</button>
            <button type="button" class="btn-sm btn-delete" onclick="deleteMasterSchoolItem('${s.id}')">Hapus</button>
          </td>
        </tr>
      `).join("");
}

function getSchoolCoordsForRow(school, idx = 0) {
  const hasLat = school?.lat !== undefined && school?.lat !== null && school?.lat !== "" && !Number.isNaN(Number(school.lat));
  const hasLng = school?.lng !== undefined && school?.lng !== null && school?.lng !== "" && !Number.isNaN(Number(school.lng));
  if (hasLat && hasLng) {
    return {
      lat: Number(Number(school.lat).toFixed(6)),
      lng: Number(Number(school.lng).toFixed(6))
    };
  }
  return ApiService.computeSchoolCoords(school?.districtId || "pontianak-kota", idx);
}

function getGoogleMapsLink(lat, lng, school = null) {
  if (school?.mapsUrl && String(school.mapsUrl).trim()) {
    return String(school.mapsUrl).trim();
  }
  return `https://www.google.com/maps?q=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
}

async function reloadFromCloud() {
  const statusEl = document.getElementById("adminSyncStatus");
  statusEl.textContent = "Menyinkronkan dengan server...";
  const res = await ApiService.fetchDatabase();
  db = res.db;
  refreshAdminUI();
  updateStatusLabel(res.mode);
}

function updateStatusLabel(mode) {
  const statusEl = document.getElementById("adminSyncStatus");
  if (mode === "cloud") {
    statusEl.textContent = "Terhubung ke Google Sheets (Code.gs)";
    statusEl.style.color = "#15803d";
  } else if (mode === "local") {
    statusEl.textContent = "Penyimpanan Lokal (GAS_URL belum diatur di js/config.js)";
    statusEl.style.color = "#d97706";
  } else {
    statusEl.textContent = "Mode Offline / Gagal Terhubung ke GAS";
    statusEl.style.color = "#dc2626";
  }
}

async function saveDB() {
  refreshAdminUI();
  const statusEl = document.getElementById("adminSyncStatus");
  statusEl.textContent = "Menyimpan perubahan...";
  const res = await ApiService.syncAllToCloud(db);
  updateStatusLabel(res.mode);
}

function getFacilitatorTotals(f) {
  const normF = ApiService.normalizeFacilitator(f);
  const schools = Array.isArray(normF.managedSchools) ? normF.managedSchools : [];
  let male = 0;
  let female = 0;
  let assistantCount = 0;
  const assistantNames = [];

  schools.forEach(s => {
    male += Number(s.maleMembers || 0);
    female += Number(s.femaleMembers || 0);
    const list = Array.isArray(s.assistants) ? s.assistants : [];
    assistantCount += Number(s.assistantCount || list.length || 0);
    list.forEach(a => {
      const normA = ApiService.normalizeAssistant(a);
      if (normA.name) {
        assistantNames.push(`${normA.name} (${normA.pmiRole})`);
      }
    });
  });

  return {
    facilitator: normF,
    schools,
    schoolCount: schools.length,
    male,
    female,
    totalMembers: male + female,
    assistantCount,
    assistantNames: assistantNames.join(", ") || "-"
  };
}

function getApprovedSchoolRows() {
  const rows = [];
  let markerIdx = 0;
  db.facilitators
    .filter(f => f.status === "approved")
    .forEach(rawF => {
      const f = ApiService.normalizeFacilitator(rawF);
      (f.managedSchools || []).forEach((s, idx) => {
        if (s && s.schoolName && s.schoolName.trim()) {
          const distId = s.districtId || "pontianak-kota";
          const distObj = ApiService.getDistrictById(distId);
          const male = Number(s.maleMembers || 0);
          const female = Number(s.femaleMembers || 0);
          const asstList = Array.isArray(s.assistants) ? s.assistants : [];
          const coords = getSchoolCoordsForRow(s, markerIdx);

          rows.push({
            fasilitator: f,
            school: s,
            index: idx,
            markerIndex: markerIdx,
            lat: coords.lat,
            lng: coords.lng,
            schoolName: s.schoolName.trim(),
            schoolAddress: s.schoolAddress || "-",
            advisorName: s.advisorName || "-",
            advisorPhone: s.advisorPhone || "-",
            districtName: distObj.name || s.districtName || "Pontianak Kota",
            districtId: distId,
            dataYear: s.dataYear || CURRENT_LOCKED_YEAR,
            male,
            female,
            totalStudents: male + female,
            assistantCount: Number(s.assistantCount || asstList.length || 0),
            assistantNames: asstList
              .map(a => ApiService.normalizeAssistant(a))
              .filter(a => a.name)
              .map(a => `${a.name} (${a.pmiRole})`)
              .join(", ") || "-"
          });
          markerIdx += 1;
        }
      });
    });
  return rows;
}

function classifyAdminSchoolLevel(schoolName = "") {
  const upper = String(schoolName || "").toUpperCase();
  if (/\b(SMA|SMK|MA|MAN|SMAN|SMKN)\b/.test(upper) || upper.includes("SMA") || upper.includes("SMK")) {
    return "Wira";
  }
  if (/\b(SMP|MTS|SMPN|MTSN)\b/.test(upper) || upper.includes("SMP") || upper.includes("MTS")) {
    return "Madya";
  }
  return "Lainnya";
}

function renderLevelSummaryCards(schoolRows) {
  let madyaMale = 0;
  let madyaFemale = 0;
  let madyaSchools = 0;
  let wiraMale = 0;
  let wiraFemale = 0;
  let wiraSchools = 0;

  (schoolRows || []).forEach(r => {
    const lvl = classifyAdminSchoolLevel(r.schoolName);
    const male = Number(r.male || 0);
    const female = Number(r.female || 0);
    if (lvl === "Madya") {
      madyaSchools += 1;
      madyaMale += male;
      madyaFemale += female;
    } else if (lvl === "Wira") {
      wiraSchools += 1;
      wiraMale += male;
      wiraFemale += female;
    }
  });

  const madyaTotalEl = document.getElementById("statMadyaTotal");
  const madyaGenderEl = document.getElementById("statMadyaGender");
  const wiraTotalEl = document.getElementById("statWiraTotal");
  const wiraGenderEl = document.getElementById("statWiraGender");

  if (madyaTotalEl) madyaTotalEl.textContent = madyaMale + madyaFemale;
  if (madyaGenderEl) {
    madyaGenderEl.textContent = `${madyaMale} Laki-Laki • ${madyaFemale} Perempuan (${madyaSchools} Sekolah)`;
  }
  if (wiraTotalEl) wiraTotalEl.textContent = wiraMale + wiraFemale;
  if (wiraGenderEl) {
    wiraGenderEl.textContent = `${wiraMale} Laki-Laki • ${wiraFemale} Perempuan (${wiraSchools} Sekolah)`;
  }
}

function refreshAdminUI() {
  const approved = db.facilitators.filter(f => f.status === "approved");
  const pending = db.facilitators.filter(f => f.status !== "approved");
  const schoolRows = getApprovedSchoolRows();

  let totalMale = 0;
  let totalFemale = 0;
  schoolRows.forEach(r => {
    totalMale += r.male;
    totalFemale += r.female;
  });

  document.getElementById("pendingCountBadge").textContent = pending.length;
  document.getElementById("kpiFasil").textContent = approved.length;
  document.getElementById("kpiSekolah").textContent = schoolRows.length;
  document.getElementById("kpiMale").textContent = totalMale;
  document.getElementById("kpiFemale").textContent = totalFemale;

  renderLevelSummaryCards(schoolRows);
  renderMasterSchoolSection();
  renderSchoolRecapTable(schoolRows);
  renderTables(pending, approved);
  renderAdminMapAndTable(schoolRows);
  renderBooksTable();
  renderSchoolCharts(schoolRows);
}

function renderSchoolRecapTable(schoolRows) {
  const tbody = document.getElementById("schoolRecapTableBody");
  if (!tbody) return;

  tbody.innerHTML = schoolRows.length === 0
    ? `<tr><td colspan="8" style="text-align:center;color:#64748b;">Belum ada data sekolah yang masuk.</td></tr>`
    : schoolRows.map(r => `
        <tr>
          <td>
            <strong>${r.schoolName}</strong>
            <div style="font-size:11px;color:#475569;">${r.schoolAddress}</div>
            <div style="font-size:11px;color:#0f172a;">Pembina: <strong>${r.advisorName}</strong> (${r.advisorPhone})</div>
            ${r.school.schoolSocialUrl
              ? `<div><a href="${r.school.schoolSocialUrl}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:#e11d48;">Link Sosmed</a></div>`
              : ""}
          </td>
          <td>
            <div>${r.districtName}</div>
            <a href="${getGoogleMapsLink(r.lat, r.lng, r.school)}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:#2563eb;font-weight:600;">
              ${r.lat}, ${r.lng} (Maps)
            </a>
          </td>
          <td><span style="font-weight:700;color:#0f172a;">${r.dataYear}</span></td>
          <td style="color:#2563eb;font-weight:700;">${r.male}</td>
          <td style="color:#db2777;font-weight:700;">${r.female}</td>
          <td><strong>${r.totalStudents}</strong></td>
          <td>${r.assistantCount} <small>(${r.assistantNames})</small></td>
          <td>${r.fasilitator.name} <small>(${r.fasilitator.pmiRole})</small></td>
        </tr>
      `).join("");
}

function renderTables(pending, approved) {
  const pendingBody = document.getElementById("pendingTableBody");
  pendingBody.innerHTML = pending.length === 0
    ? `<tr><td colspan="5" style="text-align:center;color:#64748b;">Tidak ada akun menunggu persetujuan.</td></tr>`
    : pending.map(rawF => {
        const f = ApiService.normalizeFacilitator(rawF);
        return `
          <tr>
            <td>
              <div class="tbl-user">
                <img src="${f.photo}" alt="${f.name}">
                <div><strong>${f.name}</strong><br><small>${f.id} • ${f.pmiRole}</small></div>
              </div>
            </td>
            <td><div>${f.email}</div><small>WA: ${f.phone}</small></td>
            <td>${f.gender === "L" ? "Laki-Laki" : "Perempuan"}</td>
            <td><span style="color:#d97706;font-weight:700;">Menunggu ACC</span></td>
            <td>
              <button class="btn-sm btn-approve" onclick="approveFasil('${f.id}')">Setujui (ACC)</button>
              <button class="btn-sm btn-delete" onclick="deleteFasil('${f.id}')">Tolak / Hapus</button>
            </td>
          </tr>
        `;
      }).join("");

  const approvedBody = document.getElementById("approvedTableBody");
  approvedBody.innerHTML = approved.length === 0
    ? `<tr><td colspan="6" style="text-align:center;color:#64748b;">Belum ada fasilitator disetujui.</td></tr>`
    : approved.map(rawF => {
        const t = getFacilitatorTotals(rawF);
        const f = t.facilitator;
        const schoolSummary = t.schools.length === 0
          ? `<span style="color:#64748b;">Belum input sekolah</span>`
          : t.schools.map((s, idx) => {
              const c = getSchoolCoordsForRow(s, idx);
              return `<div><strong>${s.schoolName}</strong> <small>(${s.districtName} • Pembina: ${s.advisorName || "-"} • <a href="${getGoogleMapsLink(c.lat, c.lng, s)}" target="_blank" rel="noopener noreferrer">${c.lat}, ${c.lng}</a>)</small></div>`;
            }).join("");

        return `
          <tr>
            <td>
              <div class="tbl-user">
                <img src="${f.photo}" alt="${f.name}">
                <div><strong>${f.name}</strong><br><small>${f.pmiRole} • ${f.email}</small></div>
              </div>
            </td>
            <td>${schoolSummary}</td>
            <td><strong>${t.totalMembers}</strong> Anggota</td>
            <td>${t.male} L / ${t.female} P</td>
            <td>${t.assistantCount} <small>(${t.assistantNames})</small></td>
            <td>
              <button class="btn-sm btn-delete" onclick="deleteFasil('${f.id}')">Hapus</button>
            </td>
          </tr>
        `;
      }).join("");
}

function initAdminMap() {
  const mapContainer = document.getElementById("adminPontianakMap");
  if (!mapContainer || typeof L === "undefined") return;

  const pontianakBounds = [
    [-0.1150, 109.2550],
    [0.0650, 109.4150]
  ];

  adminMap = L.map("adminPontianakMap", {
    center: [-0.0263, 109.3425],
    zoom: 12,
    minZoom: 12,
    maxZoom: 19,
    maxBounds: pontianakBounds,
    maxBoundsViscosity: 1.0
  });

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    referrerPolicy: true,
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(adminMap);

  PONTIANAK_DISTRICTS.forEach(dist => {
    L.circle([dist.lat, dist.lng], {
      color: dist.color,
      fillColor: dist.color,
      fillOpacity: 0.16,
      radius: 1400
    }).addTo(adminMap);

    const marker = L.marker([dist.lat, dist.lng]).addTo(adminMap);
    marker.bindTooltip(`<strong>Kec. ${dist.name}</strong><br>Kota Pontianak`, { direction: "top" });
  });

  adminMapInitialized = true;
}

function renderAdminMapAndTable(schoolRows) {
  const tbody = document.getElementById("adminMapSchoolsBody");

  if (tbody) {
    tbody.innerHTML = schoolRows.length === 0
      ? `<tr><td colspan="6" style="text-align:center;color:#64748b;">Belum ada data sekolah yang terpetakan.</td></tr>`
      : schoolRows.map(r => `
          <tr>
            <td>
              <strong>${r.schoolName}</strong>
              <div style="font-size:11px;color:#475569;">${r.schoolAddress}</div>
            </td>
            <td>
              <div>${r.districtName}</div>
              <a href="${getGoogleMapsLink(r.lat, r.lng, r.school)}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:#2563eb;font-weight:600;">
                ${r.lat}, ${r.lng} (Buka Maps)
              </a>
            </td>
            <td>${r.school.schoolEmail || "-"}<br><small>Pembina: ${r.advisorName} (${r.advisorPhone})</small></td>
            <td>${r.dataYear}</td>
            <td>${r.fasilitator.name} (${r.fasilitator.pmiRole})</td>
            <td>${r.male} L / ${r.female} P (${r.totalStudents})</td>
          </tr>
        `).join("");
  }

  if (!adminMapInitialized || !adminMap) return;

  adminSchoolMarkers.forEach(m => adminMap.removeLayer(m));
  adminSchoolMarkers = [];

  schoolRows.forEach(r => {
    const dist = ApiService.getDistrictById(r.districtId);
    const lat = r.lat;
    const lng = r.lng;
    const gmapsUrl = getGoogleMapsLink(lat, lng, r.school);

    const circle = L.circleMarker([lat, lng], {
      radius: 7,
      color: "#0f172a",
      fillColor: dist.color,
      fillOpacity: 0.9,
      weight: 2
    }).addTo(adminMap);

    circle.bindTooltip(
      `<strong>${r.schoolName}</strong><br>Kec. ${dist.name}, Pontianak (${r.dataYear})<br>Alamat: ${r.schoolAddress}<br>Koordinat: ${lat}, ${lng}`
    );
    circle.bindPopup(
      `<div>
        <strong>${r.schoolName}</strong><br>
        <small>Kec. ${dist.name}, Pontianak</small><br>
        <small>${r.schoolAddress}</small><br>
        <small>Pembina: ${r.advisorName} (${r.advisorPhone})</small><br>
        <small>Koordinat: <strong>${lat}, ${lng}</strong></small><br>
        <a href="${gmapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block; margin-top:6px; font-weight:700;">Buka di Google Maps</a>
      </div>`
    );
    circle.on("click", () => circle.openPopup());
    adminSchoolMarkers.push(circle);
  });
}

function renderBooksTable() {
  const tbody = document.getElementById("adminBooksTable");
  tbody.innerHTML = db.books.length === 0
    ? `<tr><td colspan="5" style="text-align:center;color:#64748b;">Belum ada buku yang diupload.</td></tr>`
    : db.books.map(b => `
      <tr>
        <td><strong>${b.title}</strong></td>
        <td>${b.category}</td>
        <td>${b.level}</td>
        <td><a href="${b.url}" target="_blank">Buka Link</a></td>
        <td><button class="btn-sm btn-delete" onclick="deleteBook('${b.id}')">Hapus</button></td>
      </tr>
    `).join("");
}

function renderSchoolCharts(schoolRows) {
  const labels = schoolRows.length > 0
    ? schoolRows.map(r => r.schoolName)
    : ["Belum Ada Sekolah"];

  const maleData = schoolRows.length > 0 ? schoolRows.map(r => r.male) : [0];
  const femaleData = schoolRows.length > 0 ? schoolRows.map(r => r.female) : [0];
  const totalData = schoolRows.length > 0 ? schoolRows.map(r => r.totalStudents) : [0];

  const pieColors = [
    "#e11d48", "#2563eb", "#16a34a", "#d97706",
    "#7c3aed", "#0891b2", "#db2777", "#4f46e5"
  ];

  if (schoolBarChartInstance) schoolBarChartInstance.destroy();
  schoolBarChartInstance = new Chart(document.getElementById("schoolBarChart"), {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Laki-Laki",
          data: maleData,
          backgroundColor: "#2563eb",
          borderRadius: 6
        },
        {
          label: "Perempuan",
          data: femaleData,
          backgroundColor: "#db2777",
          borderRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      scales: {
        y: { beginAtZero: true }
      }
    }
  });

  if (schoolPieChartInstance) schoolPieChartInstance.destroy();
  schoolPieChartInstance = new Chart(document.getElementById("schoolPieChart"), {
    type: "doughnut",
    data: {
      labels,
      datasets: [{
        label: "Total Siswa Per Sekolah",
        data: totalData,
        backgroundColor: labels.map((_, i) => pieColors[i % pieColors.length])
      }]
    },
    options: {
      responsive: true
    }
  });
}

async function approveFasil(id) {
  const item = db.facilitators.find(f => f.id === id);
  if (item) {
    item.status = "approved";
    const res = await ApiService.saveFacilitator(item, db, false);
    refreshAdminUI();
    updateStatusLabel(res.mode);
    alert(`Akun ${item.name} telah disetujui (ACC) dan kini bisa login.`);
  }
}

async function deleteFasil(id) {
  if (!confirm("Hapus / tolak data fasilitator ini?")) return;
  db.facilitators = db.facilitators.filter(f => f.id !== id);
  await saveDB();
}

async function deleteBook(id) {
  if (!confirm("Hapus buku ini dari daftar dan Google Sheets?")) return;
  const res = await ApiService.deleteBook(id, db);
  refreshAdminUI();
  updateStatusLabel(res.mode);
}

function switchTab(tabName, btn) {
  document.querySelectorAll(".tab-section").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".menu-item").forEach(el => el.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  if (btn) btn.classList.add("active");

  if (tabName === "map-data") {
    if (!adminMapInitialized) {
      initAdminMap();
    }
    renderAdminMapAndTable(getApprovedSchoolRows());
    setTimeout(() => {
      if (adminMap) adminMap.invalidateSize();
    }, 80);
  }

  if (tabName === "master-sekolah") {
    renderMasterSchoolSection();
  }
}

async function resetDemoData() {
  if (!confirm("Kembalikan data ke pengaturan awal dan sinkronkan ke server?")) return;
  db = JSON.parse(JSON.stringify(INITIAL_DB));
  await saveDB();
}