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

## Tập dịch văn bản Anh → Việt

Tab **Tập dịch văn bản** cho phép tải lên `.txt`, `.md`, `.docx` hoặc dán nguyên bản tiếng Anh dài, mở rộng ô nhập, tách theo đoạn/câu và dịch trong hai cột song song. Hỗ trợ tối đa 50.000 ký tự và 200 đoạn; đoạn dài được tự chia nhỏ, các bản dịch được gửi đến Gemini theo từng nhóm. Kết quả có điểm, nhận xét, bản chỉnh sửa đề xuất cho từng đoạn và nút sao chép/tải toàn bộ bản gợi ý. Chỉ các đoạn đã dịch được gửi đi; điểm số là phản hồi tham khảo.

### Cấu hình Gemini trên Vercel

1. Tạo API key tại [Google AI Studio](https://aistudio.google.com/apikey). Giữ key riêng tư; không dán vào HTML, JavaScript hoặc Git.
2. Trong **Vercel → Project → Settings → Environment Variables**, thêm:
   - `GEMINI_API_KEY`: key tạo ở Google AI Studio.
   - `SUPABASE_URL`: cùng Project URL đang dùng trong `SUPABASE_CONFIG`.
   - `SUPABASE_PUBLISHABLE_KEY`: cùng publishable key đang dùng trong `SUPABASE_CONFIG`.
   - `GEMINI_MODEL` (không bắt buộc): mặc định `gemini-3.8-flash`.
3. Chọn môi trường cần dùng (Production, Preview hoặc Development) và lưu.
4. Vào **Deployments**, redeploy ứng dụng để nạp các biến mới.
5. Đăng nhập website, mở tab **Tập dịch văn bản**, tải/dán văn bản, bấm **Tách đoạn và bắt đầu dịch**, rồi nhập bản dịch ở cột bên phải.
6. Bấm **Chấm và sửa bằng Gemini**. Với văn bản dài, trang tự chia yêu cầu thành các nhóm và hiển thị tiến độ; kết quả cho phép sao chép hoặc tải bản dịch gợi ý `.txt`.

Tính khả dụng, quota và chi phí của Gemini phụ thuộc model và tài khoản Google AI Studio; xem [giá Gemini API](https://ai.google.dev/gemini-api/docs/pricing). API chấm bài yêu cầu đăng nhập bằng tài khoản trong **Settings → Đồng bộ đa thiết bị**. Endpoint kiểm tra phiên Supabase trước khi gọi Gemini; API key Gemini chỉ được đọc ở server.

### Nhúng vào trang HTML khác

Tab trên website này đã được tích hợp sẵn. Để thêm component vào một trang HTML khác trên cùng deployment, tải script trong `<head>`:

```html
<script src="/translation-checker.js" defer></script>
```

Đặt component tại vị trí muốn hiển thị trong `<body>`:

```html
<translation-checker></translation-checker>
```

Trang đó cần được phục vụ cùng origin với `/api/grade-translation` và cung cấp callback `window.getTranslationAccessToken` để trả về access token của phiên Supabase hiện tại. Website này đã cấu hình callback. Nút **← Về trang 1 / Sửa văn bản** quay lại bước nhập/tải bài. Với ứng dụng khác, ví dụ:

```js
window.getTranslationAccessToken = async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.access_token || null;
};
```

Trong ví dụ, `supabase` cần là Supabase client của website nhúng. Nếu dùng domain/deployment khác, hãy triển khai cả `translation-checker.js` và API `/api/grade-translation` tại cùng origin, rồi cấu hình các biến môi trường ở deployment đó.

## Học từ vựng, lịch sử và thống kê

Giữ nguyên năm tab **Overview**, **Learning Hub**, **Vocabulary**, **Daily Plan** và **Settings**; tab **Tập dịch văn bản** được thêm riêng. Dashboard học từ vựng, flashcard, Calendar và Statistics được đặt bên trong tab **Vocabulary**, không thay thế các tab hiện có. Mục tiêu mặc định là 10 từ mới và 20 lượt ôn mỗi ngày; có thể đổi trong Settings. Review chỉ lấy số từ trong giới hạn mục tiêu còn lại, nên từ quá hạn không bị dồn thành yêu cầu học bù trong một ngày.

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