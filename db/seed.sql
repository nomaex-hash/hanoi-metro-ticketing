INSERT INTO tuyen(ma_tuyen,ten_tuyen,chieu_dai_km) VALUES ('2A','Tuyến 2A Cát Linh – Hà Đông',13.05),('3','Tuyến 3.1 Nhổn – Cầu Giấy',8.5);
INSERT INTO ga(ma_tuyen,ten_ga,thu_tu) VALUES
('2A','Cát Linh',1),('2A','La Thành',2),('2A','Thái Hà',3),('2A','Láng',4),('2A','Thượng Đình',5),('2A','Vành Đai 3',6),('2A','Phùng Khoang',7),('2A','Văn Quán',8),('2A','Hà Đông',9),('2A','La Khê',10),('2A','Văn Khê',11),('2A','Yên Nghĩa',12),
('3','Nhổn',1),('3','Minh Khai',2),('3','Phú Diễn',3),('3','Cầu Diễn',4),('3','Lê Đức Thọ',5),('3','Đại học Quốc gia',6),('3','Chùa Hà',7),('3','Cầu Giấy',8);
INSERT INTO loai_ve VALUES ('SINGLE','Vé lượt','Một hành trình giữa hai ga'),('DAY','Vé ngày','Không giới hạn lượt trong ngày trên một tuyến');
INSERT INTO bieu_gia(ma_loai,so_tram_tu,so_tram_den,gia) VALUES ('SINGLE',1,3,8000),('SINGLE',4,7,10000),('SINGLE',8,NULL,15000),('DAY',1,NULL,30000);
INSERT INTO thong_bao(ma_tuyen,tieu_de,noi_dung) VALUES (NULL,'Giờ vận hành','05:30 – 22:00 hằng ngày');
