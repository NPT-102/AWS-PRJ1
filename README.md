# Serverless Task Manager 🚀

Một ứng dụng quản lý công việc (Task Manager) hoàn toàn Serverless được xây dựng trên hạ tầng AWS (Amazon Web Services), tuân thủ nguyên tắc **Zero-Cost** trong phạm vi AWS Free Tier.

## 🏗️ Kiến trúc hệ thống
Dự án sử dụng các dịch vụ AWS sau:
- **Frontend**: S3 (Lưu trữ file tĩnh) + CloudFront (CDN phân phối nội dung với OAC bảo mật).
- **Backend**: API Gateway (REST API) + AWS Lambda (Node.js 20.x).
- **Database**: Amazon DynamoDB (NoSQL).
- **Security & Networking**: IAM Roles (Least Privilege), Custom VPC (Private Subnets), VPC Gateway Endpoint.
- **Monitoring**: CloudWatch (Logs, Metrics, Alarms) + SNS (Email alerts).

---

## 💻 Hướng dẫn chạy nội bộ (Run Locally)

Vì đây là ứng dụng Serverless, logic Backend và Database được xử lý hoàn toàn trên AWS. Chạy "nội bộ" ở đây có nghĩa là chạy giao diện Frontend trên máy tính của bạn và kết nối với Backend đang live trên AWS.

### Yêu cầu:
- Trình duyệt web (Chrome, Firefox, Edge...)
- Không yêu cầu cài đặt Node.js hay Database nội bộ.

### Các bước chạy:
1. Clone hoặc tải source code về máy.
2. Mở file `app.js`, đảm bảo biến `API_BASE_URL` đang trỏ đúng về API Gateway của bạn:
   ```javascript
   const API_BASE_URL = 'https://8r5q4wc3pe.execute-api.ap-southeast-1.amazonaws.com/prod';
   ```
3. Chạy giao diện bằng một trong hai cách:
   - **Cách 1 (Đơn giản nhất)**: Kéo thả file `index.html` trực tiếp vào trình duyệt Chrome/Firefox.
   - **Cách 2 (Khuyên dùng)**: Sử dụng tiện ích [Live Server](https://marketplace.visualstudio.com/items?itemName=ritwickdey.LiveServer) trên VS Code. Nhấn chuột phải vào file `index.html` và chọn **"Open with Live Server"**.
   - **Cách 3 (Dùng Python)**: Mở terminal tại thư mục chứa code và chạy lệnh: `python3 -m http.server 8000`. Mở trình duyệt truy cập `http://localhost:8000`.

*(Lưu ý: Bạn phải đăng nhập với một User ID bất kỳ trên giao diện để sử dụng hệ thống).*

---

## ☁️ Hướng dẫn Triển khai lên AWS (Deploy to AWS)

### 1. Triển khai Database (DynamoDB)
- Tạo một bảng DynamoDB tên là `TasksTable`.
- **Partition key**: `taskId` (String).
- Chuyển tab **Indexes**, tạo Global Secondary Index (GSI):
  - Index name: `userId-index`
  - Partition key: `userId` (String).
- **Capacity**: On-demand (Để tối ưu chi phí trong Free Tier).

### 2. Triển khai Backend (Lambda)
1. Vào AWS Lambda Console, tạo Function mới tên `TaskManagerFunction` (Runtime: Node.js 20.x).
2. Copy toàn bộ nội dung trong file `lambda/index.mjs` của source code.
3. Trong Lambda Console, chuyển sang tab **Code**, paste đè đoạn code vừa copy vào file `index.mjs`.
4. Nhấn **Deploy** để lưu và triển khai.
5. Cấu hình **Permissions**: Gắn Role có quyền truy cập vào `TasksTable` (Sử dụng ARN cụ thể).
6. Cấu hình **VPC**: Đặt Lambda vào 2 Private Subnets (yêu cầu cấu hình sẵn VPC Endpoint cho DynamoDB để tránh bị timeout).

### 3. Cấu hình API Gateway
1. Tạo một REST API tên `TaskManagerAPI`.
2. Tạo Resource `/tasks`.
3. Tạo Method **ANY** (hoặc tích chọn các hàm GET, POST, PUT, DELETE, OPTIONS).
4. **Integration type**: Lambda Proxy Integration → Chọn `TaskManagerFunction`.
5. **Enable CORS**: Cho phép Origin là tên miền CloudFront của bạn (vd: `https://d2r9694hrdlntt.cloudfront.net`). Đừng dùng `*`.
6. Deploy API vào stage `prod`. Copy URL của API.

### 4. Kết nối Frontend với API
- Mở file `app.js` trong thư mục gốc.
- Tìm dòng khai báo `API_BASE_URL` và đổi thành URL API Gateway bạn vừa copy ở bước trên.

### 5. Triển khai Frontend (S3 + CloudFront)
1. Tạo một S3 bucket riêng tư (**Block all public access** = Bật).
2. Upload 3 file: `index.html`, `app.js`, `style.css` lên S3 bucket.
3. Tạo CloudFront Distribution:
   - **Origin domain**: Chọn S3 bucket vừa tạo.
   - **Origin access**: Chọn **Origin access control settings (OAC)**.
   - **Viewer protocol policy**: Redirect HTTP to HTTPS.
   - **Default root object**: `index.html`.
4. Sau khi tạo CloudFront, copy Policy do CloudFront cung cấp, vào S3 Bucket → **Permissions** → **Bucket Policy**, dán vào và lưu lại.

### 6. Cập nhật giao diện (Mỗi khi sửa code Frontend)
Nếu bạn thay đổi nội dung file HTML/CSS/JS:
1. Upload lại các file đã sửa lên S3 ghi đè file cũ.
2. Vào CloudFront → Chọn Distribution → Tab **Invalidations**.
3. Create Invalidation → Điền `/*` → Nhấn **Create**. 
4. Đợi CloudFront xóa cache là giao diện web của bạn sẽ được cập nhật bản mới nhất.

---
