let db = ApiService.getLocalDB();
let currentUser = null;
let map = null;
let mapInitialized = false;
let activeDistrictId = null;
let currentView = "beranda";
let schoolMapMarkers = [];
let uploadedPhotoBase64 = "";

const LOCKED_DATA_YEAR = new Date().getFullYear();

function setTextSafe(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function ensureLevelStatsCardsInPublic() {
  if (document.getElementById("statMadyaTotal") && document.getElementById("statWiraTotal")) {
    return;
  }

  const totalEl = document.getElementById("statTotalAnggota");
  const parentGrid = totalEl ? totalEl.closest(".stats-grid, .kpi-grid, .grid") || totalEl.parentElement?.parentElement : null;
  const targetContainer = parentGrid?.parentElement || document.getElementById("view-beranda") || document.getElementById("publicPortalApp");
  if (!targetContainer) return;

  const wrapper = document.createElement("div");
  wrapper.className = "stats-grid";
  wrapper.id = "pmrLevelStatsGrid";
  wrapper.style.cssText = "display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:14px; margin-top:14px;";
  wrapper.innerHTML = `
    <div class="card stat-card">
      <div style="font-size:12px; color:#64748b; font-weight:600;">PMR Madya (SMP / MTs)</div>
      <div id="statMadyaTotal" style="font-size:26px; font-weight:800; color:#e11d48; margin:4px 0;">0</div>
      <div id="statMadyaGender" style="font-size:12px; color:#334155;">0 Laki-Laki • 0 Perempuan (0 Sekolah)</div>
    </div>
    <div class="card stat-card">
      <div style="font-size:12px; color:#64748b; font-weight:600;">PMR Wira (SMA / SMK / MA)</div>
      <div id="statWiraTotal" style="font-size:26px; font-weight:800; color:#2563eb; margin:4px 0;">0</div>
      <div id="statWiraGender" style="font-size:12px; color:#334155;">0 Laki-Laki • 0 Perempuan (0 Sekolah)</div>
    </div>
  `;

  if (parentGrid && parentGrid.nextSibling) {
    targetContainer.insertBefore(wrapper, parentGrid.nextSibling);
  } else {
    targetContainer.appendChild(wrapper);
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  ensureRegisterRoleFields();
  ensureLevelStatsCardsInPublic();
  initAuthHandlers();
  initSchoolFormHandler();

  renderStats();

  const result = await ApiService.fetchDatabase();
  db = result.db;

  checkFacilitatorSession(result.mode);
  renderStats();

  const searchInput = document.getElementById("searchFasilPublic");
  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      renderPublicFacilitators(e.target.value.toLowerCase());
    });
  }
});

function ensureRegisterRoleFields() {
  const regForm = document.getElementById("registerFasilForm");
  if (!regForm || document.getElementById("regRoleType")) return;

  const submitBtn = regForm.querySelector('button[type="submit"]');
  const roleBox = document.createElement("div");
  roleBox.className = "form-group";
  roleBox.innerHTML = `
    <label>Status / Peran di PMI</label>
    <select id="regRoleType" onchange="toggleCustomRoleField('regRoleType', 'regCustomRoleWrap', 'regCustomRole')">
      <option value="TSR">TSR</option>
      <option value="KSR">KSR</option>
      <option value="Dan Lain-Lain">Dan Lain-Lain</option>
    </select>
    <div id="regCustomRoleWrap" style="display:none; margin-top:8px;">
      <input type="text" id="regCustomRole" placeholder="Ketik peran kamu di PMI secara manual..." />
    </div>
  `;

  if (submitBtn) {
    regForm.insertBefore(roleBox, submitBtn);
  } else {
    regForm.appendChild(roleBox);
  }
}

function toggleCustomRoleField(selectId, wrapId, inputId) {
  const sel = document.getElementById(selectId);
  const wrap = document.getElementById(wrapId);
  const inp = document.getElementById(inputId);
  if (!sel || !wrap) return;

  const isOther = sel.value === "Dan Lain-Lain";
  wrap.style.display = isOther ? "block" : "none";
  if (inp) {
    inp.required = isOther;
    if (!isOther) inp.value = "";
  }
}

function getMasterSchoolsByDistrict(districtId) {
  const list = Array.isArray(db.masterSchools) ? db.masterSchools : [];
  return list.filter(s => s.districtId === districtId && s.schoolName);
}

function findMasterSchoolByName(schoolName, districtId = null) {
  const clean = String(schoolName || "").trim().toLowerCase();
  if (!clean) return null;
  const list = Array.isArray(db.masterSchools) ? db.masterSchools : [];
  return (
    list.find(s => s.schoolName.toLowerCase() === clean && (!districtId || s.districtId === districtId)) ||
    list.find(s => s.schoolName.toLowerCase() === clean) ||
    null
  );
}

function getSchoolCoordinates(school, markerIdx = 0) {
  const master = findMasterSchoolByName(school?.schoolName, school?.districtId);
  if (master) {
    return { lat: master.lat, lng: master.lng };
  }
  const hasLat = school?.lat !== undefined && school?.lat !== null && school?.lat !== "" && !Number.isNaN(Number(school.lat));
  const hasLng = school?.lng !== undefined && school?.lng !== null && school?.lng !== "" && !Number.isNaN(Number(school.lng));
  if (hasLat && hasLng) {
    return {
      lat: Number(Number(school.lat).toFixed(6)),
      lng: Number(Number(school.lng).toFixed(6))
    };
  }
  return ApiService.computeSchoolCoords(school?.districtId || "pontianak-kota", markerIdx);
}

function getGoogleMapsUrl(lat, lng, school = null) {
  if (school?.mapsUrl && String(school.mapsUrl).trim()) {
    return String(school.mapsUrl).trim();
  }
  return `https://www.google.com/maps?q=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
}

function switchPortalView(viewName) {
  currentView = viewName;

  document.querySelectorAll(".view-panel").forEach(panel => {
    panel.classList.remove("active");
  });
  const targetPanel = document.getElementById(`view-${viewName}`);
  if (targetPanel) {
    targetPanel.classList.add("active");
  }

  document.querySelectorAll(".nav-tab").forEach(tab => {
    tab.classList.toggle("active", tab.getAttribute("data-view") === viewName);
  });

  if (viewName === "peta-wilayah") {
    if (!mapInitialized) {
      initPontianakMap();
      renderDistrictPills();
      mapInitialized = true;
    }
    renderRegisteredSchoolMarkers();
    renderDistrictSchoolsPanel(activeDistrictId);
    setTimeout(() => {
      if (map) map.invalidateSize();
    }, 80);
  }
}

function checkFacilitatorSession(syncMode = "local") {
  const saved = localStorage.getItem(APP_CONFIG.FASIL_SESSION_KEY);
  if (!saved) {
    showAuthGate();
    return;
  }

  try {
    const parsed = JSON.parse(saved);
    const found = db.facilitators.find(f => f.id === parsed.id);
    if (!found || found.status !== "approved") {
      localStorage.removeItem(APP_CONFIG.FASIL_SESSION_KEY);
      showAuthGate();
      return;
    }
    currentUser = ApiService.normalizeFacilitator(found);
    enterPublicPortal(syncMode);
  } catch (e) {
    localStorage.removeItem(APP_CONFIG.FASIL_SESSION_KEY);
    showAuthGate();
  }
}

function showAuthGate() {
  const gate = document.getElementById("authGateOverlay");
  const portal = document.getElementById("publicPortalApp");
  if (gate) gate.style.display = "grid";
  if (portal) portal.style.display = "none";
}

function enterPublicPortal(syncMode) {
  const gate = document.getElementById("authGateOverlay");
  const portal = document.getElementById("publicPortalApp");
  if (gate) gate.style.display = "none";
  if (portal) portal.style.display = "block";

  const photoEl = document.getElementById("navUserPhoto");
  const nameEl = document.getElementById("navUserName");
  if (photoEl) photoEl.src = currentUser.photo;
  if (nameEl) nameEl.textContent = currentUser.name;

  const syncBadge = document.getElementById("syncBadge");
  if (syncBadge) {
    if (syncMode === "cloud") {
      syncBadge.textContent = "Online";
      syncBadge.classList.add("cloud");
    } else if (syncMode === "local") {
      syncBadge.textContent = "Mode Lokal";
    } else {
      syncBadge.textContent = "Cache Offline";
    }
  }

  ensureLevelStatsCardsInPublic();
  loadMySchoolsIntoForm();
  renderAllPublicViews();
  switchPortalView(currentView || "beranda");
}

function switchGateTab(tab) {
  const loginPane = document.getElementById("gateLoginPane");
  const regPane = document.getElementById("gateRegisterPane");
  const btnLogin = document.getElementById("tabBtnLogin");
  const btnReg = document.getElementById("tabBtnRegister");

  if (tab === "login") {
    loginPane.style.display = "block";
    regPane.style.display = "none";
    btnLogin.classList.add("active");
    btnReg.classList.remove("active");
  } else {
    loginPane.style.display = "none";
    regPane.style.display = "block";
    btnLogin.classList.remove("active");
    btnReg.classList.add("active");
  }
}

function showGateBanner(msg, type = "success") {
  const el = document.getElementById("fasilLoginStatus");
  if (!el) return;
  el.textContent = msg;
  el.className = `status-banner ${type}`;
  el.style.display = "block";
}

function handlePhotoUpload(event, previewImgId) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxSize = 200;
      let w = img.width;
      let h = img.height;
      if (w > h) {
        if (w > maxSize) { h *= maxSize / w; w = maxSize; }
      } else {
        if (h > maxSize) { w *= maxSize / h; h = maxSize; }
      }
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
      document.getElementById(previewImgId).src = dataUrl;
      uploadedPhotoBase64 = dataUrl;
      window.tempEditedPhoto = dataUrl;
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function initAuthHandlers() {
  const loginForm = document.getElementById("fasilLoginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btnFasilLogin");
      btn.disabled = true;
      btn.textContent = "Memeriksa akun & persetujuan...";

      const latest = await ApiService.fetchDatabase();
      db = latest.db;

      const emailInput = document.getElementById("fasilLoginEmail").value.trim().toLowerCase();
      const passInput = document.getElementById("fasilLoginPass").value.trim();

      btn.disabled = false;
      btn.innerHTML = `Login & Masuk <i class="ri-arrow-right-line"></i>`;

      const found = db.facilitators.find(
        f => f.email.toLowerCase() === emailInput && f.password === passInput
      );

      if (!found) {
        showGateBanner("Email atau kata sandi tidak ditemukan. Silakan buat akun fasilitator baru.", "error");
        return;
      }

      if (found.status !== "approved") {
        showGateBanner("Akun kamu masih menunggu persetujuan (ACC) dari Admin PMI Kota Pontianak.", "error");
        return;
      }

      localStorage.setItem(APP_CONFIG.FASIL_SESSION_KEY, JSON.stringify({ id: found.id }));
      currentUser = ApiService.normalizeFacilitator(found);
      currentView = "beranda";
      enterPublicPortal(latest.mode);
    });
  }

  const regForm = document.getElementById("registerFasilForm");
  if (regForm) {
    regForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("regName").value.trim();
      const email = document.getElementById("regEmail").value.trim().toLowerCase();
      const password = document.getElementById("regPassword").value.trim();
      const gender = document.getElementById("regGender").value;
      const phone = document.getElementById("regPhone").value.trim();
      const roleType = document.getElementById("regRoleType")?.value || "TSR";
      const customRole = document.getElementById("regCustomRole")?.value.trim() || "";
      const pmiRole = ApiService.resolvePmiRole(roleType, customRole);

      if (db.facilitators.some(f => f.email.toLowerCase() === email)) {
        alert("Email ini sudah terdaftar. Silakan login.");
        switchGateTab("login");
        document.getElementById("fasilLoginEmail").value = email;
        return;
      }

      const btn = document.getElementById("btnSubmitReg");
      btn.disabled = true;
      btn.textContent = "Mengirim pendaftaran...";

      const newFasil = {
        id: "FSL-" + Date.now().toString().slice(-5),
        name,
        email,
        password,
        gender,
        phone,
        roleType,
        customRole,
        pmiRole,
        photo:
          uploadedPhotoBase64 ||
          `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=e11d48&color=fff&size=200`,
        status: "pending",
        managedSchools: []
      };

      const saveRes = await ApiService.saveFacilitator(newFasil, db, true);
      btn.disabled = false;
      btn.textContent = "Daftar & Masuk";

      uploadedPhotoBase64 = "";
      e.target.reset();
      toggleCustomRoleField("regRoleType", "regCustomRoleWrap", "regCustomRole");
      document.getElementById("regPhotoPreview").src =
        "https://ui-avatars.com/api/?name=Fasil+PMR&background=e11d48&color=fff&size=200";

      switchGateTab("login");
      document.getElementById("fasilLoginEmail").value = email;
      showGateBanner(
        saveRes.mode === "cloud"
          ? "Pendaftaran terkirim ke Google Sheet! Menunggu persetujuan Admin sebelum bisa login."
          : "Pendaftaran tersimpan! Menunggu persetujuan Admin sebelum bisa login.",
        "success"
      );
    });
  }
}

function logoutFacilitator() {
  localStorage.removeItem(APP_CONFIG.FASIL_SESSION_KEY);
  currentUser = null;
  showAuthGate();
}

function onSchoolDistrictChange(schoolIdx) {
  const distSelect = document.getElementById(`schDistrict-${schoolIdx}`);
  const schoolSelect = document.getElementById(`schName-${schoolIdx}`);
  const addressInput = document.getElementById(`schAddress-${schoolIdx}`);
  if (!distSelect || !schoolSelect) return;

  const districtId = distSelect.value;
  const masterList = getMasterSchoolsByDistrict(districtId);

  if (masterList.length === 0) {
    schoolSelect.innerHTML = `<option value="">-- Belum ada data sekolah di kecamatan ini --</option>`;
    if (addressInput) addressInput.value = "";
    return;
  }

  schoolSelect.innerHTML =
    `<option value="">-- Pilih Sekolah (${masterList.length} tersedia) --</option>` +
    masterList.map(ms => `<option value="${escapeAttr(ms.schoolName)}">${ms.schoolName}</option>`).join("");

  if (addressInput) addressInput.value = "";
}

function onSchoolSelectionChange(schoolIdx) {
  const distSelect = document.getElementById(`schDistrict-${schoolIdx}`);
  const schoolSelect = document.getElementById(`schName-${schoolIdx}`);
  const addressInput = document.getElementById(`schAddress-${schoolIdx}`);
  if (!schoolSelect) return;

  const selectedName = schoolSelect.value.trim();
  const districtId = distSelect ? distSelect.value : "pontianak-kota";
  const matched = findMasterSchoolByName(selectedName, districtId);

  if (addressInput) {
    addressInput.value = matched ? (matched.address || "") : "";
  }
}

function loadMySchoolsIntoForm() {
  const countInput = document.getElementById("managedSchoolCount");
  if (!countInput) return;
  const existing = Array.isArray(currentUser?.managedSchools) ? currentUser.managedSchools : [];
  countInput.value = existing.length;
  renderManagedSchoolBlocks(existing);
}

function renderManagedSchoolBlocks(presetSchools = null) {
  const countInput = document.getElementById("managedSchoolCount");
  const container = document.getElementById("managedSchoolBlocks");
  if (!countInput || !container) return;

  const count = Math.max(0, Math.min(20, Number(countInput.value || 0)));
  setTextSafe("managedSchoolSummaryBadge", `${count} Sekolah Diatur (Tahun ${LOCKED_DATA_YEAR})`);

  const sourceList = Array.isArray(presetSchools)
    ? presetSchools
    : (Array.isArray(currentUser?.managedSchools) ? currentUser.managedSchools : []);

  if (count === 0) {
    container.innerHTML = `
      <div class="empty-state" style="background:#f8fafc; border-radius:14px; border:1px dashed var(--border);">
        <i class="ri-school-line"></i>
        <p>Masukkan jumlah sekolah yang kamu pegang (misalnya <strong>3</strong>) untuk memunculkan form pendataan sekolah.</p>
      </div>
    `;
    return;
  }

  let html = "";
  for (let i = 0; i < count; i++) {
    const item = sourceList[i] || {
      districtId: "pontianak-kota",
      districtName: "Pontianak Kota",
      schoolName: "",
      schoolAddress: "",
      schoolEmail: "",
      schoolSocialUrl: "",
      advisorName: "",
      advisorPhone: "",
      maleMembers: 0,
      femaleMembers: 0,
      dataYear: LOCKED_DATA_YEAR,
      assistantCount: 0,
      assistants: []
    };

    const selectedDistrictId = item.districtId || "pontianak-kota";
    const districtOptions = PONTIANAK_DISTRICTS.map(d =>
      `<option value="${d.id}" ${d.id === selectedDistrictId ? "selected" : ""}>${d.name}</option>`
    ).join("");

    const masterList = getMasterSchoolsByDistrict(selectedDistrictId);
    const matchedMaster = findMasterSchoolByName(item.schoolName, selectedDistrictId);
    const resolvedAddress = matchedMaster?.address || item.schoolAddress || "";

    let schoolOptionsHtml = masterList.length === 0
      ? `<option value="">-- Belum ada data sekolah di kecamatan ini --</option>`
      : `<option value="">-- Pilih Sekolah (${masterList.length} tersedia) --</option>` +
        masterList.map(ms =>
          `<option value="${escapeAttr(ms.schoolName)}" ${ms.schoolName === item.schoolName ? "selected" : ""}>${ms.schoolName}</option>`
        ).join("");

    if (item.schoolName && !masterList.some(ms => ms.schoolName === item.schoolName)) {
      schoolOptionsHtml += `<option value="${escapeAttr(item.schoolName)}" selected>${escapeAttr(item.schoolName)}</option>`;
    }

    const asstCountVal = Number(item.assistantCount || (Array.isArray(item.assistants) ? item.assistants.length : 0));

    html += `
      <div class="school-block" data-index="${i}" style="padding:18px; border-radius:14px; border:1px solid var(--border); background:#ffffff; margin-bottom:14px;">
        <div class="school-block-head" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #f1f5f9;">
          <h4 style="margin:0; font-size:15px;"><i class="ri-building-2-line"></i> Data Sekolah #${i + 1}</h4>
          <span class="pill-tag" style="margin:0;">Tahun ${LOCKED_DATA_YEAR}</span>
        </div>

        <div class="form-row" style="margin-bottom:10px;">
          <div class="form-group">
            <label>Kecamatan</label>
            <select id="schDistrict-${i}" onchange="onSchoolDistrictChange(${i})">
              ${districtOptions}
            </select>
          </div>
          <div class="form-group">
            <label>Nama Sekolah</label>
            <select id="schName-${i}" required onchange="onSchoolSelectionChange(${i})">
              ${schoolOptionsHtml}
            </select>
          </div>
          <div class="form-group">
            <label>Alamat Sekolah</label>
            <input
              type="text"
              id="schAddress-${i}"
              value="${escapeAttr(resolvedAddress)}"
              readonly
              style="background:#f8fafc; color:#475569;"
              placeholder="Otomatis terisi saat memilih sekolah"
            />
          </div>
        </div>

        <div class="form-row" style="margin-bottom:10px;">
          <div class="form-group">
            <label>Nama Penanggung Jawab (Pembina)</label>
            <input type="text" id="schAdvisorName-${i}" required value="${escapeAttr(item.advisorName || "")}" placeholder="Nama pembina sekolah" />
          </div>
          <div class="form-group">
            <label>No. HP / WA Pembina</label>
            <input type="text" id="schAdvisorPhone-${i}" required value="${escapeAttr(item.advisorPhone || "")}" placeholder="628..." />
          </div>
          <div class="form-group">
            <label>Email Sekolah</label>
            <input type="email" id="schEmail-${i}" value="${escapeAttr(item.schoolEmail)}" placeholder="email@sekolah.sch.id" />
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label>Anggota Laki-Laki</label>
            <input type="number" id="schMale-${i}" min="0" required value="${Number(item.maleMembers || 0)}" />
          </div>
          <div class="form-group">
            <label>Anggota Perempuan</label>
            <input type="number" id="schFemale-${i}" min="0" required value="${Number(item.femaleMembers || 0)}" />
          </div>
          <div class="form-group">
            <label>Tahun Data</label>
            <input
              type="number"
              id="schYear-${i}"
              value="${LOCKED_DATA_YEAR}"
              readonly
              style="background:#f8fafc; color:#64748b; font-weight:600; cursor:not-allowed;"
            />
          </div>
          <div class="form-group">
            <label>Jumlah Asisten Fasil</label>
            <input type="number" id="schAsstCount-${i}" min="0" max="15" value="${asstCountVal}" oninput="renderSchoolAssistants(${i})" />
          </div>
        </div>

        <div id="schAssistantsContainer-${i}" class="school-assistants-box" style="margin-top:12px;">
          ${buildSchoolAssistantInputsHtml(i, asstCountVal, item.assistants || [])}
        </div>
      </div>
    `;
  }

  container.innerHTML = html;
}

function buildSchoolAssistantInputsHtml(schoolIdx, count, existingAssistants = []) {
  const safeCount = Math.max(0, Math.min(15, Number(count || 0)));
  if (safeCount === 0) {
    return "";
  }

  let out = `<div class="asst-list-title" style="margin-bottom:8px;">Daftar Asisten Fasilitator (${safeCount})</div>`;
  for (let j = 0; j < safeCount; j++) {
    const rawA = existingAssistants[j] || {};
    const a = ApiService.normalizeAssistant(rawA);
    const roleSelectId = `asst-${schoolIdx}-${j}-roleType`;
    const customWrapId = `asst-${schoolIdx}-${j}-customRoleWrap`;
    const customInputId = `asst-${schoolIdx}-${j}-customRole`;
    const isOther = a.roleType === "Dan Lain-Lain";

    out += `
      <div class="asst-row-card" style="padding:12px; border-radius:10px; background:#f8fafc; border:1px solid #e2e8f0; margin-bottom:8px;">
        <div class="form-row">
          <div class="form-group">
            <label>Nama Asisten #${j + 1}</label>
            <input type="text" id="asst-${schoolIdx}-${j}-name" required value="${escapeAttr(a.name)}" placeholder="Nama asisten" />
          </div>
          <div class="form-group">
            <label>Jenis Kelamin</label>
            <select id="asst-${schoolIdx}-${j}-gender">
              <option value="L" ${a.gender === "L" ? "selected" : ""}>Laki-Laki</option>
              <option value="P" ${a.gender === "P" ? "selected" : ""}>Perempuan</option>
            </select>
          </div>
          <div class="form-group">
            <label>Peran di PMI</label>
            <select id="${roleSelectId}" onchange="toggleCustomRoleField('${roleSelectId}', '${customWrapId}', '${customInputId}')">
              <option value="TSR" ${a.roleType === "TSR" ? "selected" : ""}>TSR</option>
              <option value="KSR" ${a.roleType === "KSR" ? "selected" : ""}>KSR</option>
              <option value="Dan Lain-Lain" ${isOther ? "selected" : ""}>Dan Lain-Lain</option>
            </select>
            <div id="${customWrapId}" style="display:${isOther ? "block" : "none"}; margin-top:6px;">
              <input
                type="text"
                id="${customInputId}"
                ${isOther ? "required" : ""}
                value="${escapeAttr(a.customRole)}"
                placeholder="Ketik peran secara manual..."
              />
            </div>
          </div>
          <div class="form-group">
            <label>No. WA Asisten</label>
            <input type="text" id="asst-${schoolIdx}-${j}-phone" value="${escapeAttr(a.phone)}" placeholder="628..." />
          </div>
        </div>
      </div>
    `;
  }
  return out;
}

function renderSchoolAssistants(schoolIdx) {
  const count = Number(document.getElementById(`schAsstCount-${schoolIdx}`).value || 0);
  const currentList = currentUser?.managedSchools?.[schoolIdx]?.assistants || [];
  document.getElementById(`schAssistantsContainer-${schoolIdx}`).innerHTML =
    buildSchoolAssistantInputsHtml(schoolIdx, count, currentList);
}

function initSchoolFormHandler() {
  const form = document.getElementById("mySchoolsForm");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const count = Math.max(0, Math.min(20, Number(document.getElementById("managedSchoolCount").value || 0)));
    const schoolsResult = [];

    for (let i = 0; i < count; i++) {
      const prevItem = currentUser?.managedSchools?.[i] || {};
      const distId = document.getElementById(`schDistrict-${i}`).value;
      const distObj = ApiService.getDistrictById(distId);
      const schName = document.getElementById(`schName-${i}`).value.trim();
      const matchedMaster = findMasterSchoolByName(schName, distId);
      const schAddress = (matchedMaster?.address || document.getElementById(`schAddress-${i}`)?.value.trim() || "").trim();
      const advisorName = document.getElementById(`schAdvisorName-${i}`)?.value.trim() || "";
      const advisorPhone = document.getElementById(`schAdvisorPhone-${i}`)?.value.trim() || "";
      const schEmail = document.getElementById(`schEmail-${i}`).value.trim();
      const schSocialUrl = prevItem.schoolSocialUrl || "";
      const male = Math.max(0, Number(document.getElementById(`schMale-${i}`).value || 0));
      const female = Math.max(0, Number(document.getElementById(`schFemale-${i}`).value || 0));
      const asstCount = Math.max(0, Math.min(15, Number(document.getElementById(`schAsstCount-${i}`).value || 0)));
      const coords = matchedMaster
        ? { lat: matchedMaster.lat, lng: matchedMaster.lng }
        : ApiService.computeSchoolCoords(distId, i);
      const mapsUrl = getGoogleMapsUrl(coords.lat, coords.lng);

      const assistants = [];
      for (let j = 0; j < asstCount; j++) {
        const aName = document.getElementById(`asst-${i}-${j}-name`)?.value.trim() || "";
        const aGender = document.getElementById(`asst-${i}-${j}-gender`)?.value || "L";
        const aRoleType = document.getElementById(`asst-${i}-${j}-roleType`)?.value || "TSR";
        const aCustomRole = document.getElementById(`asst-${i}-${j}-customRole`)?.value.trim() || "";
        const aPhone = document.getElementById(`asst-${i}-${j}-phone`)?.value.trim() || "";
        if (aName) {
          assistants.push(ApiService.normalizeAssistant({
            name: aName,
            gender: aGender,
            roleType: aRoleType,
            customRole: aCustomRole,
            pmiRole: ApiService.resolvePmiRole(aRoleType, aCustomRole),
            phone: aPhone
          }));
        }
      }

      schoolsResult.push({
        districtId: distId,
        districtName: distObj.name,
        schoolName: schName,
        schoolAddress: schAddress,
        advisorName,
        advisorPhone,
        schoolEmail: schEmail,
        schoolSocialUrl: schSocialUrl,
        mapsUrl,
        lat: coords.lat,
        lng: coords.lng,
        maleMembers: male,
        femaleMembers: female,
        dataYear: LOCKED_DATA_YEAR,
        assistantCount: assistants.length,
        assistants
      });
    }

    const btn = document.getElementById("btnSaveSchools");
    btn.disabled = true;
    btn.innerHTML = `<i class="ri-loader-4-line"></i> Menyimpan...`;

    currentUser.managedSchools = schoolsResult;
    const res = await ApiService.saveFacilitator(currentUser, db, false);

    btn.disabled = false;
    btn.innerHTML = `<i class="ri-save-3-line"></i> Simpan`;

    renderAllPublicViews();
    alert(res.mode === "cloud"
      ? `Data sekolah (Tahun ${LOCKED_DATA_YEAR}) berhasil disimpan!`
      : `Data sekolah (Tahun ${LOCKED_DATA_YEAR}) tersimpan secara lokal.`);
  });
}

function classifyPmrLevelBySchool(schoolName = "") {
  const upper = String(schoolName || "").toUpperCase();
  if (/\b(SMA|SMK|MA|MAN|SMAN|SMKN)\b/.test(upper) || upper.includes("SMA") || upper.includes("SMK")) {
    return "Wira";
  }
  if (/\b(SMP|MTS|SMPN|MTSN)\b/.test(upper) || upper.includes("SMP") || upper.includes("MTS")) {
    return "Madya";
  }
  return "Lainnya";
}

function computeLevelStats(entries) {
  const stats = {
    madyaMale: 0,
    madyaFemale: 0,
    madyaTotal: 0,
    madyaSchools: 0,
    wiraMale: 0,
    wiraFemale: 0,
    wiraTotal: 0,
    wiraSchools: 0
  };

  (entries || []).forEach(({ school }) => {
    const level = classifyPmrLevelBySchool(school?.schoolName || "");
    const male = Number(school?.maleMembers || 0);
    const female = Number(school?.femaleMembers || 0);

    if (level === "Madya") {
      stats.madyaSchools += 1;
      stats.madyaMale += male;
      stats.madyaFemale += female;
      stats.madyaTotal += male + female;
    } else if (level === "Wira") {
      stats.wiraSchools += 1;
      stats.wiraMale += male;
      stats.wiraFemale += female;
      stats.wiraTotal += male + female;
    }
  });

  return stats;
}

function getRegisteredSchoolsEntries() {
  const rows = [];
  let globalIdx = 0;
  (db.facilitators || [])
    .filter(f => f.status === "approved")
    .forEach(f => {
      const normF = ApiService.normalizeFacilitator(f);
      (normF.managedSchools || []).forEach((s, idx) => {
        if (s && s.schoolName && s.schoolName.trim()) {
          const distId = s.districtId || "pontianak-kota";
          const distObj = ApiService.getDistrictById(distId);
          const matchedMaster = findMasterSchoolByName(s.schoolName, distId);
          const coords = matchedMaster
            ? { lat: matchedMaster.lat, lng: matchedMaster.lng }
            : getSchoolCoordinates(s, globalIdx);
          const mapsUrl = getGoogleMapsUrl(coords.lat, coords.lng, s);

          rows.push({
            fasilitator: normF,
            school: {
              ...s,
              districtId: distId,
              districtName: distObj.name || s.districtName || "Pontianak Kota",
              schoolAddress: matchedMaster?.address || s.schoolAddress || "-",
              lat: coords.lat,
              lng: coords.lng,
              mapsUrl
            },
            schoolIndex: idx,
            markerIndex: globalIdx
          });
          globalIdx += 1;
        }
      });
    });
  return rows;
}

function renderAllPublicViews() {
  ensureLevelStatsCardsInPublic();
  renderStats();
  renderPublicFacilitators();
  renderPublicBooks();
  renderRegisteredSchoolMarkers();
  renderDistrictSchoolsPanel(activeDistrictId);
}

function renderStats() {
  try {
    ensureLevelStatsCardsInPublic();
    const entries = getRegisteredSchoolsEntries();
    let totalLaki = 0;
    let totalPerempuan = 0;
    let totalAsisten = 0;

    entries.forEach(({ school }) => {
      totalLaki += Number(school.maleMembers || 0);
      totalPerempuan += Number(school.femaleMembers || 0);
      totalAsisten += Number(school.assistantCount || (school.assistants ? school.assistants.length : 0));
    });

    setTextSafe("statTotalAnggota", totalLaki + totalPerempuan);
    setTextSafe("statLaki", totalLaki);
    setTextSafe("statPerempuan", totalPerempuan);
    setTextSafe("statAsisten", totalAsisten);

    const lvl = computeLevelStats(entries);
    setTextSafe("statMadyaTotal", lvl.madyaTotal);
    setTextSafe("statMadyaGender", `${lvl.madyaMale} Laki-Laki • ${lvl.madyaFemale} Perempuan (${lvl.madyaSchools} Sekolah)`);
    setTextSafe("statWiraTotal", lvl.wiraTotal);
    setTextSafe("statWiraGender", `${lvl.wiraMale} Laki-Laki • ${lvl.wiraFemale} Perempuan (${lvl.wiraSchools} Sekolah)`);
  } catch (err) {
    console.error("Gagal merender statistik:", err);
  }
}

function initPontianakMap() {
  const pontianakBounds = [
    [-0.1150, 109.2550],
    [0.0650, 109.4150]
  ];

  map = L.map("pontianakMap", {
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
  }).addTo(map);

  PONTIANAK_DISTRICTS.forEach(dist => {
    L.circle([dist.lat, dist.lng], {
      color: dist.color,
      fillColor: dist.color,
      fillOpacity: 0.16,
      radius: 1400
    }).addTo(map);

    const distMarker = L.marker([dist.lat, dist.lng]).addTo(map);
    distMarker.bindTooltip(`<strong>Kec. ${dist.name}</strong><br>Kota Pontianak`, { direction: "top" });
    distMarker.on("click", () => selectDistrict(dist.id, true));
  });
}

function renderRegisteredSchoolMarkers() {
  if (!map) return;

  schoolMapMarkers.forEach(m => map.removeLayer(m));
  schoolMapMarkers = [];

  const entries = getRegisteredSchoolsEntries();
  entries.forEach(({ fasilitator, school }) => {
    const dist = ApiService.getDistrictById(school.districtId);
    const lat = school.lat;
    const lng = school.lng;
    const gmapsUrl = getGoogleMapsUrl(lat, lng, school);

    const marker = L.circleMarker([lat, lng], {
      radius: 7,
      color: "#0f172a",
      fillColor: dist.color,
      fillOpacity: 0.92,
      weight: 2
    }).addTo(map);

    const totalSiswa = Number(school.maleMembers || 0) + Number(school.femaleMembers || 0);
    const yr = school.dataYear || LOCKED_DATA_YEAR;
    marker.bindTooltip(
      `<strong>${school.schoolName}</strong><br>Kec. ${dist.name}, Pontianak (${yr})<br>Alamat: ${school.schoolAddress}<br>Koordinat: ${lat}, ${lng}<br>Fasil: ${fasilitator.name} (${fasilitator.pmiRole}) • ${totalSiswa} Anggota`
    );
    marker.bindPopup(
      `<div>
        <strong>${escapeAttr(school.schoolName)}</strong><br>
        <small>Kec. ${escapeAttr(dist.name)}, Pontianak</small><br>
        <small>${escapeAttr(school.schoolAddress)}</small><br>
        <small>Pembina: ${escapeAttr(school.advisorName || "-")} (${escapeAttr(school.advisorPhone || "-")})</small><br>
        <small>Koordinat: <strong>${lat}, ${lng}</strong></small><br>
        <div style="margin-top:6px; display:flex; gap:8px; flex-wrap:wrap;">
          <a href="${escapeAttr(gmapsUrl)}" target="_blank" rel="noopener noreferrer">Buka di Google Maps</a>
          <button type="button" onclick="openFacilitatorDetailModal('${fasilitator.id}')" style="border:none; background:none; color:#e11d48; font-weight:700; cursor:pointer; padding:0;">Detail Fasil</button>
        </div>
      </div>`
    );
    marker.on("click", () => marker.openPopup());
    schoolMapMarkers.push(marker);
  });
}

function renderDistrictPills() {
  const container = document.getElementById("districtPills");
  if (!container) return;
  container.innerHTML =
    `<button type="button" class="district-pill active" id="pill-all" onclick="selectDistrict(null, true)">
      <i class="ri-map-pin-range-line"></i> Semua Pontianak
    </button>` +
    PONTIANAK_DISTRICTS.map(d => `
      <button type="button" class="district-pill" id="pill-${d.id}" onclick="selectDistrict('${d.id}', true)">
        <i class="ri-map-pin-fill"></i> ${d.name}
      </button>
    `).join("");
}

function selectDistrict(districtId, shouldFly = true) {
  activeDistrictId = districtId;
  document.querySelectorAll(".district-pill").forEach(el => el.classList.remove("active"));

  if (!districtId) {
    document.getElementById("pill-all")?.classList.add("active");
    if (shouldFly && map) {
      map.flyTo([-0.0263, 109.3425], 12, { duration: 0.7 });
    }
  } else {
    document.getElementById(`pill-${districtId}`)?.classList.add("active");
    const dist = ApiService.getDistrictById(districtId);
    if (dist && shouldFly && map) {
      map.flyTo([dist.lat, dist.lng], 13, { duration: 0.7 });
    }
  }

  renderDistrictSchoolsPanel(districtId);
}

function renderDistrictSchoolsPanel(districtId) {
  const listEl = document.getElementById("schoolListContainer");
  if (!listEl) return;
  const allEntries = getRegisteredSchoolsEntries();

  if (!districtId) {
    setTextSafe("selectedDistrictTitle", "Sekolah Terdaftar di Pontianak");
    setTextSafe("selectedDistrictCount", `${allEntries.length} Sekolah`);
  } else {
    const dist = ApiService.getDistrictById(districtId);
    const filtered = allEntries.filter(e => e.school.districtId === districtId);
    setTextSafe("selectedDistrictTitle", `Kec. ${dist ? dist.name : ""} — Pontianak`);
    setTextSafe("selectedDistrictCount", `${filtered.length} Sekolah`);
  }

  const displayed = !districtId
    ? allEntries
    : allEntries.filter(e => e.school.districtId === districtId);

  if (displayed.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <i class="ri-school-line"></i>
        <p>Belum ada sekolah yang didaftarkan di bagian <strong>Data Sekolah</strong>.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = displayed.map(({ fasilitator, school }) => {
    const totalSiswa = Number(school.maleMembers || 0) + Number(school.femaleMembers || 0);
    const yr = school.dataYear || LOCKED_DATA_YEAR;
    const gmapsUrl = getGoogleMapsUrl(school.lat, school.lng, school);

    return `
      <div class="school-item active-pmr">
        <div>
          <h4 onclick="openFacilitatorDetailModal('${fasilitator.id}')" style="cursor:pointer;">${school.schoolName}</h4>
          <span>Kec. ${school.districtName}, Pontianak • Thn ${yr} • Fasil: ${fasilitator.name} (${fasilitator.pmiRole}) • ${totalSiswa} Anggota</span>
          <div style="font-size:12px; color:#475569; margin-top:2px;">Alamat: ${school.schoolAddress || "-"} • Pembina: ${school.advisorName || "-"} (${school.advisorPhone || "-"})</div>
          <div style="margin-top:4px; font-size:12px;">
            Koordinat: <strong>${school.lat}, ${school.lng}</strong> •
            <a href="${escapeAttr(gmapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary); font-weight:700;">
              Buka Google Maps
            </a>
          </div>
        </div>
        <span class="status-tag yes">Terdaftar</span>
      </div>
    `;
  }).join("");
}

function renderPublicFacilitators(keyword = "") {
  const grid = document.getElementById("publicFasilGrid");
  if (!grid) return;
  const approvedList = db.facilitators.filter(f => f.status === "approved");
  const list = approvedList.filter(f => {
    const normF = ApiService.normalizeFacilitator(f);
    const matchName =
      normF.name.toLowerCase().includes(keyword) ||
      normF.email.toLowerCase().includes(keyword) ||
      normF.pmiRole.toLowerCase().includes(keyword);
    const matchSchool = (normF.managedSchools || []).some(
      s => s.schoolName.toLowerCase().includes(keyword) || s.districtName.toLowerCase().includes(keyword)
    );
    return matchName || matchSchool;
  });

  if (list.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <i class="ri-user-search-line"></i>
        <p>Belum ada data fasilitator terverifikasi atau sekolah yang tersimpan.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = list.map(rawF => {
    const f = ApiService.normalizeFacilitator(rawF);
    const schools = f.managedSchools || [];
    const totalL = schools.reduce((acc, s) => acc + Number(s.maleMembers || 0), 0);
    const totalP = schools.reduce((acc, s) => acc + Number(s.femaleMembers || 0), 0);
    const totalAsst = schools.reduce((acc, s) => acc + Number(s.assistantCount || 0), 0);

    return `
      <div class="fasil-card">
        <div class="fasil-top">
          <img src="${f.photo}" alt="${f.name}">
          <div>
            <h4>${f.name}</h4>
            <span style="font-size:12px; color:var(--primary); font-weight:700;">
              ${f.pmiRole} • ${f.gender === "L" ? "Laki-Laki" : "Perempuan"} • ${schools.length} Sekolah
            </span>
            <p style="font-size:12px; color:var(--muted);">WA: ${f.phone}</p>
          </div>
        </div>
        <div class="fasil-meta">
          <div><strong>Anggota L:</strong> ${totalL}</div>
          <div><strong>Anggota P:</strong> ${totalP}</div>
          <div><strong>Total Anak:</strong> ${totalL + totalP}</div>
          <div><strong>Asisten Fasil:</strong> ${totalAsst}</div>
        </div>
        <button type="button" class="btn btn-outline w-full" onclick="openFacilitatorDetailModal('${f.id}')">
          Detail Sekolah & Asisten
        </button>
      </div>
    `;
  }).join("");
}

function openFacilitatorDetailModal(fasilId) {
  const rawF = db.facilitators.find(item => item.id === fasilId);
  if (!rawF) return;
  const f = ApiService.normalizeFacilitator(rawF);

  const schoolsHtml = (f.managedSchools || []).length === 0
    ? `<p style="font-size:13px; color:var(--muted);">Belum ada data sekolah yang diinput.</p>`
    : (f.managedSchools || []).map((s, idx) => {
        const asstList = (s.assistants || []).map(a => {
          const normA = ApiService.normalizeAssistant(a);
          return `${normA.name} (${normA.gender}, ${normA.pmiRole})`;
        });
        const asstNames = asstList.join(", ") || "-";
        const yr = s.dataYear || LOCKED_DATA_YEAR;
        const coords = getSchoolCoordinates(s, idx);
        const gmapsUrl = getGoogleMapsUrl(coords.lat, coords.lng, s);

        return `
          <div style="border:1px solid var(--border); border-radius:12px; padding:12px; margin-bottom:10px; background:#f8fafc;">
            <strong style="font-size:14px;">${idx + 1}. ${s.schoolName}</strong>
            <div style="font-size:12px; color:var(--muted);">Kec. ${s.districtName}, Kota Pontianak • Tahun: ${yr} • Email: ${s.schoolEmail || "-"}</div>
            <div style="font-size:12px; color:#334155; margin-top:2px;"><strong>Alamat:</strong> ${s.schoolAddress || "-"}</div>
            <div style="font-size:12px; color:#334155; margin-top:2px;"><strong>Pembina:</strong> ${s.advisorName || "-"} (WA/HP: ${s.advisorPhone || "-"})</div>
            <div style="font-size:12px; margin-top:4px;">
              <strong>Koordinat:</strong> ${coords.lat}, ${coords.lng} •
              <a href="${escapeAttr(gmapsUrl)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary); font-weight:700;">Buka Google Maps</a>
            </div>
            <div style="font-size:12px; margin-top:6px;">
              <strong>Anak L:</strong> ${s.maleMembers} | <strong>Anak P:</strong> ${s.femaleMembers} | <strong>Asisten:</strong> ${s.assistantCount}
            </div>
            <div style="font-size:12px; color:var(--muted); margin-top:4px;"><strong>Daftar Asisten:</strong> ${asstNames}</div>
          </div>
        `;
      }).join("");

  document.getElementById("profileModalBody").innerHTML = `
    <div class="fasil-top">
      <img src="${f.photo}" alt="${f.name}">
      <div>
        <h3>${f.name}</h3>
        <span style="font-size:12px; color:var(--primary); font-weight:700;">Peran PMI: ${f.pmiRole}</span>
        <p style="font-size:12px; color:var(--muted);">${f.email} • WA: ${f.phone}</p>
      </div>
    </div>
    <h4 style="margin-bottom:8px; font-size:14px;">Sekolah Binaan (${(f.managedSchools || []).length})</h4>
    ${schoolsHtml}
    <a href="https://wa.me/${f.phone}" target="_blank" class="btn btn-primary w-full" style="margin-top:8px;">
      <i class="ri-whatsapp-line"></i> Hubungi Fasilitator via WA
    </a>
  `;
  document.getElementById("profileModal").classList.add("open");
}

function openMyAccountModal() {
  const normUser = ApiService.normalizeFacilitator(currentUser);
  window.tempEditedPhoto = normUser.photo;
  const isOtherRole = normUser.roleType === "Dan Lain-Lain";

  document.getElementById("myAccountBody").innerHTML = `
    <form id="editAccountForm" class="form-stack">
      <div class="photo-upload-box">
        <img id="editAccPhotoPreview" src="${normUser.photo}" alt="Foto Saya" />
        <div>
          <label for="editAccPhotoInput" class="btn btn-outline btn-sm-upload">
            <i class="ri-camera-line"></i> Ganti Foto Profil
          </label>
          <input type="file" id="editAccPhotoInput" accept="image/*" style="display:none;" onchange="handlePhotoUpload(event, 'editAccPhotoPreview')" />
        </div>
      </div>

      <div class="form-group">
        <label>Nama Lengkap</label>
        <input type="text" id="editAccName" required value="${escapeAttr(normUser.name)}" />
      </div>

      <div class="form-group">
        <label>Email Login</label>
        <input type="email" id="editAccEmail" required value="${escapeAttr(normUser.email)}" />
      </div>

      <div class="form-row">
        <div class="form-group">
          <label>Jenis Kelamin</label>
          <select id="editAccGender">
            <option value="L" ${normUser.gender === "L" ? "selected" : ""}>Laki-Laki</option>
            <option value="P" ${normUser.gender === "P" ? "selected" : ""}>Perempuan</option>
          </select>
        </div>
        <div class="form-group">
          <label>Nomor WA</label>
          <input type="text" id="editAccPhone" required value="${escapeAttr(normUser.phone)}" />
        </div>
      </div>

      <div class="form-group">
        <label>Status / Peran di PMI</label>
        <select id="editAccRoleType" onchange="toggleCustomRoleField('editAccRoleType', 'editAccCustomRoleWrap', 'editAccCustomRole')">
          <option value="TSR" ${normUser.roleType === "TSR" ? "selected" : ""}>TSR</option>
          <option value="KSR" ${normUser.roleType === "KSR" ? "selected" : ""}>KSR</option>
          <option value="Dan Lain-Lain" ${isOtherRole ? "selected" : ""}>Dan Lain-Lain</option>
        </select>
        <div id="editAccCustomRoleWrap" style="display:${isOtherRole ? "block" : "none"}; margin-top:8px;">
          <input
            type="text"
            id="editAccCustomRole"
            ${isOtherRole ? "required" : ""}
            value="${escapeAttr(normUser.customRole)}"
            placeholder="Ketik peran di PMI secara manual..."
          />
        </div>
      </div>

      <button type="submit" class="btn btn-primary w-full">Simpan</button>
    </form>
  `;

  document.getElementById("editAccountForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const roleType = document.getElementById("editAccRoleType").value;
    const customRole = document.getElementById("editAccCustomRole")?.value.trim() || "";

    currentUser.name = document.getElementById("editAccName").value.trim();
    currentUser.email = document.getElementById("editAccEmail").value.trim().toLowerCase();
    currentUser.gender = document.getElementById("editAccGender").value;
    currentUser.phone = document.getElementById("editAccPhone").value.trim();
    currentUser.roleType = roleType;
    currentUser.customRole = customRole;
    currentUser.pmiRole = ApiService.resolvePmiRole(roleType, customRole);

    if (window.tempEditedPhoto) {
      currentUser.photo = window.tempEditedPhoto;
    }

    const res = await ApiService.saveFacilitator(currentUser, db, false);
    currentUser = res.facilitator;
    document.getElementById("navUserPhoto").src = currentUser.photo;
    document.getElementById("navUserName").textContent = currentUser.name;
    closeModal("myAccountModal");
    renderAllPublicViews();
    alert(res.mode === "cloud" ? "Profil disimpan ke!" : "Profil disimpan secara lokal.");
  });

  document.getElementById("myAccountModal").classList.add("open");
}

function renderPublicBooks() {
  const grid = document.getElementById("publicBooksGrid");
  if (!grid) return;
  if (!db.books || db.books.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <i class="ri-book-open-line"></i>
        <p>Belum ada buku yang diupload oleh admin.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = db.books.map(b => `
    <div class="book-card">
      <span class="pill-tag">${b.category}</span>
      <h4 style="margin-bottom:6px;">${b.title}</h4>
      <p style="font-size:13px; color:var(--muted); margin-bottom:16px;">Tingkatan: ${b.level}</p>
      <a href="${b.url}" target="_blank" class="btn btn-primary w-full">
        <i class="ri-download-cloud-2-line"></i> Buka / Unduh Materi
      </a>
    </div>
  `).join("");
}

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}