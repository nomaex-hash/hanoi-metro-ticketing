PRAGMA foreign_keys = ON;
CREATE TABLE nguoi_dung (
  ma_nd INTEGER PRIMARY KEY AUTOINCREMENT,
  ho_ten TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE CHECK (email LIKE '%_@_%._%'),
  ten_dang_nhap TEXT UNIQUE CHECK (ten_dang_nhap IS NULL OR length(ten_dang_nhap) BETWEEN 3 AND 20),
  mat_khau_hash TEXT NOT NULL,   -- SHA-256 có muối, lặp nhiều vòng (không lưu mật khẩu gốc)
  muoi TEXT,
  da_xac_minh_email INTEGER NOT NULL DEFAULT 0 CHECK (da_xac_minh_email IN (0,1)),
  da_xac_minh_sdt INTEGER NOT NULL DEFAULT 0 CHECK (da_xac_minh_sdt IN (0,1)),
  ngay_sinh TEXT, gioi_tinh TEXT CHECK (gioi_tinh IS NULL OR gioi_tinh IN ('male','female','other')),
  loai_giay_to TEXT CHECK (loai_giay_to IS NULL OR loai_giay_to IN ('CCCD','CMND','PASSPORT')), so_giay_to TEXT,
  so_lan_sai INTEGER NOT NULL DEFAULT 0, khoa_den TEXT,
  vai_tro TEXT NOT NULL DEFAULT 'passenger' CHECK (vai_tro IN ('passenger','admin')),
  so_dien_thoai TEXT,
  bi_khoa INTEGER NOT NULL DEFAULT 0 CHECK (bi_khoa IN (0,1)),
  ngay_tao TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE tuyen (
  ma_tuyen TEXT PRIMARY KEY,
  ten_tuyen TEXT NOT NULL,
  chieu_dai_km REAL NOT NULL CHECK (chieu_dai_km > 0),
  gio_mo TEXT NOT NULL DEFAULT '05:30',
  gio_dong TEXT NOT NULL DEFAULT '22:00',
  tam_dong INTEGER NOT NULL DEFAULT 0 CHECK (tam_dong IN (0,1))
);
CREATE TABLE ga (
  ma_ga INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_tuyen TEXT NOT NULL REFERENCES tuyen(ma_tuyen),
  ten_ga TEXT NOT NULL,
  thu_tu INTEGER NOT NULL CHECK (thu_tu >= 1),
  ma_ga_code TEXT,
  dia_chi TEXT,
  tam_dong INTEGER NOT NULL DEFAULT 0 CHECK (tam_dong IN (0,1)),
  UNIQUE (ma_tuyen, thu_tu), UNIQUE (ma_tuyen, ten_ga)
);
CREATE TABLE loai_ve (
  ma_loai TEXT PRIMARY KEY CHECK (ma_loai IN ('SINGLE','DAY')),
  ten_loai TEXT NOT NULL,
  mo_ta TEXT
);
CREATE TABLE bieu_gia (
  ma_gia INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_loai TEXT NOT NULL REFERENCES loai_ve(ma_loai),
  so_tram_tu INTEGER NOT NULL CHECK (so_tram_tu >= 1),
  so_tram_den INTEGER,
  gia INTEGER NOT NULL CHECK (gia >= 0),
  CHECK (so_tram_den IS NULL OR so_tram_den >= so_tram_tu)
);
CREATE TABLE don_hang (
  ma_dh INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_nd INTEGER NOT NULL REFERENCES nguoi_dung(ma_nd),
  tong_tien INTEGER NOT NULL CHECK (tong_tien >= 0),
  pttt TEXT NOT NULL,
  ma_giao_dich TEXT UNIQUE,
  khoa_chong_trung TEXT,
  ma_dat_cho TEXT UNIQUE,          -- BK-XXXXXXXX
  ngay_di TEXT, ngay_ve TEXT, gio_di TEXT, gio_ve TEXT,
  lien_he_ten TEXT, lien_he_sdt TEXT, lien_he_email TEXT,
  het_han_luc TEXT,
  trang_thai_dat TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (trang_thai_dat IN ('DRAFT','PENDING_PAYMENT','CONFIRMED','EXPIRED','CANCELLED','REFUND_PENDING','REFUNDED')),
  trang_thai_tt TEXT NOT NULL DEFAULT 'SUCCESS' CHECK (trang_thai_tt IN ('UNPAID','SUCCESS','FAILED','EXPIRED','CANCELLED','FREE','REFUNDED','PARTIALLY_REFUNDED')),
  ngay_tao TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE ve (
  ma_ve TEXT PRIMARY KEY CHECK (ma_ve GLOB 'HNM-[A-HJ-NP-Z2-9][A-HJ-NP-Z2-9][A-HJ-NP-Z2-9][A-HJ-NP-Z2-9][A-HJ-NP-Z2-9][A-HJ-NP-Z2-9]'),
  ma_dh INTEGER NOT NULL REFERENCES don_hang(ma_dh),
  ma_tuyen TEXT NOT NULL REFERENCES tuyen(ma_tuyen),
  ga_di INTEGER NOT NULL REFERENCES ga(ma_ga),
  ga_den INTEGER NOT NULL REFERENCES ga(ma_ga),
  ma_loai TEXT NOT NULL REFERENCES loai_ve(ma_loai),
  ten_hanh_khach TEXT,
  tuoi_hanh_khach INTEGER NOT NULL CHECK (tuoi_hanh_khach BETWEEN 0 AND 120),
  gia INTEGER NOT NULL CHECK (gia >= 0),
  ngay_di TEXT NOT NULL,
  chieu TEXT NOT NULL DEFAULT 'OUT' CHECK (chieu IN ('OUT','RETURN')),
  trang_thai TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (trang_thai IN ('PENDING','ACTIVE','USED','CANCELLED','EXPIRED')), -- chỉ ACTIVE sau khi thanh toán thành công
  ngay_tao TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (ga_di <> ga_den)
);
CREATE TABLE giao_dich (
  ma_gd INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_giao_dich TEXT NOT NULL UNIQUE,
  ma_dh INTEGER REFERENCES don_hang(ma_dh),
  ma_nd INTEGER NOT NULL REFERENCES nguoi_dung(ma_nd),
  so_tien INTEGER NOT NULL, -- âm = hoàn tiền
  pttt TEXT NOT NULL,
  loai TEXT NOT NULL DEFAULT 'PAYMENT' CHECK (loai IN ('PAYMENT','REFUND')),
  trang_thai TEXT NOT NULL CHECK (trang_thai IN ('CREATED','PENDING','PROCESSING','SUCCESS','FAILED','EXPIRED','CANCELLED','REFUNDED','FREE')),
  het_han_luc TEXT, kich_ban TEXT, buoc TEXT,
  ghi_chu TEXT,
  ngay_tao TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE lich_su_soat_ve (
  ma_ls INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_ve TEXT NOT NULL REFERENCES ve(ma_ve),
  ma_ga INTEGER NOT NULL REFERENCES ga(ma_ga),
  thoi_gian TEXT NOT NULL DEFAULT (datetime('now')),
  ket_qua TEXT NOT NULL CHECK (ket_qua IN ('HOP_LE','TU_CHOI')),
  ly_do TEXT
);
CREATE TABLE thong_bao (
  ma_tb INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_tuyen TEXT REFERENCES tuyen(ma_tuyen),
  tieu_de TEXT NOT NULL,
  noi_dung TEXT NOT NULL,
  hieu_luc_tu TEXT NOT NULL DEFAULT (date('now'))
);
CREATE INDEX idx_ve_don_hang ON ve(ma_dh);
CREATE INDEX idx_ve_trang_thai ON ve(trang_thai, ngay_di);
CREATE INDEX idx_ga_tuyen ON ga(ma_tuyen, thu_tu);
CREATE INDEX idx_gd_nd ON giao_dich(ma_nd, ngay_tao);

-- Sự kiện & callback của từng lần thanh toán (idempotency theo ma_callback)
CREATE TABLE giao_dich_su_kien (
  ma_sk INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_gd INTEGER NOT NULL REFERENCES giao_dich(ma_gd),
  loai TEXT NOT NULL, ghi_chu TEXT, ma_callback TEXT,
  ngay_tao TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (ma_gd, ma_callback)
);
-- OTP: chỉ lưu băm (muối + SHA-256), không bao giờ lưu mã gốc
CREATE TABLE otp (
  ma_otp INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_nd INTEGER REFERENCES nguoi_dung(ma_nd),
  muc_dich TEXT NOT NULL CHECK (muc_dich IN ('register','reset')),
  kenh TEXT NOT NULL CHECK (kenh IN ('email','sms')),
  nguoi_nhan TEXT NOT NULL, muoi TEXT NOT NULL, ma_bam TEXT NOT NULL,
  het_han_luc TEXT NOT NULL, so_lan_sai INTEGER NOT NULL DEFAULT 0,
  da_dung INTEGER NOT NULL DEFAULT 0, bi_khoa INTEGER NOT NULL DEFAULT 0,
  gui_luc TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE hoan_tien (
  ma_ht INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_hoan_tien TEXT NOT NULL UNIQUE,
  ma_dh INTEGER NOT NULL REFERENCES don_hang(ma_dh),
  ma_ve TEXT NOT NULL REFERENCES ve(ma_ve),
  so_tien INTEGER NOT NULL CHECK (so_tien > 0),
  trang_thai TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (trang_thai IN ('REQUESTED','REFUNDED','REJECTED')),
  ngay_tao TEXT NOT NULL DEFAULT (datetime('now')), ngay_xu_ly TEXT
);
CREATE TABLE hanh_khach_da_luu (
  ma_hk INTEGER PRIMARY KEY AUTOINCREMENT,
  ma_nd INTEGER NOT NULL REFERENCES nguoi_dung(ma_nd),
  ho_ten TEXT NOT NULL, ngay_sinh TEXT NOT NULL, quan_he TEXT
);
CREATE TABLE nhat_ky (
  ma_nk INTEGER PRIMARY KEY AUTOINCREMENT,
  nguoi_thuc_hien TEXT NOT NULL, hanh_dong TEXT NOT NULL, doi_tuong TEXT, chi_tiet TEXT,
  ngay_tao TEXT NOT NULL DEFAULT (datetime('now'))
);
