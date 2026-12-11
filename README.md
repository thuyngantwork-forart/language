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

## Đồng bộ dữ liệu giữa nhiều thiết bị

Ứng dụng dùng Supabase để lưu dữ liệu theo tài khoản. Tạo một Supabase project, sau đó chạy đoạn SQL dưới đây trong **SQL Editor**:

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
2. Trong **Settings → API** của Supabase, lấy **Project URL** và **anon/public key**. Không dùng `service_role` key.
3. Trong **Authentication → URL Configuration**, đặt Site URL là URL triển khai và thêm URL đó vào danh sách Redirect URLs.
4. Mở ứng dụng, vào **Settings → Đồng bộ đa thiết bị**, nhập URL/key và lưu cấu hình.
5. Chọn **Tạo tài khoản** một lần, xác nhận email nếu được yêu cầu, rồi đăng nhập cùng tài khoản ở các thiết bị khác. Cấu hình URL/key cần được nhập một lần trên mỗi trình duyệt.

Khi kết nối tài khoản lần đầu, nếu thiết bị đã có dữ liệu trên cloud thì dữ liệu cloud được tải xuống; dữ liệu cũ trên thiết bị được giữ làm bản sao lưu cục bộ. Nếu hai thiết bị sửa dữ liệu đồng thời, ứng dụng sẽ yêu cầu chọn phiên bản cần giữ để tránh ghi đè âm thầm. Vẫn nên xuất JSON định kỳ để có bản sao lưu độc lập.