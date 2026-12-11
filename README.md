# Language Journey

Một trang Language Master Tracker toàn diện cho English, Chinese và French.

## Chạy local

```bash
python3 -m http.server 4173
```

Mở `http://localhost:4173`.

## Deploy lên Vercel

1. Push thư mục này lên GitHub.
2. Import repository vào Vercel.
3. Giữ **Framework Preset** ở `Other` và **Root Directory** là thư mục gốc.
4. Deploy.

## Học từ vựng, lịch sử và thống kê

Giữ nguyên năm tab **Overview**, **Learning Hub**, **Vocabulary**, **Daily Plan** và **Settings**. Dashboard học từ vựng, flashcard, Calendar và Statistics được đặt bên trong tab **Vocabulary**, không thay thế các tab hiện có. Mục tiêu mặc định là 10 từ mới và 20 lượt ôn mỗi ngày; có thể đổi trong Settings. Review chỉ lấy số từ trong giới hạn mục tiêu còn lại, nên từ quá hạn không bị dồn thành yêu cầu học bù trong một ngày.

Trong **Vocabulary**, mở phiên học để lật thẻ qua lại, xem nghĩa rồi chấm Again, Hard, Good hoặc Easy. Mỗi lượt chấm được lưu thành lịch sử riêng và cập nhật ngày ôn tiếp theo. Phần **Calendar** xem theo tháng, tuần hoặc ngày; chọn ngày để xem từ mới, lượt ôn, kết quả và thời gian. Màu đỏ chỉ đánh dấu ngày bỏ lỡ đã qua kể từ khi bắt đầu theo dõi. **Statistics** tổng hợp dữ liệu học và ôn thực tế.

## Đồng bộ dữ liệu giữa nhiều thiết bị

Ứng dụng dùng Supabase để lưu dữ liệu theo tài khoản. Project URL và publishable key được cấu hình sẵn trong frontend, vì vậy người dùng chỉ cần đăng nhập trên mỗi thiết bị. Publishable key được thiết kế để dùng công khai trong trình duyệt; RLS policies bên dưới bảo vệ dữ liệu từng tài khoản. Không bao giờ đưa `service_role` hoặc secret key vào frontend.

Tạo một Supabase project, sau đó chạy đoạn SQL dưới đây trong **SQL Editor**:

```sql
create table public.language_journey_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.language_journey_data enable row level security;

grant select, insert, update on public.language_journey_data to authenticated;

create policy "Users can read their own language journey"
  on public.language_journey_data for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own language journey"
  on public.language_journey_data for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own language journey"
  on public.language_journey_data for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
```

Sau đó:

1. Trong Supabase, bật **Realtime** cho bảng `language_journey_data`.
2. Trong **Authentication → URL Configuration**, đặt Site URL là URL triển khai và thêm URL đó vào danh sách Redirect URLs.
3. Mở ứng dụng, vào **Settings → Đồng bộ đa thiết bị**, tạo tài khoản hoặc đăng nhập. Nếu bật xác nhận email, hãy xác nhận trước khi đăng nhập.
4. Trên thiết bị khác, chỉ cần mở ứng dụng và đăng nhập cùng tài khoản.

Khi kết nối tài khoản lần đầu, nếu thiết bị đã có dữ liệu trên cloud thì dữ liệu cloud được tải xuống; dữ liệu cũ trên thiết bị được giữ làm bản sao lưu cục bộ. Khi đăng xuất, dữ liệu tài khoản được giữ trong bản sao lưu cục bộ nhưng xóa khỏi màn hình để không lộ cho người dùng tiếp theo trên cùng thiết bị. Nếu hai thiết bị sửa dữ liệu đồng thời, ứng dụng sẽ yêu cầu chọn phiên bản cần giữ để tránh ghi đè âm thầm. Vẫn nên xuất JSON định kỳ để có bản sao lưu độc lập.