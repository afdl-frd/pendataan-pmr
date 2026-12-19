let adminDb = null;
let adminMap = null;
let adminMapMarkers = [];
let activeMasterDistrict = "all";
let adminCurrentSchoolItems = [];

let chartMetricMode = "gender"; // "gender" | "overall" | "district"
let chartRangeMode = "1y"; // "1y" | "5y" | "5plus"

let schoolLineChartInstance = null;
let schoolBarChartInstance = null;
let schoolPieChartInstance = null;

const expandedSchoolKeys = new Set();
const LEGACY_ADMIN_STATUS_KEY = "siamo_admin_fasil_status";
const LEGACY_ADMIN_FASL_SCHOOLS_KEY = "siamo_fasil_managed_schools";

function clearLegacyAdminLocalKeys() {
  try {
    localStorage.removeItem(LEGACY_ADMIN_STATUS_KEY);
    localStorage.removeItem(LEGACY_ADMIN_FASL_SCHOOLS_KEY);
  } catch (e) {
    // Abaikan jika storage diblokir
  }
}

function normalizeSchoolKey(name = "") {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseCoordNumber(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (val === null || val === undefined) return null;
  const cleaned = String(val).trim().replace(",", ".");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function findMasterSchoolMatch(school = {}) {
  const list = adminDb?.masterSchools || [];
  const targetKey = normalizeSchoolKey(school.schoolName || school.namaSekolah);
  return list.find(ms => {
    if (school.schoolId && ms.id && String(school.schoolId) === String(ms.id)) return true;
    return targetKey && normalizeSchoolKey(ms.schoolName) === targetKey;
  });
}

function resolveAdminSchoolCoords(school = {}) {
  const masterMatch = findMasterSchoolMatch(school);
  let lat = parseCoordNumber(masterMatch?.lat ?? masterMatch?.latitude ?? school.lat);
  let lng = parseCoordNumber(masterMatch?.lng ?? masterMatch?.longitude ?? school.lng);

  if (lat !== null && lng !== null && Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    const tmp = lat;
    lat = lng;
    lng = tmp;
  }

  if (
    lat !== null &&
    lng !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lat !== 0 &&
    lng >= -180 &&
    lng <= 180 &&
    lng !== 0
  ) {
    return { lat, lng, source: masterMatch ? "masterSchools" : "sheet" };
  }

  return null;
}

document.addEventListener("DOMContentLoaded", async () => {
  clearLegacyAdminLocalKeys();
  bindAdminForms();
  await reloadFromCloud();
});

function bindAdminForms() {
  const yearForm = document.getElementById("yearConfigForm");
  if (yearForm) {
    yearForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const yearVal = Number(document.getElementById("adminActiveYearInput")?.value);
      const statusVal = document.getElementById("adminPeriodStatusInput")?.value || "open";
      const btn = document.getElementById("btnSaveYearConfig");

      if (!yearVal || yearVal < 2000 || yearVal > 2100) {
        alert("Masukkan tahun yang valid.");
        return;
      }

      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="ri-loader-4-line"></i> Menyimpan...';
      }

      const res = await ApiService.saveYearConfig({
        activeYear: yearVal,
        status: statusVal
      }, adminDb);

      adminDb = res.db;
      renderYearPeriodPanel();
      renderOverviewTab();

      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="ri-lock-2-line"></i> Simpan & Kunci Tahun Publik';
      }

      alert(res.mode === "cloud"
        ? `Tahun pengisian ${yearVal} (${statusVal === "open" ? "Dibuka" : "Ditutup"}) tersimpan ke server & terkunci di publik.`
        : `Tahun pengisian ${yearVal} tersimpan.`);
    });
  }

  const msForm = document.getElementById("masterSchoolForm");
  if (msForm) {
    msForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const editId = document.getElementById("msEditId")?.value.trim() || "";
      const districtId = document.getElementById("msDistrict")?.value || "";
      const schoolName = document.getElementById("msName")?.value.trim() || "";
      const address = document.getElementById("msAddress")?.value.trim() || "";
      const lat = parseCoordNumber(document.getElementById("msLat")?.value);
      const lng = parseCoordNumber(document.getElementById("msLng")?.value);

      if (!schoolName) return;

      const btn = document.getElementById("btnSaveMasterSchool");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
      }

      const res = await ApiService.saveMasterSchool({
        id: editId || undefined,
        districtId,
        schoolName,
        address,
        lat: lat ?? "",
        lng: lng ?? ""
      }, adminDb);

      adminDb = res.db;
      resetMasterSchoolForm();
      renderMasterSchoolTab();
      renderOverviewTab();
      renderMapTab();

      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="ri-save-3-line"></i> Simpan';
      }
    });
  }

  const bookForm = document.getElementById("addBookForm");
  if (bookForm) {
    bookForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = document.getElementById("bookTitle")?.value.trim() || "";
      const category = document.getElementById("bookCategory")?.value || "";
      const level = document.getElementById("bookLevel")?.value.trim() || "";
      const url = document.getElementById("bookUrl")?.value.trim() || "";
      if (!title || !url) return;

      const btn = document.getElementById("btnAddBook");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Menyimpan...";
      }

      const res = await ApiService.addBook({ title, category, level, url }, adminDb);
      adminDb = res.db;
      bookForm.reset();
      renderBooksTab();

      if (btn) {
        btn.disabled = false;
        btn.textContent = "Simpan Buku ke Sheet";
      }
    });
  }
}

async function reloadFromCloud() {
  const statusEl = document.getElementById("adminSyncStatus");
  if (statusEl) statusEl.textContent = "Sinkronisasi data...";

  clearLegacyAdminLocalKeys();
  const fetched = await ApiService.fetchDatabase({ bypassCache: true, disableLocalFallback: true });
  adminDb = fetched?.db || { facilitators: [], masterSchools: [], books: [] };

  if (statusEl) {
    statusEl.textContent = fetched?.mode === "cloud"
      ? "Terhubung ke Google Sheets (Cloud)"
      : "Respons Cloud / Tanpa Cache Lokal";
  }

  renderAllAdminViews();
}

function renderAllAdminViews() {
  renderYearPeriodPanel();
  renderOverviewTab();
  renderFacilitatorsTab();
  renderMapTab();
  renderMasterSchoolTab();
  renderBooksTab();
}

function renderYearPeriodPanel() {
  const cfg = ApiService.normalizeYearConfig(adminDb?.yearConfig);
  const topYearEl = document.getElementById("topbarActiveYear");
  const inputYearEl = document.getElementById("adminActiveYearInput");
  const selectStatusEl = document.getElementById("adminPeriodStatusInput");
  const summaryEl = document.getElementById("yearConfigSummary");

  if (topYearEl) {
    topYearEl.textContent = `${cfg.activeYear} (${cfg.status === "open" ? "Dibuka" : "Ditutup"})`;
  }
  if (inputYearEl) inputYearEl.value = cfg.activeYear;
  if (selectStatusEl) selectStatusEl.value = cfg.status;
  if (summaryEl) {
    summaryEl.innerHTML = `
      Tahun aktif saat ini: <strong>${cfg.activeYear}</strong> •
      Status pengisian publik: <strong>${cfg.status === "open" ? "DIBUKA" : "DITUTUP"}</strong>.
      Saat fasilitator mengisi data di web publik, tahun otomatis terkunci ke <strong>${cfg.activeYear}</strong>.
    `;
  }
}

function switchTab(tabId, btnEl) {
  document.querySelectorAll(".tab-section").forEach(sec => sec.classList.remove("active"));
  document.querySelectorAll(".sidebar-menu .menu-item").forEach(btn => btn.classList.remove("active"));

  const target = document.getElementById(`tab-${tabId}`);
  if (target) target.classList.add("active");
  if (btnEl) btnEl.classList.add("active");

  const headingMap = {
    "overview": "Rekap Siswa Per Sekolah & Statistik",
    "year-period": "Pembukaan Tahun Pengisian Data",
    "facilitators": "Persetujuan & Data Fasilitator",
    "map-data": "Peta & Data Wilayah Pontianak",
    "books": "Upload & Kelola Buku PMR",
    "master-sekolah": "Master Data Sekolah Pontianak"
  };
  const headingEl = document.getElementById("pageHeading");
  if (headingEl && headingMap[tabId]) {
    headingEl.textContent = headingMap[tabId];
  }

  if (tabId === "map-data") {
    renderMapTab();
    setTimeout(() => {
      if (adminMap) adminMap.invalidateSize();
    }, 150);
  }
}

function formatAssistantSchoolStatus(a = {}) {
  const raw = String(a.terdataDiSekolah ?? "").trim().toLowerCase();
  if (raw === "tidak terdata" || raw === "tidak" || raw === "false" || raw === "belum" || a.isRegisteredAtSchool === false) {
    return "Tidak Terdata";
  }
  return "Terdata";
}

function renderAssistantListHtml(assistants = []) {
  if (!Array.isArray(assistants) || !assistants.length) {
    return `<div style="font-size:12.5px; color:#64748b; margin-top:4px;">Tidak ada asisten fasilitator tercatat.</div>`;
  }

  return `
    <ul style="margin:6px 0 0 18px; font-size:12.5px; color:#334155;">
      ${assistants.map(a => {
        const statusSekolah = formatAssistantSchoolStatus(a);
        const badgeColor = statusSekolah === "Terdata" ? "#16a34a" : "#d97706";
        return `
          <li style="margin-bottom:4px;">
            <strong>${escapeHtml(a.name || a.nama || "-")}</strong>
            • Peran: <strong>${escapeHtml(a.pmiRole || a.role || "TSR")}</strong>
            • L/P: <strong>${escapeHtml(a.gender || "-")}</strong>
            • No. HP/WA: <strong>${escapeHtml(a.phone || a.wa || a.noHp || "-")}</strong>
            • Status Sekolah: <strong style="color:${badgeColor};">${escapeHtml(statusSekolah)}</strong>
          </li>
        `;
      }).join("")}
    </ul>
  `;
}

function normalizeAdminSchoolDetail(fasil = {}, school = {}, fallbackDistrictId = "pontianak-kota") {
  const masterMatch = findMasterSchoolMatch(school);
  const distId = school.districtId || school.kecamatanId || masterMatch?.districtId || fallbackDistrictId;
  const distName = school.districtName || school.kecamatan || masterMatch?.districtName || (typeof ApiService !== "undefined" && ApiService.getDistrictById ? ApiService.getDistrictById(distId).name : distId);
  const fasilName = fasil.name || fasil.nama || school.facilitatorName || "-";
  const fasilPhone = fasil.phone || fasil.wa || fasil.whatsapp || fasil.noHp || school.facilitatorPhone || "-";
  const fasilPhoto = resolveFacilitatorPhotoUrl(
    fasil.photo || fasil.photoUrl || fasil.avatar || school.facilitatorPhoto || "",
    fasilName
  );
  const fasilRole = fasil.pmiRole || fasil.role || school.pmiRole || "TSR";

  const advisorName = school.advisorName || school.pembinaName || school.pembina || "-";
  const advisorPhone = school.advisorPhone || school.pembinaPhone || school.noHpPembina || school.waPembina || "-";
  const leaderName = String(school.leaderName || school.chairmanName || school.ketuaName || school.ketua || "-").toUpperCase();

  const maleMembers = Number(school.maleMembers ?? school.male ?? school.cowok ?? school.laki ?? 0) || 0;
  const femaleMembers = Number(school.femaleMembers ?? school.female ?? school.cewek ?? school.perempuan ?? 0) || 0;
  const schoolEmail = school.schoolEmail || school.email || "-";
  const schoolSocialUrl = school.schoolSocialUrl || school.socialUrl || school.instagram || "";
  const address = masterMatch?.address || school.address || school.alamat || "-";
  const dataYear = school.dataYear || school.year || adminDb?.yearConfig?.activeYear || new Date().getFullYear();
  const assistants = Array.isArray(school.assistants) ? school.assistants : [];

  return {
    schoolName: school.schoolName || school.namaSekolah || "Sekolah Tanpa Nama",
    districtId: distId,
    districtName: distName,
    address,
    schoolEmail,
    schoolSocialUrl,
    leaderName,
    advisorName,
    advisorPhone,
    dataYear,
    maleMembers,
    femaleMembers,
    facilitatorName: fasilName,
    facilitatorPhone: fasilPhone,
    facilitatorPhoto: fasilPhoto,
    facilitatorRole: fasilRole,
    assistants
  };
}

function getApprovedSchoolRows() {
  const approvedFasil = (adminDb?.facilitators || []).filter(f => f.status === "approved");
  const rows = [];

  approvedFasil.forEach(f => {
    (f.managedSchools || []).forEach((s, idx) => {
      if (!s.schoolName) return;
      const male = Number(s.maleMembers || 0);
      const female = Number(s.femaleMembers || 0);
      const detail = normalizeAdminSchoolDetail(f, s, s.districtId);
      const coords = resolveAdminSchoolCoords(s);
      rows.push({
        ...detail,
        key: `${f.id || "fasil"}__${idx}__${s.schoolName}`,
        maleMembers: male,
        femaleMembers: female,
        total: male + female,
        assistantCount: Number(s.assistantCount || (s.assistants ? s.assistants.length : 0)),
        history: Array.isArray(s.history) ? s.history : [],
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        coordSource: coords?.source ?? "none"
      });
    });
  });

  return rows;
}

function renderAdminRegionSchools(schoolsList = null, targetContainerId = "adminRegionSchoolList") {
  const sourceList = Array.isArray(schoolsList) ? schoolsList : getApprovedSchoolRows();
  adminCurrentSchoolItems = sourceList.map(entry => {
    if (entry && entry.schoolName && entry.facilitatorPhoto !== undefined) return entry;
    if (entry && entry.school && entry.facilitator) {
      return normalizeAdminSchoolDetail(entry.facilitator, entry.school, entry.districtId);
    }
    return normalizeAdminSchoolDetail(entry.facilitator || entry, entry, entry.districtId);
  });

  const container = document.getElementById(targetContainerId);
  if (!container) return;

  if (!adminCurrentSchoolItems.length) {
    container.innerHTML = `<p style="color:#64748b; font-size:13px;">Belum ada data sekolah pada wilayah ini.</p>`;
    return;
  }

  container.innerHTML = adminCurrentSchoolItems.map((item, idx) => {
    const totalAnggota = item.maleMembers + item.femaleMembers;
    return `
      <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:14px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap;">
        <div style="display:flex; gap:12px; align-items:flex-start;">
          <img src="${escapeHtml(item.facilitatorPhoto)}" alt="${escapeHtml(item.facilitatorName)}" style="width:48px; height:48px; border-radius:50%; object-fit:cover; border:2px solid #e11d48; flex-shrink:0;">
          <div style="font-size:12.5px; color:#334155; line-height:1.55;">
            <div style="font-size:14px; font-weight:800; color:#0f172a;">${escapeHtml(item.schoolName)}</div>
            <div>Kecamatan: <strong>${escapeHtml(item.districtName)}</strong> • Tahun: <strong>${escapeHtml(String(item.dataYear))}</strong></div>
            <div>Fasil: <strong>${escapeHtml(item.facilitatorName)}</strong> (WA: <strong>${escapeHtml(item.facilitatorPhone)}</strong>) • Ketua: <strong>${escapeHtml(item.leaderName)}</strong></div>
            <div>Pembina: <strong>${escapeHtml(item.advisorName)}</strong> (WA: <strong>${escapeHtml(item.advisorPhone)}</strong>) • Anggota: <strong>${totalAnggota}</strong> (${item.maleMembers} L / ${item.femaleMembers} P)</div>
          </div>
        </div>
        <button type="button" class="btn btn-outline" style="padding:6px 12px; font-size:12px;" onclick="openAdminSchoolDetailModal(${idx})">
          Lihat Detail
        </button>
      </div>
    `;
  }).join("");
}

function openAdminSchoolDetailModal(idx) {
  const item = adminCurrentSchoolItems[idx];
  const modal = document.getElementById("adminSchoolDetailModal");
  const body = document.getElementById("adminSchoolDetailModalBody");
  if (!item || !modal || !body) return;

  const totalAnggota = item.maleMembers + item.femaleMembers;
  const assistantsHtml = renderAssistantListHtml(item.assistants);
  const socialHtml = item.schoolSocialUrl
    ? `<a href="${escapeHtml(item.schoolSocialUrl)}" target="_blank" rel="noopener noreferrer" style="color:#e11d48; font-weight:700; text-decoration:underline;">${escapeHtml(item.schoolSocialUrl)}</a>`
    : `<strong>-</strong>`;

  body.innerHTML = `
    <div style="display:flex; align-items:center; gap:14px; padding-bottom:14px; border-bottom:1px solid #e2e8f0; margin-bottom:14px;">
      <img src="${escapeHtml(item.facilitatorPhoto)}" alt="${escapeHtml(item.facilitatorName)}" style="width:68px; height:68px; border-radius:50%; object-fit:cover; border:3px solid #e11d48; flex-shrink:0;">
      <div>
        <div style="font-size:12px; font-weight:700; color:#e11d48;">Kecamatan ${escapeHtml(item.districtName)} • Tahun ${escapeHtml(String(item.dataYear))}</div>
        <h3 style="margin:2px 0 4px 0; font-size:18px; color:#0f172a;">${escapeHtml(item.schoolName)}</h3>
        <div style="font-size:12.5px; color:#334155;">
          Fasilitator: <strong>${escapeHtml(item.facilitatorName)}</strong> (${escapeHtml(item.facilitatorRole)}) • No. HP/WA: <strong>${escapeHtml(item.facilitatorPhone)}</strong>
        </div>
      </div>
    </div>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(190px, 1fr)); gap:10px; margin-bottom:14px; font-size:13px;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Nama Fasilitator</small>
        <strong>${escapeHtml(item.facilitatorName)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Nomor Fasilitator</small>
        <strong>${escapeHtml(item.facilitatorPhone)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Nama Ketua PMR</small>
        <strong>${escapeHtml(item.leaderName)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Nama Pembina</small>
        <strong>${escapeHtml(item.advisorName)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Nomor Pembina</small>
        <strong>${escapeHtml(item.advisorPhone)}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Jumlah Anggota</small>
        <strong>${totalAnggota} Siswa (${item.maleMembers} L / ${item.femaleMembers} P)</strong>
      </div>
    </div>

    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px; margin-bottom:12px; font-size:12.5px; color:#334155; line-height:1.6;">
      <div><strong>Alamat Sekolah:</strong> ${escapeHtml(item.address)}</div>
      <div><strong>Email Sekolah:</strong> ${escapeHtml(item.schoolEmail)}</div>
      <div><strong>Media Sosial Sekolah:</strong> ${socialHtml}</div>
    </div>

    <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
      <strong style="font-size:12.5px; color:#0f172a;">Asisten Fasilitator (${item.assistants.length}):</strong>
      ${assistantsHtml}
    </div>
  `;

  modal.style.display = "flex";
}

function closeAdminSchoolDetailModal() {
  const modal = document.getElementById("adminSchoolDetailModal");
  if (modal) modal.style.display = "none";
}

function getLevelCategory(schoolName = "") {
  const upper = String(schoolName).toUpperCase();
  if (upper.includes("SMA") || upper.includes("SMK") || upper.includes("MA ") || upper.startsWith("MA")) {
    return "wira";
  }
  return "madya";
}

function renderOverviewTab() {
  const approvedFasil = (adminDb?.facilitators || []).filter(f => f.status === "approved");
  const schoolRows = getApprovedSchoolRows();

  let totalMale = 0;
  let totalFemale = 0;
  let madyaMale = 0;
  let madyaFemale = 0;
  let madyaSchools = 0;
  let wiraMale = 0;
  let wiraFemale = 0;
  let wiraSchools = 0;

  schoolRows.forEach(r => {
    totalMale += r.maleMembers;
    totalFemale += r.femaleMembers;

    const lvl = getLevelCategory(r.schoolName);
    if (lvl === "wira") {
      wiraMale += r.maleMembers;
      wiraFemale += r.femaleMembers;
      wiraSchools += 1;
    } else {
      madyaMale += r.maleMembers;
      madyaFemale += r.femaleMembers;
      madyaSchools += 1;
    }
  });

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText("kpiFasil", approvedFasil.length);
  setText("kpiSekolah", schoolRows.length);
  setText("kpiMale", totalMale);
  setText("kpiFemale", totalFemale);

  setText("statMadyaTotal", madyaMale + madyaFemale);
  setText("statMadyaGender", `${madyaMale} Laki-Laki • ${madyaFemale} Perempuan (${madyaSchools} Sekolah)`);

  setText("statWiraTotal", wiraMale + wiraFemale);
  setText("statWiraGender", `${wiraMale} Laki-Laki • ${wiraFemale} Perempuan (${wiraSchools} Sekolah)`);

  syncExtraYearRangeButtons(schoolRows);
  renderSchoolCharts(schoolRows);
  renderCompactSchoolRecap(schoolRows);
}

function syncExtraYearRangeButtons(schoolRows) {
  const container = document.getElementById("extraYearRangeButtons");
  if (!container) return;

  const years = new Set(schoolRows.map(r => Number(r.dataYear)).filter(Boolean));
  const spanYears = years.size > 1 ? (Math.max(...years) - Math.min(...years) + 1) : years.size;

  if (spanYears > 5 || chartRangeMode === "5plus") {
    container.innerHTML = `
      <button type="button" class="filter-pill-btn ${chartRangeMode === "5plus" ? "active" : ""}" data-range="5plus" onclick="setChartRange('5plus', this)">
        5+ Tahun (Semua Riwayat)
      </button>
    `;
  } else {
    container.innerHTML = "";
  }
}

function setChartMetric(metric, btnEl) {
  chartMetricMode = metric;
  document.querySelectorAll("#metricFilterGroup .filter-pill-btn").forEach(b => b.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");
  renderSchoolCharts(getApprovedSchoolRows());
}

function setChartRange(range, btnEl) {
  chartRangeMode = range;
  document.querySelectorAll("#rangeFilterGroup .filter-pill-btn").forEach(b => b.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");
  renderSchoolCharts(getApprovedSchoolRows());
}

function buildTimeSeriesData(schoolRows) {
  const activeYear = Number(adminDb?.yearConfig?.activeYear || new Date().getFullYear());
  const allTotals = schoolRows.reduce((acc, r) => {
    acc.male += r.maleMembers;
    acc.female += r.femaleMembers;
    acc.total += r.total;
    return acc;
  }, { male: 0, female: 0, total: 0 });

  if (chartRangeMode === "1y") {
    const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
    const labels = months.map(m => `${m} ${activeYear}`);
    return {
      rangeLabel: `1 Tahun (12 Bulan - ${activeYear})`,
      labels,
      maleSeries: labels.map(() => allTotals.male),
      femaleSeries: labels.map(() => allTotals.female),
      totalSeries: labels.map(() => allTotals.total)
    };
  }

  const yearMap = new Map();
  schoolRows.forEach(r => {
    const histList = Array.isArray(r.history) && r.history.length > 0
      ? r.history
      : [{ year: r.dataYear, maleMembers: r.maleMembers, femaleMembers: r.femaleMembers }];

    histList.forEach(h => {
      const yr = Number(h.year || r.dataYear || activeYear);
      const prev = yearMap.get(yr) || { male: 0, female: 0, total: 0 };
      const m = Number(h.maleMembers || 0);
      const f = Number(h.femaleMembers || 0);
      prev.male += m;
      prev.female += f;
      prev.total += (m + f);
      yearMap.set(yr, prev);
    });
  });

  if (!yearMap.has(activeYear)) {
    yearMap.set(activeYear, allTotals);
  }

  let sortedYears = Array.from(yearMap.keys()).sort((a, b) => a - b);
  if (chartRangeMode === "5y" && sortedYears.length > 5) {
    sortedYears = sortedYears.slice(-5);
  }

  return {
    rangeLabel: chartRangeMode === "5plus" ? "Rentang 5+ Tahun" : "Rentang 5 Tahun",
    labels: sortedYears.map(y => String(y)),
    maleSeries: sortedYears.map(y => yearMap.get(y)?.male || 0),
    femaleSeries: sortedYears.map(y => yearMap.get(y)?.female || 0),
    totalSeries: sortedYears.map(y => yearMap.get(y)?.total || 0)
  };
}

function renderSchoolCharts(schoolRows) {
  const lineCanvas = document.getElementById("schoolLineChart");
  const barCanvas = document.getElementById("schoolBarChart");
  const pieCanvas = document.getElementById("schoolPieChart");
  if (!lineCanvas || !barCanvas || !pieCanvas || typeof Chart === "undefined") return;

  if (schoolLineChartInstance) { schoolLineChartInstance.destroy(); schoolLineChartInstance = null; }
  if (schoolBarChartInstance) { schoolBarChartInstance.destroy(); schoolBarChartInstance = null; }
  if (schoolPieChartInstance) { schoolPieChartInstance.destroy(); schoolPieChartInstance = null; }

  const timeData = buildTimeSeriesData(schoolRows);

  const lineTitleEl = document.getElementById("lineChartTitle");
  const barTitleEl = document.getElementById("barChartTitle");
  const pieTitleEl = document.getElementById("pieChartTitle");

  const palette = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#4f46e5"];

  let lineDatasets = [];
  if (chartMetricMode === "overall") {
    if (lineTitleEl) lineTitleEl.textContent = `Grafik Garis Keseluruhan Total Siswa (${timeData.rangeLabel})`;
    lineDatasets = [{
      label: "Keseluruhan Total Siswa",
      data: timeData.totalSeries,
      borderColor: "#e11d48",
      backgroundColor: "rgba(225, 29, 72, 0.14)",
      tension: 0.3,
      fill: true
    }];
  } else if (chartMetricMode === "district") {
    if (lineTitleEl) lineTitleEl.textContent = `Grafik Garis Total Siswa Per Kecamatan (${timeData.rangeLabel})`;
    const districts = Array.isArray(typeof PONTIANAK_DISTRICTS !== "undefined" ? PONTIANAK_DISTRICTS : null)
      ? PONTIANAK_DISTRICTS
      : [];
    const distTotals = districts.map(d =>
      schoolRows.filter(r => r.districtId === d.id).reduce((sum, r) => sum + r.total, 0)
    );
    lineDatasets = [{
      label: "Total Siswa Per Kecamatan",
      data: distTotals,
      borderColor: "#2563eb",
      backgroundColor: "rgba(37, 99, 235, 0.14)",
      tension: 0.3,
      fill: true
    }];
    timeData.labels = districts.map(d => d.name);
  } else {
    if (lineTitleEl) lineTitleEl.textContent = `Grafik Garis Laki-Laki vs Perempuan (${timeData.rangeLabel})`;
    lineDatasets = [
      {
        label: "Laki-Laki",
        data: timeData.maleSeries,
        borderColor: "#2563eb",
        backgroundColor: "rgba(37, 99, 235, 0.12)",
        tension: 0.3
      },
      {
        label: "Perempuan",
        data: timeData.femaleSeries,
        borderColor: "#db2777",
        backgroundColor: "rgba(219, 39, 119, 0.12)",
        tension: 0.3
      }
    ];
  }

  schoolLineChartInstance = new Chart(lineCanvas.getContext("2d"), {
    type: "line",
    data: { labels: timeData.labels, datasets: lineDatasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "top" } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  });

  let catLabels = [];
  let barDatasets = [];
  let pieValues = [];

  if (chartMetricMode === "district") {
    const districts = Array.isArray(typeof PONTIANAK_DISTRICTS !== "undefined" ? PONTIANAK_DISTRICTS : null)
      ? PONTIANAK_DISTRICTS
      : [];
    catLabels = districts.map(d => d.name);
    pieValues = districts.map(d =>
      schoolRows.filter(r => r.districtId === d.id).reduce((sum, r) => sum + r.total, 0)
    );
    if (barTitleEl) barTitleEl.textContent = "Grafik Batang Jumlah Total Setiap Kecamatan";
    if (pieTitleEl) pieTitleEl.textContent = "Grafik Lingkaran Porsi Setiap Kecamatan";
    barDatasets = [{
      label: "Total Siswa Kecamatan",
      data: pieValues,
      backgroundColor: "#2563eb",
      borderRadius: 6
    }];
  } else if (chartMetricMode === "overall") {
    catLabels = schoolRows.map(r => r.schoolName);
    pieValues = schoolRows.map(r => r.total);
    if (barTitleEl) barTitleEl.textContent = "Grafik Batang Keseluruhan Total Per Sekolah";
    if (pieTitleEl) pieTitleEl.textContent = "Grafik Lingkaran Keseluruhan Total Per Sekolah";
    barDatasets = [{
      label: "Total Siswa Sekolah",
      data: pieValues,
      backgroundColor: "#e11d48",
      borderRadius: 6
    }];
  } else {
    catLabels = schoolRows.map(r => r.schoolName);
    pieValues = schoolRows.map(r => r.total);
    if (barTitleEl) barTitleEl.textContent = "Grafik Batang Laki-Laki vs Perempuan Per Sekolah";
    if (pieTitleEl) pieTitleEl.textContent = "Grafik Lingkaran Distribusi Siswa Per Sekolah";
    barDatasets = [
      {
        label: "Laki-Laki",
        data: schoolRows.map(r => r.maleMembers),
        backgroundColor: "#2563eb",
        borderRadius: 6
      },
      {
        label: "Perempuan",
        data: schoolRows.map(r => r.femaleMembers),
        backgroundColor: "#db2777",
        borderRadius: 6
      }
    ];
  }

  schoolBarChartInstance = new Chart(barCanvas.getContext("2d"), {
    type: "bar",
    data: { labels: catLabels, datasets: barDatasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "top" } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  });

  schoolPieChartInstance = new Chart(pieCanvas.getContext("2d"), {
    type: "pie",
    data: {
      labels: catLabels,
      datasets: [{
        data: pieValues,
        backgroundColor: catLabels.map((_, i) => palette[i % palette.length]),
        borderColor: "#ffffff",
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "right" } }
    }
  });
}

function renderCompactSchoolRecap(schoolRows) {
  const container = document.getElementById("schoolRecapAccordionList");
  if (!container) return;

  if (!schoolRows.length) {
    container.innerHTML = `<p style="color:#64748b; font-size:13px;">Belum ada data sekolah dari fasilitator yang disetujui.</p>`;
    return;
  }

  container.innerHTML = schoolRows.map((row, index) => {
    const safeKey = encodeURIComponent(`${row.key}__${index}`);
    const checkKey = `${safeKey}__check`;
    const prevKey = `${safeKey}__prev`;
    const isCheckOpen = expandedSchoolKeys.has(checkKey);
    const isPrevOpen = expandedSchoolKeys.has(prevKey);

    const activeYear = Number(adminDb?.yearConfig?.activeYear || new Date().getFullYear());
    const pastHistory = (row.history || []).filter(h => Number(h.year) < activeYear);

    const asstHtml = row.assistants.length
      ? row.assistants.map(a => `${escapeHtml(a.name)} (${escapeHtml(a.pmiRole || "TSR")} • ${escapeHtml(formatAssistantSchoolStatus(a))}${a.phone ? ` • ${escapeHtml(a.phone)}` : ""})`).join(", ")
      : "Tidak ada asisten";

    return `
      <div class="school-compact-row">
        <div class="school-compact-title">
          <i class="ri-school-line" style="color:#e11d48; margin-right:6px;"></i>
          ${escapeHtml(row.schoolName)}
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline" style="padding:6px 12px; font-size:12px;" onclick="toggleSchoolDrawer('${checkKey}')">
            <i class="ri-eye-line"></i> ${isCheckOpen ? "Tutup Cek" : "Cek"}
          </button>
          <button type="button" class="btn btn-outline" style="padding:6px 12px; font-size:12px;" onclick="toggleSchoolDrawer('${prevKey}')">
            <i class="ri-history-line"></i> ${isPrevOpen ? "Tutup Tahun Lalu" : "Tahun Lalu"}
          </button>
        </div>
      </div>

      ${isCheckOpen ? `
        <div class="school-detail-drawer">
          <div class="school-detail-grid">
            <div class="school-detail-box"><small>Nama Sekolah</small><strong>${escapeHtml(row.schoolName)}</strong></div>
            <div class="school-detail-box"><small>Kecamatan</small><strong>${escapeHtml(row.districtName)}</strong></div>
            <div class="school-detail-box"><small>Nama Ketua</small><strong>${escapeHtml(row.leaderName)}</strong></div>
            <div class="school-detail-box"><small>Tahun Data</small><strong>${row.dataYear}</strong></div>
            <div class="school-detail-box"><small>Laki-Laki</small><strong style="color:#2563eb;">${row.maleMembers}</strong></div>
            <div class="school-detail-box"><small>Perempuan</small><strong style="color:#db2777;">${row.femaleMembers}</strong></div>
            <div class="school-detail-box"><small>Total Siswa</small><strong>${row.total}</strong></div>
            <div class="school-detail-box"><small>Fasilitator</small><strong>${escapeHtml(row.facilitatorName)}</strong></div>
            <div class="school-detail-box"><small>Asisten Fasil (${row.assistantCount})</small><strong>${asstHtml}</strong></div>
          </div>
          <div style="font-size:12px; color:#475569;">
            Pembina: <strong>${escapeHtml(row.advisorName)}</strong> • Email Sekolah: <strong>${escapeHtml(row.schoolEmail)}</strong>
          </div>
        </div>
      ` : ""}

      ${isPrevOpen ? `
        <div class="school-detail-drawer">
          <strong style="display:block; margin-bottom:8px;">Riwayat Tahun Lalu — ${escapeHtml(row.schoolName)}</strong>
          ${pastHistory.length ? `
            <div class="school-detail-grid">
              ${pastHistory.map(h => {
                const m = Number(h.maleMembers || 0);
                const f = Number(h.femaleMembers || 0);
                return `
                  <div class="school-detail-box">
                    <small>Tahun ${escapeHtml(String(h.year))}</small>
                    <strong>Total ${m + f} siswa</strong>
                    <div style="font-size:11.5px; color:#475569; margin-top:2px;">L: ${m} • P: ${f}</div>
                  </div>
                `;
              }).join("")}
            </div>
          ` : `<p style="color:#64748b; margin:0;">Belum ada data tahun lalu sebelum tahun aktif (${activeYear}).</p>`}
        </div>
      ` : ""}
    `;
  }).join("");
}

function toggleSchoolDrawer(key) {
  if (expandedSchoolKeys.has(key)) expandedSchoolKeys.delete(key);
  else expandedSchoolKeys.add(key);
  renderCompactSchoolRecap(getApprovedSchoolRows());
}

function renderFacilitatorsTab() {
  const list = adminDb?.facilitators || [];
  const pending = list.filter(f => f.status !== "approved");
  const approved = list.filter(f => f.status === "approved");

  const badge = document.getElementById("pendingCountBadge");
  if (badge) badge.textContent = pending.length;

  const pendingBody = document.getElementById("pendingTableBody");
  if (pendingBody) {
    if (!pending.length) {
      pendingBody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b;">Tidak ada pendaftar pending.</td></tr>`;
    } else {
      pendingBody.innerHTML = pending.map(f => `
        <tr>
          <td>
            <div style="display:flex; align-items:center; gap:10px;">
              <img src="${escapeHtml(resolveFacilitatorPhotoUrl(f.photo || f.photoUrl, f.name))}" alt="" style="width:36px; height:36px; border-radius:50%; object-fit:cover;">
              <div><strong>${escapeHtml(f.name)}</strong><br><small>${escapeHtml(f.pmiRole || "")}</small></div>
            </div>
          </td>
          <td>${escapeHtml(f.email)}<br><small>${escapeHtml(f.phone)}</small></td>
          <td>${f.gender === "P" ? "Perempuan" : "Laki-Laki"}</td>
          <td><span style="padding:3px 8px; border-radius:99px; background:#fef3c7; color:#92400e; font-size:11px; font-weight:700;">Pending</span></td>
          <td style="display:flex; gap:6px; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px;" onclick="openFacilitatorDetailModal(decodeURIComponent('${encodeURIComponent(String(f.id || ""))}'))">Cek</button>
            <button type="button" class="btn btn-primary" style="padding:6px 10px; font-size:12px;" onclick="setFacilitatorStatus(decodeURIComponent('${encodeURIComponent(String(f.id || ""))}'), 'approved')">Setujui</button>
            <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px;" onclick="removeFacilitator(decodeURIComponent('${encodeURIComponent(String(f.id || ""))}'))">Hapus</button>
          </td>
        </tr>
      `).join("");
    }
  }

  const approvedBody = document.getElementById("approvedTableBody");
  if (approvedBody) {
    if (!approved.length) {
      approvedBody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#64748b;">Belum ada fasilitator aktif.</td></tr>`;
    } else {
      approvedBody.innerHTML = approved.map(f => {
        const schools = f.managedSchools || [];
        const totalL = schools.reduce((s, x) => s + Number(x.maleMembers || 0), 0);
        const totalP = schools.reduce((s, x) => s + Number(x.femaleMembers || 0), 0);
        const totalAsst = schools.reduce((s, x) => s + Number(x.assistantCount || (x.assistants ? x.assistants.length : 0)), 0);
        const schoolNames = schools.map(x => `${escapeHtml(x.schoolName)} (${escapeHtml(x.districtName)})`).join(", ") || "-";

        return `
          <tr>
            <td>
              <div style="display:flex; align-items:center; gap:10px;">
                <img src="${escapeHtml(resolveFacilitatorPhotoUrl(f.photo || f.photoUrl, f.name))}" alt="" style="width:36px; height:36px; border-radius:50%; object-fit:cover;">
                <div><strong>${escapeHtml(f.name)}</strong><br><small>${escapeHtml(f.phone)}</small></div>
              </div>
            </td>
            <td>${schoolNames}</td>
            <td><strong>${totalL + totalP}</strong></td>
            <td>${totalL} / ${totalP}</td>
            <td>${totalAsst}</td>
            <td style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" style="padding:6px 10px; font-size:12px;" onclick="openFacilitatorDetailModal(decodeURIComponent('${encodeURIComponent(String(f.id || ""))}'))">Cek</button>
              <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px;" onclick="removeFacilitator(decodeURIComponent('${encodeURIComponent(String(f.id || ""))}'))">Hapus</button>
            </td>
          </tr>
        `;
      }).join("");
    }
  }
}

function openFacilitatorDetailModal(fasilId) {
  const f = (adminDb?.facilitators || []).find(item => String(item.id) === String(fasilId));
  let modal = document.getElementById("fasilDetailModal");

  if (!modal) {
    modal = document.createElement("div");
    modal.id = "fasilDetailModal";
    modal.style.cssText = "display:none; position:fixed; inset:0; background:rgba(15,23,42,0.6); z-index:99999; align-items:center; justify-content:center; padding:16px;";
    modal.innerHTML = `
      <div style="background:#ffffff; border-radius:16px; max-width:720px; width:100%; max-height:86vh; overflow-y:auto; padding:22px; position:relative; border:1px solid #e2e8f0; box-shadow:0 20px 50px rgba(15,23,42,0.25);">
        <button type="button" onclick="closeFasilDetailModal()" style="position:absolute; top:14px; right:14px; border:1px solid #cbd5e1; background:#f8fafc; color:#0f172a; border-radius:8px; width:34px; height:34px; cursor:pointer; font-weight:800; font-size:14px;">✕</button>
        <div id="fasilDetailModalBody"></div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  const body = document.getElementById("fasilDetailModalBody");
  if (!f || !body) return;

  const schools = Array.isArray(f.managedSchools) ? f.managedSchools : [];
  const schoolsHtml = schools.length
    ? schools.map((s, idx) => {
        const l = Number(s.maleMembers || 0);
        const p = Number(s.femaleMembers || 0);
        const asstList = Array.isArray(s.assistants) ? s.assistants : [];
        const asstItemsHtml = renderAssistantListHtml(asstList);

        return `
          <div style="border:1px solid #e2e8f0; border-radius:12px; padding:12px; background:#f8fafc; margin-bottom:10px;">
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px;">
              <strong>#${idx + 1} ${escapeHtml(s.schoolName || "-")}</strong>
              <span style="font-size:12px; font-weight:700; color:#e11d48;">Tahun ${escapeHtml(String(s.dataYear || "-"))}</span>
            </div>
            <div style="font-size:12.5px; color:#334155; margin-top:6px;">
              Kecamatan: <strong>${escapeHtml(s.districtName || "-")}</strong> •
              Ketua: <strong>${escapeHtml(String(s.leaderName || s.chairmanName || "-").toUpperCase())}</strong> •
              Pembina: <strong>${escapeHtml(s.advisorName || "-")}</strong>
            </div>
            <div style="font-size:12.5px; color:#334155; margin-top:4px;">
              Email Sekolah: <strong>${escapeHtml(s.schoolEmail || "-")}</strong> •
              Anggota / Siswa: <strong>${l + p}</strong> (L: ${l} / P: ${p})
            </div>
            <div style="margin-top:8px;">
              <strong style="font-size:12.5px;">Asisten Fasilitator (${asstList.length}):</strong>
              ${asstItemsHtml}
            </div>
          </div>
        `;
      }).join("")
    : `<p style="color:#64748b; font-size:13px;">Belum ada sekolah yang dipegang fasilitator ini.</p>`;

  body.innerHTML = `
    <div style="display:flex; align-items:center; gap:12px; margin-bottom:14px;">
      <img src="${escapeHtml(resolveFacilitatorPhotoUrl(f.photo || f.photoUrl, f.name))}" alt="" style="width:52px; height:52px; border-radius:50%; object-fit:cover; border:2px solid #e11d48;">
      <div>
        <h3 style="margin:0;">${escapeHtml(f.name || "-")}</h3>
        <div style="font-size:12.5px; color:#64748b;">Peran: <strong>${escapeHtml(f.pmiRole || "TSR")}</strong> • Status: <strong>${escapeHtml(f.status || "-")}</strong></div>
      </div>
    </div>

    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px; margin-bottom:16px; font-size:13px;">
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Email Fasilitator</small>
        <strong>${escapeHtml(f.email || "-")}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Nomor WA / HP</small>
        <strong>${escapeHtml(f.phone || "-")}</strong>
      </div>
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px;">
        <small style="display:block; color:#64748b; font-size:11px;">Jenis Kelamin</small>
        <strong>${f.gender === "P" ? "Perempuan" : "Laki-Laki"}</strong>
      </div>
    </div>

    <h4 style="margin-bottom:10px;">Sekolah & Anggota yang Dipegang (${schools.length})</h4>
    ${schoolsHtml}
  `;

  modal.style.display = "flex";
}

function closeFasilDetailModal() {
  const modal = document.getElementById("fasilDetailModal");
  if (modal) modal.style.display = "none";
}

async function setFacilitatorStatus(fasilId, status) {
  const target = (adminDb.facilitators || []).find(f => String(f.id) === String(fasilId));
  if (!target) return;
  target.status = status;
  const res = await ApiService.saveFacilitator(target, adminDb, false);
  adminDb = res.db;
  renderAllAdminViews();
}

async function removeFacilitator(fasilId) {
  if (!confirm("Hapus data fasilitator ini?")) return;
  clearLegacyAdminLocalKeys();
  const res = await ApiService.deleteFacilitator(fasilId, adminDb);
  adminDb = res.db;
  renderAllAdminViews();
}

function renderMapTab() {
  const mapEl = document.getElementById("adminPontianakMap");
  const tbody = document.getElementById("adminMapSchoolsBody");
  const schoolRows = getApprovedSchoolRows();

  renderAdminRegionSchools(schoolRows, "adminRegionSchoolList");

  if (tbody) {
    tbody.innerHTML = schoolRows.length
      ? schoolRows.map((r, idx) => `
          <tr>
            <td><strong>${escapeHtml(r.schoolName)}</strong><br><small>${escapeHtml(r.districtName)} • Thn ${r.dataYear}</small></td>
            <td>${escapeHtml(r.districtName)}</td>
            <td>
              <div style="display:flex; align-items:center; gap:8px;">
                <img src="${escapeHtml(r.facilitatorPhoto)}" alt="${escapeHtml(r.facilitatorName)}" style="width:32px; height:32px; border-radius:50%; object-fit:cover; flex-shrink:0;">
                <div><strong>${escapeHtml(r.facilitatorName)}</strong><br><small>${escapeHtml(r.facilitatorPhone)}</small></div>
              </div>
            </td>
            <td><strong>${escapeHtml(r.advisorName)}</strong><br><small>${escapeHtml(r.advisorPhone)}</small></td>
            <td><strong>${escapeHtml(r.leaderName)}</strong></td>
            <td>${r.maleMembers} L / ${r.femaleMembers} P</td>
            <td>
              <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="openAdminSchoolDetailModal(${idx})">Detail</button>
            </td>
          </tr>
        `).join("")
      : `<tr><td colspan="7" style="text-align:center; color:#64748b;">Belum ada titik sekolah terdaftar.</td></tr>`;
  }

  if (!mapEl || typeof L === "undefined") return;

  if (!mapEl.style.minHeight) {
    mapEl.style.minHeight = "380px";
  }

  if (!adminMap) {
    adminMap = L.map("adminPontianakMap", { center: [-0.0263, 109.3250], zoom: 12 });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap"
    }).addTo(adminMap);
  }

  adminMapMarkers.forEach(m => adminMap.removeLayer(m));
  adminMapMarkers = [];

  (adminDb?.facilitators || []).filter(f => f.status === "approved").forEach(f => {
    (f.managedSchools || []).forEach(s => {
      if (!s.schoolName) return;
      const coords = resolveAdminSchoolCoords(s);
      if (!coords) return;
      const marker = L.marker([coords.lat, coords.lng])
        .addTo(adminMap)
        .bindPopup(`<strong>${escapeHtml(s.schoolName)}</strong><br>${escapeHtml(s.districtName)}<br><small>Koordinat: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)} (${coords.source})</small><br>Fasil: ${escapeHtml(f.name)} (${escapeHtml(f.phone || "-")})<br>Ketua: ${escapeHtml(String(s.leaderName || s.chairmanName || "-").toUpperCase())}`);
      adminMapMarkers.push(marker);
    });
  });

  adminMap.invalidateSize();
}

function renderMasterSchoolTab() {
  const list = adminDb?.masterSchools || [];
  const badge = document.getElementById("msTotalBadge");
  if (badge) badge.textContent = `${list.length} Sekolah`;

  const navEl = document.getElementById("msDistrictNav");
  const districts = Array.isArray(typeof PONTIANAK_DISTRICTS !== "undefined" ? PONTIANAK_DISTRICTS : null)
    ? PONTIANAK_DISTRICTS
    : [];

  if (navEl) {
    const pills = [
      `<button type="button" class="filter-pill-btn ${activeMasterDistrict === "all" ? "active" : ""}" onclick="selectMasterDistrict('all')">Semua (${list.length})</button>`,
      ...districts.map(d => {
        const cnt = list.filter(x => x.districtId === d.id).length;
        return `<button type="button" class="filter-pill-btn ${activeMasterDistrict === d.id ? "active" : ""}" onclick="selectMasterDistrict('${d.id}')">${escapeHtml(d.name)} (${cnt})</button>`;
      })
    ];
    navEl.innerHTML = pills.join("");
  }

  const filtered = activeMasterDistrict === "all"
    ? list
    : list.filter(x => x.districtId === activeMasterDistrict);

  const tbody = document.getElementById("masterSchoolTableBody");
  if (!tbody) return;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b;">Belum ada data master sekolah.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(ms => {
    const lat = parseCoordNumber(ms.lat);
    const lng = parseCoordNumber(ms.lng);
    const latStr = lat !== null ? lat.toFixed(6) : String(ms.lat ?? "");
    const lngStr = lng !== null ? lng.toFixed(6) : String(ms.lng ?? "");
    return `
      <tr>
        <td><strong>${escapeHtml(ms.schoolName)}</strong></td>
        <td>${escapeHtml(ms.districtName)}</td>
        <td>${escapeHtml(ms.address || "-")}</td>
        <td>
          <small>${escapeHtml(latStr)}, ${escapeHtml(lngStr)}</small><br>
          <a href="https://www.google.com/maps?q=${encodeURIComponent(latStr)},${encodeURIComponent(lngStr)}" target="_blank" style="font-size:12px;">Buka Maps</a>
        </td>
        <td style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="editMasterSchool('${escapeAttr(ms.id)}')">Edit</button>
          <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="deleteMasterSchoolItem('${escapeAttr(ms.id)}')">Hapus</button>
        </td>
      </tr>
    `;
  }).join("");
}

function selectMasterDistrict(distId) {
  activeMasterDistrict = distId;
  renderMasterSchoolTab();
}

function editMasterSchool(id) {
  const ms = (adminDb?.masterSchools || []).find(x => x.id === id);
  if (!ms) return;
  const lat = parseCoordNumber(ms.lat);
  const lng = parseCoordNumber(ms.lng);
  document.getElementById("msEditId").value = ms.id;
  document.getElementById("msDistrict").value = ms.districtId;
  document.getElementById("msName").value = ms.schoolName;
  document.getElementById("msAddress").value = ms.address || "";
  document.getElementById("msLat").value = lat !== null ? lat : (ms.lat ?? "");
  document.getElementById("msLng").value = lng !== null ? lng : (ms.lng ?? "");
  document.getElementById("btnCancelEditMaster").style.display = "inline-flex";
}

function resetMasterSchoolForm() {
  document.getElementById("msEditId").value = "";
  document.getElementById("masterSchoolForm")?.reset();
  const cancelBtn = document.getElementById("btnCancelEditMaster");
  if (cancelBtn) cancelBtn.style.display = "none";
}

async function deleteMasterSchoolItem(id) {
  if (!confirm("Hapus sekolah ini dari master data?")) return;
  const res = await ApiService.deleteMasterSchool(id, adminDb);
  adminDb = res.db;
  renderMasterSchoolTab();
}

function renderBooksTab() {
  const books = adminDb?.books || [];
  const tbody = document.getElementById("adminBooksTable");
  if (!tbody) return;

  if (!books.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b;">Belum ada buku tersimpan.</td></tr>`;
    return;
  }

  tbody.innerHTML = books.map(b => `
    <tr>
      <td><strong>${escapeHtml(b.title)}</strong></td>
      <td>${escapeHtml(b.category)}</td>
      <td>${escapeHtml(b.level)}</td>
      <td><a href="${escapeAttr(b.url)}" target="_blank">Buka Tautan</a></td>
      <td>
        <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="deleteBookItem('${escapeAttr(b.id)}')">Hapus</button>
      </td>
    </tr>
  `).join("");
}

async function deleteBookItem(id) {
  if (!confirm("Hapus buku ini?")) return;
  const res = await ApiService.deleteBook(id, adminDb);
  adminDb = res.db;
  renderBooksTab();
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(str = "") {
  return String(str).replace(/'/g, "\\'");
}

function resolveFacilitatorPhotoUrl(rawUrl, fallbackName = "Fasilitator") {
  const clean = String(rawUrl || "").trim();
  const fallback = `https://ui-avatars.com/api/?name=${encodeURIComponent(fallbackName)}&background=e11d48&color=fff&size=200`;
  if (!clean) return fallback;

  const viewMatch = clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (clean.includes("drive.google.com/uc") && viewMatch) {
    return `https://drive.google.com/thumbnail?id=${viewMatch[1]}&sz=w400`;
  }
  const fileMatch = clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) {
    return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w400`;
  }
  return clean;
}