const PONTIANAK_DISTRICTS = [
  {
    id: "pontianak-kota",
    name: "Pontianak Kota",
    lat: -0.0263,
    lng: 109.3250,
    color: "#e11d48"
  },
  {
    id: "pontianak-utara",
    name: "Pontianak Utara",
    lat: 0.0155,
    lng: 109.3420,
    color: "#2563eb"
  },
  {
    id: "pontianak-selatan",
    name: "Pontianak Selatan",
    lat: -0.0520,
    lng: 109.3410,
    color: "#16a34a"
  },
  {
    id: "pontianak-timur",
    name: "Pontianak Timur",
    lat: -0.0310,
    lng: 109.3650,
    color: "#d97706"
  },
  {
    id: "pontianak-barat",
    name: "Pontianak Barat",
    lat: -0.0180,
    lng: 109.2980,
    color: "#7c3aed"
  },
  {
    id: "pontianak-tenggara",
    name: "Pontianak Tenggara",
    lat: -0.0680,
    lng: 109.3620,
    color: "#0891b2"
  }
];

// Isi koordinat & link MASING-MASING SEKOLAH di sini (kunci = Nama Sekolah persis/mirip)
const PONTIANAK_SCHOOL_DETAILS = {
  "SMP Negeri 1 Pontianak": {
    districtId: "pontianak-kota",
    lat: -0.0262,
    lng: 109.332,
    mapsUrl: "", // kosongkan jika ingin otomatis https://www.google.com/maps?q=lat,lng
    socialUrl: "" // opsional: link IG/FB/sosmed sekolah
  },
  "SMP Negeri 2 Pontianak": {
    districtId: "pontianak-kota",
    lat: -0.029500,
    lng: 109.328100,
    mapsUrl: "",
    socialUrl: ""
  },
  "SMP Negeri 7 Pontianak": {
    districtId: "pontianak-kota",
    lat: -0.024500,
    lng: 109.331200,
    mapsUrl: "",
    socialUrl: ""
  },
  "SMA Negeri 1 Pontianak": {
    districtId: "pontianak-kota",
    lat: -0.019200,
    lng: 109.335600,
    mapsUrl: "",
    socialUrl: ""
  },
  "SMA Negeri 3 Pontianak": {
    districtId: "pontianak-kota",
    lat: -0.031400,
    lng: 109.321900,
    mapsUrl: "",
    socialUrl: ""
  }
  // Tambahkan sekolah lainnya satu per satu dengan koordinat (lat, lng) masing-masing
};

const PONTIANAK_SCHOOL_SUGGESTIONS = {
  "pontianak-kota": [
    "SMP Negeri 1 Pontianak",
    "SMP Negeri 2 Pontianak",
    "SMP Negeri 7 Pontianak",
    "SMA Negeri 1 Pontianak",
    "SMA Negeri 3 Pontianak"
  ],
  "pontianak-utara": [
    "SMP Negeri 4 Pontianak",
    "SMP Negeri 8 Pontianak",
    "SMA Negeri 5 Pontianak",
    "SMK Negeri 2 Pontianak"
  ],
  "pontianak-selatan": [
    "SMP Negeri 3 Pontianak",
    "SMP Negeri 10 Pontianak",
    "SMA Negeri 2 Pontianak",
    "SMK Negeri 1 Pontianak"
  ],
  "pontianak-timur": [
    "SMP Negeri 5 Pontianak",
    "SMP Negeri 11 Pontianak",
    "SMA Negeri 6 Pontianak",
    "SMK Negeri 4 Pontianak"
  ],
  "pontianak-barat": [
    "SMP Negeri 6 Pontianak",
    "SMP Negeri 9 Pontianak",
    "SMA Negeri 4 Pontianak",
    "SMK Negeri 3 Pontianak"
  ],
  "pontianak-tenggara": [
    "SMP Negeri 12 Pontianak",
    "SMP Negeri 14 Pontianak",
    "SMA Negeri 7 Pontianak",
    "SMK Negeri 5 Pontianak"
  ]
};

const INITIAL_DB = {
  facilitators: [],
  books: []
};