const SHEET_NAMES = {
  FACILITATORS: "Facilitators",
  MANAGED_SCHOOLS: "SekolahBinaan",
  ASSISTANTS: "AsistenFasilitator",
  ISSUE_REPORTS: "LaporanMasalah",
  BOOKS: "Books",
  MASTER_SCHOOLS: "MasterSchools",
  SETTINGS: "Settings"
};

const FACILITATOR_HEADERS = [
  "id", "name", "email", "gender", "phone", "status", "pmiRole", "photoUrl", "updatedAt", "jsonData"
];

const MANAGED_SCHOOL_HEADERS = [
  "schoolRecordId", "facilitatorId", "facilitatorName", "districtId", "districtName",
  "schoolName", "address", "schoolEmail", "schoolSocialUrl", "leaderName",
  "advisorName", "advisorPhone", "dataYear", "maleMembers", "femaleMembers",
  "totalMembers", "assistantCount", "updatedAt", "jsonData"
];

const ASSISTANT_HEADERS = [
  "assistantId", "facilitatorId", "facilitatorName", "schoolName", "districtName",
  "dataYear", "assistantName", "pmiRole", "gender", "phone",
  "terdataDiSekolah", "updatedAt", "jsonData"
];

const ISSUE_REPORT_HEADERS = [
  "id", "createdAt", "reporterName", "reporterEmail", "reporterPhone",
  "category", "title", "description", "pageUrl", "status", "updatedAt", "jsonData"
];

const BOOK_HEADERS = [
  "id", "title", "category", "level", "url", "jsonData"
];

const MASTER_SCHOOL_HEADERS = [
  "id", "districtId", "districtName", "schoolName", "address", "pembinaName", "pembinaPhone", "lat", "lng", "jsonData"
];

const PHOTO_FOLDER_NAME = "PMR_Pontianak_Facilitator_Photos";

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateSheet(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (headers && headers.length > 0) {
    const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    const isEmpty = firstRow.every(cell => cell === "" || cell === null);
    if (isEmpty) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
    }
  }
  return sheet;
}

function normalizeStatus(rawStatus) {
  const s = String(rawStatus || "").trim().toLowerCase();
  if (["approved", "disetujui", "active", "aktif", "verified"].includes(s)) {
    return "approved";
  }
  if (["rejected", "ditolak"].includes(s)) {
    return "rejected";
  }
  return "pending";
}

function getOrCreatePhotoFolder() {
  const folders = DriveApp.getFoldersByName(PHOTO_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(PHOTO_FOLDER_NAME);
}

function savePhotoDataUrlToDrive(dataUrl, fileName) {
  const str = String(dataUrl || "").trim();
  if (!str.startsWith("data:image/")) return str;

  const parts = str.split(",");
  if (parts.length < 2) return str;
  const mimeMatch = parts[0].match(/data:(.*?);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const bytes = Utilities.base64Decode(parts[1]);
  const ext = (mimeType.split("/")[1] || "jpg").replace("jpeg", "jpg");
  const safeName = fileName || `fasil_${Date.now()}.${ext}`;

  const blob = Utilities.newBlob(bytes, mimeType, safeName);
  const folder = getOrCreatePhotoFolder();
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return `https://drive.google.com/thumbnail?id=${file.getId()}&sz=w400`;
}

function getDefaultYearConfig() {
  const yr = new Date().getFullYear();
  return {
    activeYear: yr,
    openedYear: yr,
    lockedYear: yr,
    status: "open"
  };
}

function readYearConfig() {
  const sheet = getOrCreateSheet(SHEET_NAMES.SETTINGS, ["key", "valueJson", "updatedAt"]);
  const values = sheet.getDataRange().getValues();
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]).trim() === "yearConfig" && values[i][1]) {
      try {
        const parsed = JSON.parse(values[i][1]);
        const yr = Number(parsed.activeYear || parsed.openedYear || parsed.lockedYear) || new Date().getFullYear();
        return {
          activeYear: yr,
          openedYear: yr,
          lockedYear: yr,
          status: parsed.status === "closed" ? "closed" : "open",
          updatedAt: parsed.updatedAt || values[i][2] || ""
        };
      } catch (err) {}
    }
  }
  return getDefaultYearConfig();
}

function writeYearConfig(cfg) {
  const sheet = getOrCreateSheet(SHEET_NAMES.SETTINGS, ["key", "valueJson", "updatedAt"]);
  const yr = Number(cfg?.activeYear || cfg?.openedYear || cfg?.lockedYear) || new Date().getFullYear();
  const normalized = {
    activeYear: yr,
    openedYear: yr,
    lockedYear: yr,
    status: cfg?.status === "closed" ? "closed" : "open",
    updatedAt: new Date().toISOString()
  };

  const values = sheet.getDataRange().getValues();
  let targetRow = -1;
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][0]).trim() === "yearConfig") {
      targetRow = i + 1;
      break;
    }
  }

  const rowData = ["yearConfig", JSON.stringify(normalized), normalized.updatedAt];
  if (targetRow > 0) {
    sheet.getRange(targetRow, 1, 1, 3).setValues([rowData]);
  } else {
    sheet.appendRow(rowData);
  }
  return normalized;
}

function readJsonRecords(sheetName, headers) {
  const sheet = getOrCreateSheet(sheetName, headers);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  const rows = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const records = [];

  rows.forEach(row => {
    let baseObj = null;
    const rawJson = row[headers.length - 1];
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson);
        if (parsed && typeof parsed === "object") {
          baseObj = Object.assign({}, parsed);
        }
      } catch (err) {}
    }

    if (!baseObj && row[0] !== "" && row[0] !== null) {
      baseObj = {};
      headers.forEach((h, idx) => {
        if (h !== "jsonData") baseObj[h] = row[idx];
      });
    }

    if (baseObj) {
      headers.forEach((h, idx) => {
        if (h !== "jsonData" && row[idx] !== "" && row[idx] !== null && row[idx] !== undefined) {
          if (h === "status" || !baseObj[h]) {
            baseObj[h] = row[idx];
          }
        }
      });
      records.push(baseObj);
    }
  });

  return records;
}

function upsertJsonRecord(sheetName, headers, idField, record) {
  const sheet = getOrCreateSheet(sheetName, headers);
  const recordId = String(record[idField] || "").trim();
  const lastRow = sheet.getLastRow();
  let foundRow = -1;

  if (lastRow > 1 && recordId) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === recordId) {
        foundRow = i + 2;
        break;
      }
    }
  }

  const nowIso = new Date().toISOString();
  const cleanRecord = Object.assign({}, record, { updatedAt: nowIso });
  if ("status" in cleanRecord && sheetName === SHEET_NAMES.FACILITATORS) {
    cleanRecord.status = normalizeStatus(cleanRecord.status);
  }

  const rowValues = headers.map(h => {
    if (h === "jsonData") return JSON.stringify(cleanRecord);
    if (h === "updatedAt") return nowIso;
    const val = cleanRecord[h];
    return typeof val === "object" && val !== null ? JSON.stringify(val) : (val ?? "");
  });

  if (foundRow > 0) {
    sheet.getRange(foundRow, 1, 1, headers.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }
}

function deleteRecordById(sheetName, headers, idField, targetId) {
  const sheet = getOrCreateSheet(sheetName, headers);
  const cleanId = String(targetId || "").trim();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1 || !cleanId) return;

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]).trim() === cleanId) {
      sheet.deleteRow(i + 2);
    }
  }
}

function deleteRowsByColumnValue(sheetName, headers, colIndex1Based, targetVal) {
  const sheet = getOrCreateSheet(sheetName, headers);
  const cleanVal = String(targetVal || "").trim();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1 || !cleanVal) return;

  const vals = sheet.getRange(2, colIndex1Based, lastRow - 1, 1).getValues();
  for (let i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0]).trim() === cleanVal) {
      sheet.deleteRow(i + 2);
    }
  }
}

function syncFacilitatorNormalizedSheets(fac) {
  const fasilId = String(fac.id || "").trim();
  if (!fasilId) return;

  deleteRowsByColumnValue(SHEET_NAMES.MANAGED_SCHOOLS, MANAGED_SCHOOL_HEADERS, 2, fasilId);
  deleteRowsByColumnValue(SHEET_NAMES.ASSISTANTS, ASSISTANT_HEADERS, 2, fasilId);

  const schoolsSheet = getOrCreateSheet(SHEET_NAMES.MANAGED_SCHOOLS, MANAGED_SCHOOL_HEADERS);
  const asstSheet = getOrCreateSheet(SHEET_NAMES.ASSISTANTS, ASSISTANT_HEADERS);
  const nowIso = new Date().toISOString();

  const schools = Array.isArray(fac.managedSchools) ? fac.managedSchools : [];
  schools.forEach((s, sIdx) => {
    if (!s || !String(s.schoolName || "").trim()) return;
    const male = Number(s.maleMembers || 0);
    const female = Number(s.femaleMembers || 0);
    const assistants = Array.isArray(s.assistants) ? s.assistants : [];
    const schoolRecordId = `${fasilId}_SCH_${sIdx + 1}`;

    const schoolObj = {
      schoolRecordId: schoolRecordId,
      facilitatorId: fasilId,
      facilitatorName: fac.name || "",
      districtId: s.districtId || "",
      districtName: s.districtName || "",
      schoolName: s.schoolName || "",
      address: s.address || "",
      schoolEmail: s.schoolEmail || "",
      schoolSocialUrl: s.schoolSocialUrl || "",
      leaderName: String(s.leaderName || s.chairmanName || "").toUpperCase(),
      advisorName: s.advisorName || "",
      advisorPhone: String(s.advisorPhone || ""),
      dataYear: Number(s.dataYear || new Date().getFullYear()),
      maleMembers: male,
      femaleMembers: female,
      totalMembers: male + female,
      assistantCount: assistants.length,
      updatedAt: nowIso
    };

    const schoolRow = MANAGED_SCHOOL_HEADERS.map(h =>
      h === "jsonData" ? JSON.stringify(schoolObj) : (schoolObj[h] ?? "")
    );
    schoolsSheet.appendRow(schoolRow);

    assistants.forEach((a, aIdx) => {
      if (!a || !String(a.name || "").trim()) return;
      const statusTerdata = a.terdataDiSekolah === "Tidak Terdata" || a.isRegisteredAtSchool === false
        ? "Tidak Terdata"
        : "Terdata";

      const asstObj = {
        assistantId: `${schoolRecordId}_AST_${aIdx + 1}`,
        facilitatorId: fasilId,
        facilitatorName: fac.name || "",
        schoolName: s.schoolName || "",
        districtName: s.districtName || "",
        dataYear: Number(s.dataYear || new Date().getFullYear()),
        assistantName: a.name || "",
        pmiRole: a.pmiRole || "TSR",
        gender: a.gender || "L",
        phone: String(a.phone || ""),
        terdataDiSekolah: statusTerdata,
        updatedAt: nowIso
      };

      const asstRow = ASSISTANT_HEADERS.map(h =>
        h === "jsonData" ? JSON.stringify(asstObj) : (asstObj[h] ?? "")
      );
      asstSheet.appendRow(asstRow);
    });
  });
}

function checkFacilitatorProfileComplete(fac) {
  if (!fac || typeof fac !== "object") {
    return {
      isComplete: false,
      missingFields: ["Data profil fasilitator belum ada"]
    };
  }

  const missingFields = [];
  const name = String(fac.name || "").trim();
  const email = String(fac.email || "").trim();
  const pmiRole = String(fac.pmiRole || "").trim();
  const photo = String(fac.photoUrl || fac.avatar || fac.photo || "").trim();

  if (!name) missingFields.push("Nama Lengkap");
  if (!email) missingFields.push("Email");
  if (!pmiRole) missingFields.push("Peran / Jabatan PMI");
  if (!photo) missingFields.push("Foto Profil");

  return {
    isComplete: missingFields.length === 0,
    missingFields
  };
}

function saveOrApproveFacilitator(payload, nextStatusOverride) {
  const fac = Object.assign({}, payload.facilitator || payload);
  if (!fac.id) {
    fac.id = "FSL-" + Date.now();
  }
  if (!fac.pmiRole) {
    fac.pmiRole = "TSR";
  }

  fac.status = normalizeStatus(nextStatusOverride || fac.status || "pending");

  if (fac.photoDataUrl && String(fac.photoDataUrl).startsWith("data:image/")) {
    fac.photoUrl = savePhotoDataUrlToDrive(fac.photoDataUrl, `fasil_${fac.id}_${Date.now()}.jpg`);
    fac.photo = fac.photoUrl;
    delete fac.photoDataUrl;
  } else if (fac.photo && String(fac.photo).startsWith("data:image/")) {
    fac.photoUrl = savePhotoDataUrlToDrive(fac.photo, `fasil_${fac.id}_${Date.now()}.jpg`);
    fac.photo = fac.photoUrl;
  } else if (!fac.photoUrl && fac.photo) {
    fac.photoUrl = fac.photo;
  }

  const check = checkFacilitatorProfileComplete(fac);
  fac.profileComplete = check.isComplete;
  fac.missingProfileFields = check.missingFields;
  fac.updatedAt = new Date().toISOString();

  upsertJsonRecord(
    SHEET_NAMES.FACILITATORS,
    FACILITATOR_HEADERS,
    "id",
    fac
  );

  syncFacilitatorNormalizedSheets(fac);
  return fac;
}

function getFullDatabase() {
  const facilitators = readJsonRecords(SHEET_NAMES.FACILITATORS, FACILITATOR_HEADERS).map(f => {
    const check = checkFacilitatorProfileComplete(f);
    const normalizedStatus = normalizeStatus(f.status);
    return Object.assign({}, f, {
      status: normalizedStatus,
      photoUrl: f.photoUrl || f.avatar || f.photo || "",
      photo: f.photo || f.photoUrl || f.avatar || "",
      profileComplete: check.isComplete,
      missingProfileFields: check.missingFields
    });
  });

  const books = readJsonRecords(SHEET_NAMES.BOOKS, BOOK_HEADERS);
  const issueReports = readJsonRecords(SHEET_NAMES.ISSUE_REPORTS, ISSUE_REPORT_HEADERS);

  const masterSchools = readJsonRecords(SHEET_NAMES.MASTER_SCHOOLS, MASTER_SCHOOL_HEADERS).map(ms => {
    return Object.assign({}, ms, {
      pembinaName: ms.pembinaName || ms.advisorName || ms.namaPembina || "",
      pembinaPhone: String(ms.pembinaPhone || ms.advisorPhone || ms.noPembina || "")
    });
  });

  const yearConfig = readYearConfig();

  getOrCreateSheet(SHEET_NAMES.MANAGED_SCHOOLS, MANAGED_SCHOOL_HEADERS);
  getOrCreateSheet(SHEET_NAMES.ASSISTANTS, ASSISTANT_HEADERS);
  getOrCreateSheet(SHEET_NAMES.ISSUE_REPORTS, ISSUE_REPORT_HEADERS);

  return {
    facilitators,
    books,
    masterSchools,
    issueReports,
    yearConfig,
    settings: { yearConfig }
  };
}

function doGet(e) {
  try {
    const db = getFullDatabase();
    return jsonResponse({
      ok: true,
      mode: "cloud",
      db: db,
      facilitators: db.facilitators,
      books: db.books,
      masterSchools: db.masterSchools,
      issueReports: db.issueReports,
      yearConfig: db.yearConfig
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err.message || String(err)
    });
  }
}

function doPost(e) {
  try {
    const rawBody = e?.postData?.contents || "{}";
    const body = JSON.parse(rawBody);
    const action = String(body.action || "").trim();
    let savedFacilitator = body.facilitator || null;

    if (action === "loginFacilitator") {
      const email = String(body.email || "").trim().toLowerCase();
      const id = String(body.id || "").trim();
      const db = getFullDatabase();
      const found = db.facilitators.find(f =>
        (id && String(f.id).trim() === id) ||
        (email && String(f.email || "").trim().toLowerCase() === email)
      );

      if (!found) {
        return jsonResponse({
          ok: false,
          code: "PROFILE_NOT_FOUND",
          error: "Peringatan: Profil fasilitator tidak ditemukan. Silakan isi profil dan foto profil terlebih dahulu sebelum masuk."
        });
      }

      const check = checkFacilitatorProfileComplete(found);
      if (!check.isComplete) {
        return jsonResponse({
          ok: false,
          code: "PROFILE_INCOMPLETE",
          missingFields: check.missingFields,
          facilitator: found,
          error: `Peringatan: Profil belum lengkap (${check.missingFields.join(", ")}). Aplikasi tidak dapat dijalankan sebelum profil dilengkapi.`
        });
      }

      return jsonResponse({
        ok: true,
        mode: "cloud",
        facilitator: found,
        db: db,
        yearConfig: db.yearConfig
      });
    }

    if (action === "approveFacilitator" || action === "setFacilitatorStatus") {
      const targetId = String(body.id || body.facilitatorId || body.facilitator?.id || "").trim();
      const existingList = readJsonRecords(SHEET_NAMES.FACILITATORS, FACILITATOR_HEADERS);
      const found = existingList.find(f => String(f.id).trim() === targetId);
      if (!found) {
        return jsonResponse({
          ok: false,
          error: "Akun fasilitator tidak ditemukan."
        });
      }
      const nextStatus = normalizeStatus(body.status || "approved");
      savedFacilitator = saveOrApproveFacilitator({ facilitator: found }, nextStatus);
    } else if (action === "saveFacilitator" && body.facilitator) {
      const fac = Object.assign({}, body.facilitator);
      const existingList = readJsonRecords(SHEET_NAMES.FACILITATORS, FACILITATOR_HEADERS);
      const existing = existingList.find(f => String(f.id).trim() === String(fac.id || "").trim());

      if (!body.status && !fac.status && existing && existing.status) {
        fac.status = normalizeStatus(existing.status);
      }

      if (fac.photoDataUrl && String(fac.photoDataUrl).startsWith("data:image/")) {
        fac.photoUrl = savePhotoDataUrlToDrive(fac.photoDataUrl, `fasil_${fac.id || Date.now()}.jpg`);
        fac.photo = fac.photoUrl;
        delete fac.photoDataUrl;
      } else if (!fac.photoUrl && existing && existing.photoUrl) {
        fac.photoUrl = existing.photoUrl;
        fac.photo = existing.photoUrl;
      }

      const check = checkFacilitatorProfileComplete(fac);
      if (!check.isComplete && body.requireCompleteProfile !== false) {
        return jsonResponse({
          ok: false,
          code: "PROFILE_INCOMPLETE",
          missingFields: check.missingFields,
          error: `Peringatan: Profil wajib diisi lengkap sebelum melanjutkan. Belum diisi: ${check.missingFields.join(", ")}.`
        });
      }

      savedFacilitator = saveOrApproveFacilitator({ facilitator: fac });
    } else if (action === "updateFacilitatorPhoto" && body.id) {
      const existingList = readJsonRecords(SHEET_NAMES.FACILITATORS, FACILITATOR_HEADERS);
      const target = existingList.find(f => String(f.id).trim() === String(body.id).trim());
      if (!target) {
        return jsonResponse({
          ok: false,
          code: "PROFILE_NOT_FOUND",
          error: "Peringatan: Akun fasilitator tidak ditemukan. Silakan isi profil terlebih dahulu."
        });
      }

      const newPhoto = body.photoDataUrl
        ? savePhotoDataUrlToDrive(body.photoDataUrl, body.fileName || `fasil_${target.id}.jpg`)
        : String(body.photoUrl || "").trim();

      target.photoUrl = newPhoto;
      target.photo = newPhoto;
      savedFacilitator = saveOrApproveFacilitator({ facilitator: target });
    } else if (action === "deleteFacilitator" && body.id) {
      deleteRecordById(SHEET_NAMES.FACILITATORS, FACILITATOR_HEADERS, "id", body.id);
      deleteRowsByColumnValue(SHEET_NAMES.MANAGED_SCHOOLS, MANAGED_SCHOOL_HEADERS, 2, body.id);
      deleteRowsByColumnValue(SHEET_NAMES.ASSISTANTS, ASSISTANT_HEADERS, 2, body.id);
    } else if ((action === "submitIssueReport" || action === "saveIssueReport") && (body.report || body.issueReport)) {
      const rawReport = body.report || body.issueReport;
      const nowIso = new Date().toISOString();
      const reportObj = {
        id: rawReport.id || "RPT-" + Date.now(),
        createdAt: rawReport.createdAt || nowIso,
        reporterName: String(rawReport.reporterName || "Anonim").trim(),
        reporterEmail: String(rawReport.reporterEmail || "-").trim(),
        reporterPhone: String(rawReport.reporterPhone || "-").trim(),
        category: String(rawReport.category || "Kendala Teknis").trim(),
        title: String(rawReport.title || "Laporan Masalah").trim(),
        description: String(rawReport.description || "").trim(),
        pageUrl: String(rawReport.pageUrl || "").trim(),
        status: String(rawReport.status || "Baru").trim(),
        updatedAt: nowIso
      };
      upsertJsonRecord(SHEET_NAMES.ISSUE_REPORTS, ISSUE_REPORT_HEADERS, "id", reportObj);
    } else if ((action === "addBook" || action === "saveBook") && body.book) {
      upsertJsonRecord(SHEET_NAMES.BOOKS, BOOK_HEADERS, "id", body.book);
    } else if (action === "deleteBook" && body.id) {
      deleteRecordById(SHEET_NAMES.BOOKS, BOOK_HEADERS, "id", body.id);
    } else if (action === "saveMasterSchool" && body.masterSchool) {
      const ms = Object.assign({}, body.masterSchool);
      if (!ms.address && ms.schoolAddress) ms.address = ms.schoolAddress;
      if (!ms.pembinaName && ms.advisorName) ms.pembinaName = ms.advisorName;
      if (!ms.pembinaPhone && ms.advisorPhone) ms.pembinaPhone = ms.advisorPhone;
      ms.pembinaPhone = String(ms.pembinaPhone || "").trim();

      upsertJsonRecord(SHEET_NAMES.MASTER_SCHOOLS, MASTER_SCHOOL_HEADERS, "id", ms);
    } else if (action === "deleteMasterSchool" && body.id) {
      deleteRecordById(SHEET_NAMES.MASTER_SCHOOLS, MASTER_SCHOOL_HEADERS, "id", body.id);
    } else if (action === "saveYearConfig" && body.yearConfig) {
      writeYearConfig(body.yearConfig);
    }

    const db = getFullDatabase();
    return jsonResponse({
      ok: true,
      mode: "cloud",
      db: db,
      facilitator: savedFacilitator,
      yearConfig: db.yearConfig
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err.message || String(err)
    });
  }
}