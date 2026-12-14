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

## Translation practice Anh ↔ Việt

Tab **Translation practice** cho phép chọn chiều Anh → Việt hoặc Việt → Anh, tải lên `.txt`, `.md`, `.docx` hoặc dán văn bản dài, nhập tiêu đề, **SOURCE** (tên bài báo/nguồn) và ngày học rồi tách theo đoạn/câu. Trình độ CEFR được ước tính khi tách bài và có thể được AI đánh giá lại cùng lúc chọn từ mới; chủ đề mặc định là **Education & Learning**, có thể chọn, thêm hoặc xóa theo danh mục Vocabulary. Trong phiếu học, chọn (bôi đen) từ/cụm trong bài gốc; nút thêm sẽ hiện trên thanh công cụ và từ được chọn sẵn để lưu vào **Vocabulary**. Từ vựng AI được hiển thị ngay sau khi chấm từng đoạn; tổng kết cuối bài gộp điểm, nhận xét và từ vựng của tất cả đoạn. Các từ AI trích xuất vẫn có thể chọn và lưu riêng. Hỗ trợ tối đa 50.000 ký tự và 200 đoạn; đoạn dài được tự chia nhỏ. Bảng luyện tập hiển thị văn bản gốc song song với bản dịch nháp, gợi ý tự nhiên và ghi chú cấu trúc ngữ pháp/collocation theo từng đoạn; thanh công cụ cho phép ẩn nghĩa, ẩn gợi ý, lưu bài hoặc in/Lưu PDF. Kho bài dịch có chế độ trang tính và gallery. Sau khi chấm, phần đúng/sai được tô màu và gạch chân trong phần tổng kết. Có thể tải toàn bài dưới dạng Word-compatible `.doc`, gồm ba cột bản gốc, bản dịch của người học và bản AI gợi ý. Bài đã lưu xuất hiện trong kho bài dịch, được lưu trong dữ liệu ứng dụng và đồng bộ qua Supabase khi đăng nhập; có thể mở lại hoặc xóa. Logo FELINA dạng SVG có thể tải trong **Settings**. Kết quả và điểm số AI chỉ mang tính tham khảo.

### Cấu hình Gemini trên Vercel

1. Tạo API key tại [Google AI Studio](https://aistudio.google.com/apikey). Giữ key riêng tư; không dán vào HTML, JavaScript hoặc Git.
2. Trong **Vercel → Project → Settings → Environment Variables**, thêm:
   - `GEMINI_API_KEY`: key tạo ở Google AI Studio.
   - `SUPABASE_URL`: cùng Project URL đang dùng trong `SUPABASE_CONFIG`.
   - `SUPABASE_PUBLISHABLE_KEY`: cùng publishable key đang dùng trong `SUPABASE_CONFIG`.
   - `GEMINI_MODEL` (không bắt buộc): mặc định `gemini-4-hydrogen`, model ổn định có hỗ trợ structured output.
3. Chọn môi trường cần dùng (Production, Preview hoặc Development) và lưu.
4. Vào **Deployments**, redeploy ứng dụng để nạp các biến mới.
5. Đăng nhập website, mở tab **Translation practice**, chọn chiều dịch, tải/dán văn bản; dùng **AI chọn từ mới trong bài & ước tính CEFR** nếu muốn nhận gợi ý từ vựng, trình độ và chủ đề.
6. Bấm **Tách đoạn và bắt đầu dịch** để mở phiếu song song. Dịch và chấm từng đoạn ngay trên trang; bôi chọn thêm từ trong bài gốc rồi tick mục muốn lưu vào Vocabulary. Có thể lưu phiếu, xem kho dạng trang tính/gallery, hoặc mở tổng kết để tải bản Word ba cột.

Tính khả dụng, quota và chi phí của Gemini phụ thuộc model và tài khoản Google AI Studio; xem [giá Gemini API](https://ai.google.dev/gemini-api/docs/pricing). API chấm bài yêu cầu đăng nhập bằng tài khoản trong **Settings → Đồng bộ đa thiết bị**. Endpoint kiểm tra phiên Supabase trước khi gọi Gemini; API key Gemini chỉ được đọc ở server.

Hai API Gemini được cấu hình thời lượng tối đa 60 giây; yêu cầu Gemini tự dừng sau 45 giây để trả thông báo timeout thay vì để function bị Vercel ngắt đột ngột. API chấm bài tự thử lại một lần khi Gemini trả `503 UNAVAILABLE`. Function Logs ghi mỗi lỗi Gemini dưới dạng JSON, gồm tác vụ, giai đoạn (request/response/validation), model, thời lượng, HTTP/provider status và mã lỗi nếu có; nội dung bài dịch không được ghi. Nếu lỗi vẫn tiếp tục, lọc `gemini.request.failed` trong **Vercel → Deployments → Function Logs** để xem nguyên nhân.

Nếu API báo thiếu `GEMINI_API_KEY`, kiểm tra biến này đã được gán cho môi trường **Production** trong đúng Vercel project chưa, sau đó redeploy. Vercel chỉ đưa biến môi trường vào deployment mới.

### Nhúng vào trang HTML khác

Tab trên website này đã được tích hợp sẵn. Để thêm component vào một trang HTML khác trên cùng deployment, tải script trong `<head>`:

```html
<script src="/translation-checker.js" defer></script>
```

Đặt component tại vị trí muốn hiển thị trong `<body>`:

```html
<translation-checker></translation-checker>
```

Trang đó cần được phục vụ cùng origin với `/api/grade-translation` và cung cấp callback `window.getTranslationAccessToken` để trả về access token của phiên Supabase hiện tại. Các callback `window.addTranslationVocabularyWord`, `window.getTranslationArticles`, `window.saveTranslationArticle` và `window.deleteTranslationArticle` lần lượt kết nối Vocabulary và kho bài; website này đã cấu hình sẵn, kho bài được lưu trong state/localStorage và đồng bộ Supabase. Nếu nhúng component ở nơi khác mà không cấu hình callback kho bài, tính năng lưu trữ sẽ không khả dụng. Nút **Về trang 1** quay lại bước nhập/tải bài; có thể bấm **Quay lại bản dịch đang làm** để tiếp tục. Với ứng dụng khác, ví dụ:

```js
window.getTranslationAccessToken = async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.access_token || null;
};
```

Trong ví dụ, `supabase` cần là Supabase client của website nhúng. Nếu dùng domain/deployment khác, hãy triển khai cả `translation-checker.js` và API `/api/grade-translation` tại cùng origin, rồi cấu hình các biến môi trường ở deployment đó.

## Học từ vựng, lịch sử và thống kê

Các tab chính gồm **Overview**, **Learning Hub**, **Vocabulary**, **TOPIC**, **Daily Plan**, **Translation practice** và **Settings**. Trong **Vocabulary** có bộ lọc topic; trang **TOPIC** cho phép chọn nhóm ở thanh cuộn bên trái rồi học từ/cụm từ của nhóm. Danh mục gồm 25 topic tiếng Anh mặc định, có thể mở rộng bằng nút **+** và xóa trên trang **TOPIC**; xóa topic sẽ giữ từ vựng và chuyển chúng sang topic khác. Topic cũ và nội dung nhập mới được tự phân loại vào danh mục hiện hành. Dashboard học từ vựng, flashcard, Calendar và Statistics được đặt bên trong tab **Vocabulary**. Mục tiêu mặc định là 10 từ mới và 20 lượt ôn mỗi ngày; có thể đổi trong Settings. Review chỉ lấy số từ trong giới hạn mục tiêu còn lại, nên từ quá hạn không bị dồn thành yêu cầu học bù trong một ngày.

Trong **Vocabulary**, mở phiên học để lật thẻ qua lại, xem nghĩa rồi chấm Again, Hard, Good hoặc Easy. Mỗi lượt chấm được lưu thành lịch sử riêng và cập nhật ngày ôn tiếp theo. Phần **Calendar** xem theo tháng, tuần hoặc ngày; chọn ngày để xem từ mới, lượt ôn, kết quả và thời gian. **Statistics** tổng hợp dữ liệu học và ôn thực tế. Khi nhập Excel, có thể dùng file có tiêu đề hoặc danh sách đơn giản không có tiêu đề (mỗi dòng là một từ/cụm từ).

## Đồng bộ dữ liệu giữa nhiều thiết bị

Ứng dụng dùng Supabase để lưu dữ liệu theo tài khoản. Khi chưa đăng nhập, ứng dụng chỉ hiển thị màn hình đăng nhập; sau khi đăng nhập, dữ liệu theo tài khoản được mở và đồng bộ. Project URL và publishable key được cấu hình sẵn trong frontend, vì vậy người dùng chỉ cần đăng nhập trên mỗi thiết bị. Publishable key được thiết kế để dùng công khai trong trình duyệt; RLS policies bên dưới bảo vệ dữ liệu từng tài khoản. Không bao giờ đưa `service_role` hoặc secret key vào frontend.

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
3. Mở ứng dụng, vào **Settings → Đồng bộ đa thiết bị**, chọn **Register** để tạo tài khoản hoặc đăng nhập bằng email. Nếu quên mật khẩu, chọn **Forgot password?**; nếu bật xác nhận email, hãy xác nhận trước khi đăng nhập.
4. Trên thiết bị khác, chỉ cần mở ứng dụng và đăng nhập cùng tài khoản.

Khi kết nối tài khoản lần đầu, nếu thiết bị đã có dữ liệu trên cloud thì dữ liệu cloud được tải xuống; dữ liệu cũ trên thiết bị được giữ làm bản sao lưu cục bộ. Khi đăng xuất, dữ liệu tài khoản được giữ trong bản sao lưu cục bộ nhưng xóa khỏi màn hình để không lộ cho người dùng tiếp theo trên cùng thiết bị. Nếu hai thiết bị sửa dữ liệu đồng thời, ứng dụng sẽ yêu cầu chọn phiên bản cần giữ để tránh ghi đè âm thầm. Vẫn nên xuất JSON định kỳ để có bản sao lưu độc lập.