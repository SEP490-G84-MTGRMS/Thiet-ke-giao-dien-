# MT-GRMS Frontend Demo (Offline Mock Database)

Phiên bản Demo độc lập của **MT-GRMS** — không kết nối Backend API hay SignalR bên ngoài. Toàn bộ request `axios` đều được xử lý bởi mock adapter (`src/mock/`) cùng cơ sở dữ liệu mẫu lưu trên `localStorage`.

## Chạy Demo

```bash
npm install
npm run dev
```

Mở trình duyệt tại: **http://localhost:3000**

## Tài khoản Demo mặc định

Mật khẩu chung cho tất cả tài khoản: `Demo@123` (hiển thị sẵn ngay tại màn hình Đăng nhập với nút **Dùng tài khoản này**):

- **Chủ cửa hàng (`STORE_OWNER`)**: `owner@demo.vn` / `Demo@123`
- **Nhân viên / Thu ngân (`STAFF`)**: `staff@demo.vn` / `Demo@123`
- **Quản trị hệ thống (`ADMIN`)**: `admin@demo.vn` / `Demo@123`

## Lưu trữ & Khôi phục dữ liệu

- Mọi thao tác thêm / sửa / xóa (sản phẩm, khách hàng, đơn POS, phiếu nhập, sổ quỹ...) được lưu vào `localStorage` (`mtgrms_demo_db_v1`), giữ nguyên sau khi tải lại trang (F5).
- Bấm nút **"Khôi phục dữ liệu mẫu"** ở góc dưới bên trái màn hình bất kỳ lúc nào để reset dữ liệu về trạng thái ban đầu.
