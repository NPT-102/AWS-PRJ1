# Hướng dẫn triển khai Serverless Web Application trên AWS

## Giới thiệu

Tài liệu này hướng dẫn chi tiết từng bước triển khai ứng dụng **Task Manager** theo kiến trúc Serverless trên nền tảng Amazon Web Services (AWS). Toàn bộ hệ thống được thiết kế để hoạt động hoàn toàn trong phạm vi **AWS Free Tier** — đảm bảo chi phí **$0** xuyên suốt quá trình thực hiện đồ án.

### Kiến trúc tổng quan

```
┌─────────────┐       ┌──────────────┐       ┌───────────────┐
│  User        │──────►│  CloudFront   │──────►│  S3 Bucket    │
│  Browser     │       │  (CDN/HTTPS)  │       │  (Static Web) │
└──────┬───────┘       └──────────────┘       └───────────────┘
       │
       │  REST API
       ▼
┌──────────────┐       ┌──────────────┐       ┌───────────────┐
│  API Gateway  │──────►│  Lambda       │──────►│  DynamoDB     │
│  (REST API)   │       │  (Node.js)    │       │  (NoSQL DB)   │
└──────────────┘       └──────┬───────┘       └───────────────┘
                              │                        ▲
                     ┌────────┴────────┐               │
                     │  VPC (Private)   │───────────────┘
                     │  Gateway Endpoint│
                     └─────────────────┘
```

### Thành phần hệ thống

| Thành phần | Dịch vụ AWS | Vai trò |
|-----------|------------|---------|
| Frontend | S3 + CloudFront | Lưu trữ và phân phối trang web tĩnh (HTML/CSS/JS) |
| Backend | Lambda (Node.js 20.x) | Xử lý logic nghiệp vụ CRUD |
| API Layer | API Gateway (REST) | Cổng giao tiếp giữa Frontend và Backend |
| Database | DynamoDB | Lưu trữ dữ liệu NoSQL |
| Networking | VPC + Gateway Endpoint | Mạng riêng ảo, kết nối nội bộ đến DynamoDB |
| Security | IAM Roles + Security Groups | Phân quyền truy cập theo nguyên tắc Least Privilege |
| Monitoring | CloudWatch + SNS | Giám sát hệ thống và cảnh báo qua email |

### Tính năng ứng dụng web

- Đăng nhập bằng User ID
- Quản lý Task: Thêm, Sửa, Xóa, Đánh dấu hoàn thành
- Phân loại Task theo trạng thái (To Do, In Progress, Done)
- Phân mức ưu tiên (High, Medium, Low)
- Dashboard thống kê số liệu realtime
- Giao diện responsive, hỗ trợ desktop và mobile

### Danh sách file mã nguồn

| File | Mô tả | Nơi triển khai |
|------|-------|---------------|
| `index.html` | Giao diện HTML — cấu trúc SPA | Upload lên S3 |
| `style.css` | Hệ thống thiết kế — Dark theme, Glassmorphism | Upload lên S3 |
| `app.js` | Logic ứng dụng — CRUD, gọi API, xử lý sự kiện | Upload lên S3 |
| `lambda/index.mjs` | Lambda Handler — tương tác DynamoDB SDK v3 | Paste vào Lambda Console |

> [!CAUTION]
> **Quy tắc bắt buộc trước khi bắt đầu:**
> - Thực hiện chính xác theo hướng dẫn. Một thao tác sai (như bật NAT Gateway) có thể phát sinh chi phí **$32/tháng**.
> - Tất cả dịch vụ phải được tạo trong **cùng một Region** xuyên suốt toàn bộ quá trình.

---

## PHASE 0: Khởi tạo tài khoản AWS

> **Mục đích Phase 0**: Đây là bước nền tảng — tạo tài khoản AWS và thiết lập môi trường chuẩn. Nếu không cố định Region, các dịch vụ sẽ nằm rải rác ở nhiều khu vực khác nhau và không nhìn thấy lẫn nhau, dẫn đến lỗi kết nối.

### 0.1. Đăng ký tài khoản

1. Truy cập [aws.amazon.com](https://aws.amazon.com/) → nhấn **Create an AWS Account**.
2. Nhập email và mật khẩu để tạo tài khoản Root User.
3. **Phương thức thanh toán**: Chuẩn bị thẻ Visa/Mastercard (thẻ Debit được chấp nhận). AWS sẽ tạm giữ khoảng **$1** (~25,000 VNĐ) để xác thực và **hoàn trả liền**.
4. Chọn gói hỗ trợ: **Basic Support (Free)** → nhấn **Complete Sign Up**.
5. Đăng nhập tại [console.aws.amazon.com](https://console.aws.amazon.com/).

> **Tại sao chọn Basic Support?** AWS có 4 gói support (Basic, Developer, Business, Enterprise). Chỉ gói Basic là miễn phí. Các gói còn lại tính phí từ $29/tháng trở lên — không cần thiết cho đồ án.

### 0.2. Thiết lập môi trường làm việc

Hai quy tắc quan trọng cần tuân thủ trên AWS Console:

- **Region (Khu vực)**: Tại **góc trên bên phải** màn hình, nhấn menu dropdown và chọn cố định **Asia Pacific (Singapore) `ap-southeast-1`**. Không chuyển sang khu vực khác để đảm bảo các dịch vụ nhận diện được lẫn nhau.

> **Tại sao chọn Singapore?** Mỗi Region là một cụm data center độc lập. Singapore (`ap-southeast-1`) là Region gần Việt Nam nhất, cho độ trễ thấp nhất (~30ms). Quan trọng hơn, tất cả tài nguyên (VPC, Lambda, DynamoDB...) phải nằm cùng Region thì mới kết nối được với nhau. Nếu tạo Lambda ở Singapore nhưng DynamoDB ở Tokyo → Lambda sẽ không tìm thấy bảng dữ liệu.

- **Thanh tìm kiếm**: Tại **phía trên giữa màn hình** luôn có thanh tìm kiếm toàn cục. Khi hướng dẫn yêu cầu "mở dịch vụ X", hãy gõ tên dịch vụ vào thanh tìm kiếm và chọn kết quả trong mục **Services**.

---

## PHASE 1: Thiết lập cảnh báo chi phí (AWS Budgets)

> **Mục đích Phase 1**: AWS là dịch vụ pay-as-you-go — nếu vô tình bật một tài nguyên tính phí (như NAT Gateway), tiền sẽ tự trừ vào thẻ mà không hỏi. Budget Alert đóng vai trò như "còi báo cháy" tài chính — gửi email ngay khi phát sinh bất kỳ chi phí nào, giúp phát hiện sớm và xử lý kịp thời.

> [!IMPORTANT]
> Thực hiện bước này **đầu tiên** trước khi triển khai bất kỳ dịch vụ nào.

1. Tìm kiếm dịch vụ `Budgets` → chọn **AWS Budgets** trong Billing Console.
2. Nhấn **Create budget**.
3. Tại trang "Choose budget setup":
   - Chọn `Customize (advanced)` → **Next**.

> **Tại sao chọn Customize?** Chế độ Template chỉ cho đặt ngưỡng cố định. Customize cho phép thiết lập nhiều mức cảnh báo (80%, 100%) và tùy chỉnh chi tiết.

4. Tại trang "Budget details":
   - Budget type: Chọn `Cost budget` → **Next**.
   - Budget name: `ProjectAlert`.
   - Amount: `0.01` (giới hạn tối thiểu — tức $0.01/tháng) → **Next**.

> **Tại sao đặt $0.01?** Đây là ngưỡng thấp nhất AWS cho phép. Vì toàn bộ đồ án nằm trong Free Tier nên mục tiêu là $0. Đặt ngưỡng $0.01 nghĩa là chỉ cần tốn 1 xu (~250 VNĐ) là hệ thống báo ngay — phát hiện lỗi cấu hình sớm nhất có thể.

5. Tại trang "Add an alert":
   - Nhấn **Add an alert threshold**.
   - Threshold 1: Gõ `80` (% of budgeted amount) → nhập email cá nhân.
   - Thêm Threshold 2: Gõ `100` → nhập email cá nhân.

> **Tại sao cần 2 ngưỡng?** Ngưỡng 80% là cảnh báo sớm ("gần vượt rồi"), ngưỡng 100% là cảnh báo khẩn cấp ("đã vượt"). Chiến lược cảnh báo nhiều tầng giúp có thời gian phản ứng.

6. Nhấn **Next** → **Next** → **Create budget**.

Hệ thống sẽ gửi email cảnh báo khi chi phí đạt 80% và 100% ngưỡng $0.01.

---

## PHASE 2: Thiết lập hạ tầng mạng (VPC)

> **Mục đích Phase 2**: VPC (Virtual Private Cloud) là mạng riêng ảo, cách ly hoàn toàn khỏi Internet công cộng. Lambda được đặt trong VPC để đảm bảo an toàn — nó chỉ có thể giao tiếp với những dịch vụ được cho phép (DynamoDB qua Gateway Endpoint). Đây là yêu cầu bắt buộc của đồ án để đạt điểm mục **Networking (NE)**.
>
> **Tại sao không dùng VPC mặc định?** AWS cung cấp sẵn Default VPC với subnet public (có Internet Gateway). Tuy nhiên, đồ án yêu cầu thể hiện khả năng thiết kế mạng riêng — tạo VPC mới với Private Subnet chứng minh Lambda bị cô lập khỏi Internet, chỉ kết nối nội bộ đến DynamoDB.

### 2.1. Tạo Virtual Private Cloud (VPC)

1. Tìm kiếm dịch vụ `VPC` → mở VPC Dashboard.
2. Menu trái → **Your VPCs** → nhấn **Create VPC**.
3. Cấu hình:
   - Resources to create: Chọn `VPC only`.
   - Name tag: `TaskManager-VPC`.
   - IPv4 CIDR block: Chọn `IPv4 CIDR manual input` → nhập `10.0.0.0/16`.
4. Nhấn **Create VPC**.

> **Giải thích CIDR `10.0.0.0/16`**: Đây là dải địa chỉ IP nội bộ (private) theo chuẩn RFC 1918. Ký hiệu `/16` nghĩa là 16 bit đầu cố định (10.0.x.x), cho phép **65,536 địa chỉ IP** — đủ rộng để chia thành nhiều subnet. Dải `10.0.0.0/16` là quy ước phổ biến cho VPC trong môi trường development.
>
> **Tại sao chọn "VPC only"?** Tùy chọn "VPC and more" sẽ tự tạo cả public subnet, Internet Gateway, NAT Gateway — có thể phát sinh chi phí. Chọn "VPC only" để kiểm soát từng thành phần.

### 2.2. Tạo Private Subnets

1. Menu trái → **Subnets** → nhấn **Create subnet**.
2. VPC ID: Chọn `TaskManager-VPC`.
3. Tạo Subnet 1:
   - Subnet name: `Private-Subnet-1`.
   - Availability Zone: `ap-southeast-1a`.
   - IPv4 CIDR block: `10.0.1.0/24`.
4. Nhấn **Add new subnet** → tạo Subnet 2:
   - Subnet name: `Private-Subnet-2`.
   - Availability Zone: `ap-southeast-1b`.
   - IPv4 CIDR block: `10.0.2.0/24`.
5. Nhấn **Create subnet**.

> **Tại sao cần 2 subnet ở 2 AZ khác nhau?** AWS Lambda khi đặt trong VPC yêu cầu tối thiểu 2 subnet ở 2 Availability Zone (AZ) khác nhau để đảm bảo **High Availability** (tính sẵn sàng cao). Nếu AZ `1a` gặp sự cố, Lambda tự động chuyển sang AZ `1b`. Đây là best practice của AWS và cũng là yêu cầu kỹ thuật bắt buộc.
>
> **Giải thích CIDR `/24`**: Mỗi subnet dùng `/24` (256 địa chỉ IP). Subnet 1 dùng dải `10.0.1.0–10.0.1.255`, Subnet 2 dùng dải `10.0.2.0–10.0.2.255` — không trùng lặp nhau.
>
> **Tại sao gọi là "Private"?** Vì các subnet này KHÔNG được gắn Internet Gateway (IGW). Nghĩa là các tài nguyên bên trong (Lambda) không thể truy cập Internet trực tiếp và ngược lại Internet cũng không thể truy cập vào — đây chính là lớp bảo mật mạng.

### 2.3. Cấu hình Route Table

1. Menu trái → **Route Tables** → nhấn **Create route table**.
   - Name: `Private-RT`.
   - VPC: `TaskManager-VPC`.
   - Nhấn **Create route table**.
2. Trong trang chi tiết Route Table, chọn tab **Subnet associations** → nhấn **Edit subnet associations**.
3. Tick chọn cả `Private-Subnet-1` và `Private-Subnet-2` → nhấn **Save associations**.

> **Route Table là gì?** Route Table giống như bảng chỉ đường — nó quy định traffic từ subnet sẽ đi đâu. Hiện tại `Private-RT` chỉ có 1 route mặc định: `10.0.0.0/16 → local` (traffic nội bộ trong VPC). Không có route nào ra Internet (`0.0.0.0/0 → IGW`) nên đây là Private Route Table.
>
> **Tại sao liên kết cả 2 subnet?** Cả 2 subnet đều là private, dùng chung bảng định tuyến. Sau này khi thêm VPC Gateway Endpoint (Phase 4), route đến DynamoDB sẽ được tự động thêm vào Route Table này — cả 2 subnet đều hưởng lợi.

---

## PHASE 3: Cơ sở dữ liệu (Amazon DynamoDB)

> **Mục đích Phase 3**: DynamoDB là cơ sở dữ liệu NoSQL serverless của AWS — không cần quản lý server, tự động scale, và miễn phí trong Free Tier (25 GB storage + 25 RCU/WCU). Đây là nơi lưu trữ toàn bộ dữ liệu task của ứng dụng.
>
> **Tại sao chọn DynamoDB thay vì RDS (MySQL/PostgreSQL)?** RDS là database quan hệ cần chạy instance 24/7 — tốn phí kể cả khi không có request. DynamoDB là serverless, pay-per-request — không dùng = không tốn tiền. Ngoài ra, DynamoDB hỗ trợ VPC Gateway Endpoint (miễn phí), trong khi RDS cần NAT Gateway ($32/tháng) hoặc phải đặt trong public subnet.

1. Tìm kiếm dịch vụ `DynamoDB` → nhấn **Create table**.
2. Cấu hình bảng:
   - **Table name**: `TasksTable`.
   - **Partition key**: `taskId` (kiểu `String`).

> **Partition Key là gì?** Là khóa chính (primary key) của bảng. Mỗi item phải có `taskId` duy nhất. DynamoDB dùng giá trị này để phân phối dữ liệu đều trên các partition (phân vùng nội bộ), đảm bảo hiệu suất truy vấn O(1).

3. Mục Table settings → chọn `Customize settings`.
4. Kéo xuống **Global secondary indexes** → nhấn **Create global secondary index**:
   - Partition key: `userId` (kiểu `String`).
   - Attribute projections: Chọn `All`.
   - Nhấn **Create index**.

> **Tại sao cần GSI (Global Secondary Index)?** Partition key chính là `taskId` — chỉ cho phép truy vấn theo ID task. Nhưng ứng dụng cần "lấy tất cả task của 1 user" → cần truy vấn theo `userId`. GSI tạo một "bản sao ngầm" của bảng được đánh index theo `userId`, cho phép query nhanh mà không cần Scan toàn bộ bảng. Attribute projections = `All` nghĩa là GSI chứa đầy đủ tất cả thuộc tính, không cần truy vấn lại bảng gốc.

5. Nhấn **Create table** ở cuối trang.

> Đợi cho đến khi trạng thái bảng chuyển sang **Active** (khoảng 1–2 phút).

### Cấu trúc dữ liệu

| Thuộc tính | Kiểu | Mô tả |
|-----------|------|-------|
| `taskId` | String | Partition Key — ID duy nhất của task |
| `userId` | String | GSI Partition Key — ID người dùng |
| `title` | String | Tiêu đề task |
| `description` | String | Mô tả chi tiết |
| `status` | String | Trạng thái: `todo`, `inprogress`, `done` |
| `priority` | String | Mức ưu tiên: `high`, `medium`, `low` |
| `createdAt` | String | Thời gian tạo (ISO 8601) |
| `updatedAt` | String | Thời gian cập nhật (ISO 8601) |

---

## PHASE 4: VPC Gateway Endpoint cho DynamoDB

> **Mục đích Phase 4**: Lambda đã bị "nhốt" trong Private VPC (Phase 2) — nó không có đường ra Internet. Nhưng DynamoDB là dịch vụ managed nằm ngoài VPC. Vậy Lambda kết nối đến DynamoDB bằng cách nào? Có 2 cách:
>
> | Cách | Chi phí | Cơ chế |
> |------|---------|--------|
> | **NAT Gateway** | ~$32/tháng | Lambda → NAT → Internet → DynamoDB |
> | **VPC Gateway Endpoint** | **$0 (miễn phí)** | Lambda → đường hầm nội bộ AWS → DynamoDB |
>
> Gateway Endpoint tạo một đường kết nối riêng (private link) từ VPC đến DynamoDB mà không đi qua Internet. Traffic hoàn toàn nằm trong mạng nội bộ của AWS — vừa nhanh hơn, vừa bảo mật hơn, vừa miễn phí.

> [!IMPORTANT]
> Đây là bước quan trọng nhất về Networking. Nếu thiếu bước này, Lambda sẽ bị timeout khi gọi DynamoDB (vì không có đường ra). Nếu dùng NAT Gateway thay thế, sẽ tốn $32/tháng và mất điểm.

1. Tìm kiếm `VPC` → menu trái → **Endpoints** → nhấn **Create endpoint**.
2. Cấu hình:
   - Name tag: `DynamoDB-Endpoint`.
   - Service category: `AWS services`.
   - Services: Tìm kiếm `dynamodb` → chọn `com.amazonaws.ap-southeast-1.dynamodb` (Type: **Gateway**).
   - VPC: Chọn `TaskManager-VPC`.
   - Route tables: Tick chọn `Private-RT`.
3. Nhấn **Create endpoint**.

> **Tại sao chọn Route Table `Private-RT`?** Khi liên kết Endpoint với Route Table, AWS tự động thêm một route mới vào bảng: `DynamoDB prefix list → vpce-xxx`. Nghĩa là traffic từ cả 2 Private Subnet (đã gắn `Private-RT` ở Phase 2.3) bây giờ biết đường đi đến DynamoDB qua Endpoint.
>
> **Gateway vs Interface Endpoint?** DynamoDB và S3 hỗ trợ Gateway Endpoint (miễn phí). Các dịch vụ khác (SQS, SNS...) dùng Interface Endpoint (tính phí). Luôn chọn Gateway khi có thể.

> **📸 Evidence**: Chụp màn hình Endpoint với Status **Available** → dùng cho bằng chứng **NE-1** và **NE-3**.

---

## PHASE 5: Bảo mật và phân quyền (Security Group + IAM)

> **Mục đích Phase 5**: Thiết lập 2 lớp bảo mật theo nguyên tắc **Defense in Depth** (phòng thủ theo chiều sâu) và **Least Privilege** (quyền tối thiểu):
>
> | Lớp | Công cụ | Kiểm soát gì |
> |-----|---------|-------------|
> | Lớp 1: Mạng | Security Group | Traffic nào được phép đi vào/ra Lambda |
> | Lớp 2: Quyền | IAM Role + Policy | Lambda được phép gọi những API nào của AWS |
>
> Hai lớp này bổ sung cho nhau: Security Group chặn ở mức network packet, IAM chặn ở mức API call. Kẻ tấn công phải vượt qua cả 2 mới truy cập được dữ liệu.

### 5.1. Tạo Security Group cho Lambda

1. Trong VPC Dashboard → menu trái → **Security Groups** → nhấn **Create security group**.
2. Cấu hình:
   - Security group name: `Lambda-SG`.
   - VPC: Xóa VPC mặc định → chọn `TaskManager-VPC`.
3. **Inbound rules**: Không thêm rule nào.

> **Tại sao Inbound rỗng?** Lambda là dịch vụ event-driven — nó được API Gateway kích hoạt (invoke), không phải nhận kết nối TCP trực tiếp. API Gateway gọi Lambda qua AWS internal API, không cần mở port. Inbound rỗng = không ai từ bên ngoài kết nối được vào Lambda.

4. **Outbound rules**:
   - Xóa rule mặc định `0.0.0.0/0` (Remove).
   - Nhấn **Add rule**:
     - Type: `HTTPS`.
     - Destination: Chọn **Prefix Lists** → chọn mục chứa chữ `DynamoDB` (dạng `pl-xxxxx`).
5. Nhấn **Create security group**.

> **Tại sao xóa Outbound mặc định?** Rule mặc định `0.0.0.0/0` cho phép Lambda gửi traffic đến bất kỳ đâu trên Internet. Đây là rủi ro bảo mật — nếu Lambda bị khai thác, kẻ tấn công có thể gửi dữ liệu ra ngoài. Thay thế bằng Prefix List DynamoDB = Lambda chỉ được gửi HTTPS đến đúng DynamoDB, không đi đâu khác.
>
> **Prefix List là gì?** Là danh sách các dải IP của một dịch vụ AWS, được AWS quản lý và cập nhật tự động. Thay vì phải nhớ và nhập IP thủ công, Prefix List đảm bảo luôn đúng kể cả khi AWS thay đổi IP.

### 5.2. Tạo IAM Role cơ bản (LambdaBaseRole)

> **Tại sao cần 2 Role riêng biệt?** Để chứng minh nguyên tắc **Separation of Duties** (phân tách nhiệm vụ). `LambdaBaseRole` chỉ có quyền kết nối mạng (VPC), không đọc/ghi Database — phù hợp cho Lambda không cần truy cập dữ liệu. `LambdaTaskRole` có thêm quyền DynamoDB — chỉ gán cho Lambda thực sự cần dữ liệu. Nếu tất cả Lambda dùng chung 1 Role có đủ quyền thì vi phạm Least Privilege.

1. Tìm kiếm `IAM` → menu trái → **Roles** → nhấn **Create role**.
2. Trusted entity type: `AWS service` → Use case: `Lambda` → **Next**.
3. Tìm kiếm và tick chọn policy `AWSLambdaVPCAccessExecutionRole` → **Next**.
4. Role name: `LambdaBaseRole` → nhấn **Create role**.

> **`AWSLambdaVPCAccessExecutionRole` làm gì?** Policy này cho phép Lambda tạo Elastic Network Interface (ENI) trong VPC. Khi Lambda được gắn vào VPC, nó cần tạo ENI để có địa chỉ IP nội bộ và kết nối mạng. Thiếu policy này → lỗi `CreateNetworkInterface access denied` → Lambda không khởi động được.

### 5.3. Tạo IAM Role có quyền DynamoDB (LambdaTaskRole)

1. Tạo role mới: **Create role** → `AWS service` → `Lambda` → **Next**.
2. Tick chọn `AWSLambdaVPCAccessExecutionRole` → **Next**.
3. Role name: `LambdaTaskRole` → nhấn **Create role**.
4. Tìm kiếm `LambdaTaskRole` trong danh sách Roles → nhấn vào tên để mở chi tiết.
5. Tab **Permissions** → nhấn **Add permissions** → chọn **Create inline policy**.
6. Chọn tab **JSON** → xóa nội dung mặc định → dán đoạn policy sau:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
        "dynamodb:DeleteItem",
        "dynamodb:Query",
        "dynamodb:Scan"
      ],
      "Resource": [
        "arn:aws:dynamodb:ap-southeast-1:<ACCOUNT_ID>:table/TasksTable",
        "arn:aws:dynamodb:ap-southeast-1:<ACCOUNT_ID>:table/TasksTable/index/userId-index"
      ]
    }
  ]
}
```

> **Lưu ý**: Thay `<ACCOUNT_ID>` bằng số Account ID thực (12 chữ số, không có dấu gạch ngang). Xem Account ID bằng cách nhấn vào tên tài khoản ở góc trên bên phải.

7. Nhấn **Next** → Policy name: `DynamoDBTaskPolicy` → nhấn **Create policy**.

> **Tại sao dùng Inline Policy thay vì Managed Policy?** Inline Policy gắn trực tiếp vào Role, không thể tái sử dụng cho Role khác. Điều này thể hiện rằng quyền DynamoDB được thiết kế **độc quyền** cho `LambdaTaskRole`, không vô tình lan sang tài nguyên khác.
>
> **Giải thích 6 Actions**: Chỉ cho phép đúng 6 thao tác cần thiết (Get, Put, Update, Delete, Query, Scan). Không cho phép `dynamodb:CreateTable`, `dynamodb:DeleteTable`... — Lambda không có lý do xóa bảng. Chỉ định đúng Resource ARN của `TasksTable` và GSI — không dùng `*` (wildcard) để tránh truy cập bảng khác.

> **📸 Evidence**: Chụp màn hình Roles và Inline Policy → dùng cho bằng chứng **IM-1** và **IM-2**.

---

## PHASE 6: Triển khai Backend (AWS Lambda)

> **Mục đích Phase 6**: Lambda là "bộ não" của hệ thống — nơi xử lý mọi logic nghiệp vụ (tạo, đọc, sửa, xóa task). Lambda là dịch vụ serverless: không cần quản lý server, tự động scale từ 0 đến hàng nghìn instance, và chỉ tính tiền khi code thực sự chạy.
>
> **Tại sao chọn Lambda thay vì EC2?** EC2 là máy chủ ảo chạy 24/7 — Free Tier chỉ cho 750 giờ `t2.micro`/tháng và vẫn cần quản lý OS, bảo mật, cập nhật. Lambda không có server để quản lý, Free Tier cho 1 triệu requests/tháng, và không chạy = không tốn tiền.

### 6.1. Tạo Lambda Function

1. Tìm kiếm `Lambda` → nhấn **Create function**.
2. Chọn `Author from scratch` → cấu hình:
   - Function name: `TaskManagerFunction`.
   - Runtime: `Node.js 20.x`.
   - Architecture: `x86_64`.
   - Permissions: Chọn `Use an existing role` → chọn `LambdaTaskRole`.
3. Nhấn **Create function**.

> **Tại sao chọn Node.js 20.x?** Đây là LTS (Long Term Support) ổn định, và quan trọng nhất: Runtime này đã tích hợp sẵn AWS SDK v3 — không cần upload dependencies.
>
> **Tại sao chọn `Use an existing role`?** Mặc định AWS tự tạo Role mới với quyền rộng. Chọn Role đã tạo (`LambdaTaskRole`) để kiểm soát chính xác quyền truy cập.

### 6.2. Cấu hình VPC cho Lambda

> **Tại sao gắn Lambda vào VPC?** Mặc định Lambda chạy trong mạng AWS chung, có quyền truy cập Internet đầy đủ. Gắn vào VPC để: (1) Cô lập Lambda khỏi Internet, (2) Bắt buộc dùng Gateway Endpoint để đến DynamoDB, (3) Đạt điểm Networking cho đồ án.

1. Trong trang Function → tab **Configuration** → menu trái chọn **VPC** → nhấn **Edit**.
2. Cấu hình:
   - VPC: `TaskManager-VPC`.
   - Subnets: Tick cả `Private-Subnet-1` và `Private-Subnet-2`.
   - Security Groups: Chọn `Lambda-SG`.
3. Nhấn **Save** (chờ 2–3 phút để AWS cấp phát ENI).

> **ENI là gì?** Elastic Network Interface — giống như card mạng ảo được gắn vào Lambda. Mỗi Lambda instance sẽ nhận 1 IP từ Private Subnet qua ENI. Thời gian chờ 2–3 phút là để AWS cung cấp và cấu hình ENI.

> **📸 Evidence**: Chụp màn hình VPC Configuration → dùng cho bằng chứng **NE-2**.

### 6.3. Thiết lập giới hạn Concurrency

1. Trong tab Configuration → chọn **Concurrency** → nhấn **Edit**.
2. Chọn `Reserve concurrency` → giá trị: `50`.
3. Nhấn **Save**.

> **Reserved Concurrency là gì?** Giới hạn số Lambda instance chạy đồng thời. Giá trị 50 = tối đa 50 request song song. Mục đích: (1) Chống DDoS — nếu kẻ tấn công spam hàng triệu request, Lambda chỉ scale đến 50 rồi dừng; (2) Bảo vệ Free Tier — giới hạn số lượng invocations; (3) Bảo vệ DynamoDB — tránh viết quá nhiều vợt WCU.

### 6.4. Deploy mã nguồn Lambda

1. Quay lại tab **Code** trong trang Lambda Function.
2. Mở file **`index.mjs`** trong trình soạn thảo trực tuyến.
3. Xóa toàn bộ nội dung mặc định, thay bằng nội dung file `lambda/index.mjs` từ project.
4. Nhấn nút **Deploy** (màu cam).

> [!IMPORTANT]
> Lambda Runtime Node.js 20.x đã tích hợp sẵn **AWS SDK v3** (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`). Không cần upload thêm dependencies hay tạo layer.

### Mã nguồn Lambda — Tổng quan API

| HTTP Method | Endpoint | Mô tả | Tham số |
|------------|----------|-------|---------|
| `GET` | `/tasks?userId=xxx` | Lấy danh sách tasks theo userId | Query: `userId` |
| `GET` | `/tasks?taskId=xxx` | Lấy chi tiết 1 task | Query: `taskId` |
| `POST` | `/tasks` | Tạo task mới | Body: `{taskId, userId, title, ...}` |
| `PUT` | `/tasks` | Cập nhật task | Body: `{taskId, userId, title, ...}` |
| `DELETE` | `/tasks?taskId=xxx` | Xóa task | Query: `taskId` |
| `OPTIONS` | `/tasks` | CORS Preflight | Tự động |

---

## PHASE 7: Cổng giao tiếp API (API Gateway)

> **Mục đích Phase 7**: API Gateway là "cửa trước" của hệ thống — nơi tiếp nhận HTTP request từ trình duyệt và chuyển tiếp đến Lambda. Nếu không có API Gateway, Frontend không có cách nào gọi Lambda (Lambda không có URL công khai). API Gateway cung cấp: URL endpoint, xác thực, throttling, CORS, và ghi log tự động.

> [!CAUTION]
> Bắt buộc chọn đúng loại **REST API** (không chọn HTTP API hoặc REST API Private).

> **Tại sao chọn REST API thay vì HTTP API?** HTTP API đơn giản hơn và rẻ hơn, nhưng REST API hỗ trợ nhiều tính năng hơn: Throttling cấu hình chi tiết, Usage Plans, API Keys, Request Validation, và tích hợp CloudWatch tốt hơn. Đồ án yêu cầu đúng chữ "REST API" để đạt điểm.

### 7.1. Tạo REST API

1. Tìm kiếm `API Gateway`.
2. Tìm ô **REST API** (không có chữ *Private*) → nhấn **Build**.
3. Chọn `REST API` → `New API`:
   - API name: `TaskManagerAPI`.
   - Nhấn **Create API**.

### 7.2. Tạo Resource và Method

1. Nhấn **Create resource**:
   - Resource name: `tasks`.
   - Nhấn **Create resource**.

> **Resource là gì?** Là đường dẫn URL của API. Tạo resource `tasks` nghĩa là API sẽ có endpoint `/tasks` (VD: `https://xxx.amazonaws.com/prod/tasks`).

2. Chọn resource `/tasks` ở cây bên trái → nhấn **Create method**:
   - Method type: `ANY`.
   - Integration type: `Lambda function`.
   - Bật **Lambda proxy integration**.
   - Lambda function: chọn `TaskManagerFunction`.
   - Nhấn **Create method**.

> **Tại sao chọn `ANY` thay vì tạo từng method (GET, POST, PUT, DELETE)?** `ANY` bắt tất cả HTTP methods và chuyển vào Lambda. Lambda code sẽ tự phân loại theo `event.httpMethod`. Điều này đơn giản hóa cấu hình API Gateway (1 method thay vì 5) và linh hoạt hơn khi thêm API mới.
>
> **Lambda Proxy Integration là gì?** API Gateway chuyển nguyên vẹn toàn bộ HTTP request (headers, body, query params, path...) vào Lambda dưới dạng `event` object. Lambda tự xử lý và trả về response đầy đủ (statusCode, headers, body). Không cần cấu hình mapping template.

### 7.3. Cấu hình CORS

> **CORS là gì và tại sao cần?** Cross-Origin Resource Sharing — cơ chế bảo mật của trình duyệt. Khi web ở domain A (`cloudfront.net`) gọi API ở domain B (`amazonaws.com`), trình duyệt sẽ chặn request trừ khi server B trả về header cho phép. Nếu không cấu hình CORS, web sẽ gọi API thất bại với lỗi `CORS policy blocked`.

1. Chọn resource `/tasks` → nhấn **Enable CORS**.
2. Cấu hình:
   - Access-Control-Allow-Origin: `*`.
   - Access-Control-Allow-Methods: Tick tất cả (GET, POST, PUT, DELETE, OPTIONS).
   - Access-Control-Allow-Headers: `Content-Type`.
3. Nhấn **Save**.

> **Tại sao dùng `*` cho Origin?** Trong môi trường production nên chỉ định đúng domain CloudFront. Tuy nhiên dùng `*` đơn giản hơn cho đồ án và code Lambda đã xử lý CORS headers trong response.
>
> Sau khi Enable CORS, resource `/tasks` sẽ có thêm method **OPTIONS** (Mock integration). Đây là Preflight request — trình duyệt gửi OPTIONS trước mỗi request thực để kiểm tra CORS được cho phép hay không.

### 7.4. Deploy API

1. Nhấn **Deploy API**.
   - Stage: Chọn **New Stage** → Stage name: `prod`.
   - Nhấn **Deploy**.

> **Stage là gì?** Là phiên bản deployment của API. Mỗi stage có URL riêng (VD: `/prod`, `/dev`, `/staging`). Stage `prod` là môi trường production — nơi người dùng thật truy cập.

2. Cấu hình Throttling:
   - Tại trang Stage → chọn **Throttling** → bật **Enable throttling**.
   - Rate: `100` requests/giây.
   - Burst: `50` requests.
   - Nhấn **Save changes**.

> **Throttling là gì?** Giới hạn số request mỗi giây API chấp nhận. Rate = tốc độ ổn định (100 req/s), Burst = đỉnh nhất thời (50 req cùng lúc). Kết hợp với Reserved Concurrency của Lambda (Phase 6.3), tạo 2 lớp bảo vệ chống spam.

> **Ghi nhớ Invoke URL**: Sau khi deploy, copy URL dạng `https://xxxxxxxx.execute-api.ap-southeast-1.amazonaws.com/prod` — sẽ dùng trong bước cấu hình Frontend.

---

## PHASE 8: Triển khai Frontend (S3 + CloudFront)

> **Mục đích Phase 8**: Đưa gìảo diện web (HTML/CSS/JS) lên cloud để người dùng truy cập qua Internet. S3 lưu trữ file tĩnh, CloudFront phân phối qua mạng CDN toàn cầu với HTTPS.
>
> **Tại sao không bật S3 Static Website Hosting?** S3 Hosting yêu cầu mở **public access** — ai cũng vào S3 trực tiếp được. Kiến trúc CloudFront + OAC giữ S3 **khóa kín** (Block All Public Access), chỉ CloudFront được đọc file qua Bucket Policy. Điều này vừa bảo mật hơn, vừa tạo evidence SE-2 (S3 trả 403 Forbidden).

### 8.1. Cấu hình API URL trong Frontend

**Trước khi upload**, mở file `app.js` và sửa dòng đầu tiên:

```javascript
// Thay YOUR_API_ID bằng ID thực từ API Gateway
const API_BASE_URL = 'https://YOUR_API_ID.execute-api.ap-southeast-1.amazonaws.com/prod';
```

Lấy URL thực:
1. Vào **API Gateway** → chọn `TaskManagerAPI`.
2. Menu trái → **Stages** → chọn `prod`.
3. Copy **Invoke URL** → paste thay thế vào `app.js`.

### 8.2. Tạo S3 Bucket (Lưu trữ file tĩnh)

1. Tìm kiếm `S3` → nhấn **Create bucket**.
2. Cấu hình:
   - Bucket name: Đặt tên duy nhất toàn cầu (ví dụ: `task-manager-nam-123412a`).
   - **Block all public access**: Đảm bảo checkbox được **bật** (tick xanh). Đây là yêu cầu bảo mật bắt buộc — không ai được truy cập S3 trực tiếp.
3. Nhấn **Create bucket**.

### 8.3. Upload file Frontend lên S3

1. Mở bucket vừa tạo → nhấn **Upload**.
2. Kéo thả 3 file vào: `index.html`, `style.css`, `app.js`.
3. Nhấn **Upload** để hoàn tất.

### 8.4. Tạo CloudFront Distribution (CDN)

1. Tìm kiếm `CloudFront` → nhấn **Create distribution**.
2. Cấu hình theo wizard:

**Bước Get started (Distribution options)**:
   - Distribution name: `TaskManager-CDN`.
   - Distribution type: `Single website or app`.
   - Domain: Để trống (không cần Route 53).

**Bước Specify origin**:
   - Origin type: `Amazon S3`.
   - S3 origin: Chọn bucket của bạn.
   - **Origin path: Để trống** (không điền gì).
   - Allow private S3 bucket access: Tick **Recommended**.
   - Origin settings: `Use recommended origin settings`.
   - Cache settings: `Use recommended cache settings tailored to serving S3 content`.

**Bước Enable security**:
   - WAF: Để mặc định (miễn phí, included in plan).

**Bước Review and create**:
   - Kiểm tra Billing hiển thị **$0**.
   - Nhấn **Create distribution**.

3. **Thiết lập Default Root Object** (bắt buộc):
   - Sau khi tạo xong, vào trang Distribution details.
   - Tab **General** → nhấn **Edit**.
   - Mục **Default root object**: Nhập `index.html`.
   - Bật **HTTP/3** (miễn phí, tăng tốc độ).
   - Nhấn **Save changes**.

4. Chờ Distribution status chuyển sang **Enabled** (khoảng 3–5 phút).

### 8.5. Cập nhật S3 Bucket Policy

Sau khi CloudFront Distribution được tạo, AWS sẽ hiển thị banner nhắc cập nhật S3 Bucket Policy:

1. Trong trang CloudFront Distribution → tab **Origins** → chọn S3 origin → nhấn **Edit**.
2. Tìm nút **Copy policy** → copy đoạn JSON policy.
3. Mở tab mới → vào **S3** → mở bucket → tab **Permissions**.
4. Kéo xuống **Bucket policy** → nhấn **Edit**.
5. Paste đoạn policy vừa copy → nhấn **Save changes**.

> **Ý nghĩa**: Policy cho phép **chỉ CloudFront** đọc file từ S3. Truy cập S3 trực tiếp sẽ bị từ chối (403 Forbidden).

### 8.6. Cấu hình CORS cho API Gateway (nếu chưa làm)

1. Quay lại **API Gateway** → `TaskManagerAPI`.
2. Chọn resource `/tasks` → nhấn **Enable CORS**.
3. Điền Access-Control-Allow-Origin: `*` (hoặc URL CloudFront cụ thể).
4. Nhấn **Save** → **Deploy API** lại với stage `prod`.

### 8.7. Kiểm thử

1. Mở link CloudFront (`d1234xxx.cloudfront.net`) trên trình duyệt.
2. Nhập User ID (ví dụ: `student01`) → nhấn Đăng nhập.
3. Thử tạo task mới → kiểm tra DynamoDB có item mới.
4. Thử sửa, xóa, đánh dấu hoàn thành task.
5. Nếu gặp lỗi → mở **F12 Console** → kiểm tra tab **Network** và **Console** để xem chi tiết.

> **📸 Evidence**:
> - **SE-2**: Truy cập URL S3 trực tiếp → hiển thị **403 Forbidden**.
> - **SE-3**: Truy cập URL CloudFront → web hiển thị bình thường.

> [!TIP]
> Nếu CloudFront hiển thị file cũ sau khi cập nhật, vào CloudFront → tab **Invalidations** → nhấn **Create invalidation** → nhập `/*` → nhấn Create. CloudFront sẽ xóa cache và tải file mới từ S3.

---

## PHASE 9: Giám sát và cảnh báo (CloudWatch + SNS)

> **Mục đích Phase 9**: Trong môi trường production, không ai ngồi nhìn log 24/7. CloudWatch tự động thu thập metrics và hiển thị trên Dashboard. Khi có sự cố, Alarm kích hoạt SNS gửi email cảnh báo — giúp phát hiện và xử lý lỗi mà không cần giám sát thủ công. Đây cũng là bằng chứng cho thấy hệ thống có **Observability** (khả năng quan sát) — tiêu chí đánh giá quan trọng trong Cloud Engineering.

### 9.1. Tạo Dashboard giám sát

1. Tìm kiếm `CloudWatch` → menu trái → **Dashboards** → nhấn **Create dashboard**.
2. Dashboard name: `TaskManager-Dashboard`.
3. Thêm Widget loại `Line` → `Metrics`.
4. Thêm các metrics sau:

**Lambda Metrics** (Namespace: Lambda → By Function Name → `TaskManagerFunction`):
| Metric | Ý nghĩa |
|--------|---------|
| Invocations | Số lần Lambda được gọi |
| Errors | Số lần thực thi lỗi |
| Duration | Thời gian xử lý mỗi request |
| Throttles | Số lần bị giới hạn concurrency |

**API Gateway Metrics** (Namespace: ApiGateway → By Api Name → `TaskManagerAPI`):
| Metric | Ý nghĩa |
|--------|---------|
| Latency | Độ trễ phản hồi API |
| 5XXError | Lỗi phía server (500, 502, 503...) |
| 4XXError | Lỗi phía client (400, 403, 404...) |

5. Nhấn **Save dashboard**.

> **📸 Evidence**: Chụp Dashboard với đầy đủ các metrics.

### 9.2. Tạo kênh thông báo (SNS Topic)

1. Tìm kiếm `SNS` → menu trái → **Topics** → nhấn **Create topic**.
2. Cấu hình:
   - Type: `Standard`.
   - Name: `AlarmsTopic`.
   - Nhấn **Create topic**.
3. Trong trang Topic detail → nhấn **Create subscription**:
   - Protocol: `Email`.
   - Endpoint: Nhập email cá nhân.
   - Nhấn **Create subscription**.
4. **Bắt buộc**: Mở hộp thư email → tìm email từ AWS → nhấn link **Confirm subscription**.

> Nếu không xác nhận email, alarm sẽ không gửi được thông báo.

### 9.3. Tạo CloudWatch Alarms

**Alarm 1: Lambda Error Alarm**

1. Vào **CloudWatch** → menu trái → **Alarms** → **All alarms** → nhấn **Create alarm**.
2. **Select metric**:
   - Chọn `Lambda` → `By Function Name` → tick `Errors` của `TaskManagerFunction`.
   - Nhấn **Select metric**.
3. Cấu hình:
   - Statistic: `Sum`.
   - Period: `5 minutes`.
4. Conditions:
   - Chọn `Greater` → threshold: `10`.
   - Nhấn **Next**.
5. Notification:
   - Alarm state: `In alarm`.
   - SNS topic: Chọn `AlarmsTopic`.
   - Nhấn **Next**.
6. Alarm name: `Lambda-Error-Alarm` → nhấn **Create alarm**.

**Alarm 2: API Gateway 5XX Error Alarm**

1. Tạo alarm mới tương tự.
2. **Select metric**: `ApiGateway` → `By Api Name` → tick `5XXError` của `TaskManagerAPI`.
3. Cấu hình: Statistic `Sum`, Period `5 minutes`.
4. Conditions: `Greater` → threshold: `5`.
5. Notification: Chọn `AlarmsTopic`.
6. Alarm name: `API-5XX-Error-Alarm` → nhấn **Create alarm**.

> **Giải thích**: Chỉ tạo alarm cho 5XX (lỗi server) vì đây là lỗi cần xử lý khẩn cấp. Lỗi 4XX (lỗi client) được hiển thị trên Dashboard để quan sát nhưng không cần alarm vì xảy ra thường xuyên do hành vi người dùng.

### 9.4. Kiểm tra Log

1. Vào **CloudWatch** → menu trái → **Log groups**.
2. Nhấn vào `/aws/lambda/TaskManagerFunction`.
3. Xem các Log stream để kiểm tra Lambda đã hoạt động hay chưa.

> **📸 Evidence**: Chụp màn hình Log khi Lambda xử lý request hoặc khi có lỗi.

---

## Tổng kết: Chi phí và bằng chứng

### Chi phí — $0 (Free Tier)

| Dịch vụ | Giới hạn Free Tier | Sử dụng thực tế |
|---------|-------------------|-----------------|
| DynamoDB | 25 GB + 25 RCU/WCU | Vài KB data |
| Lambda | 1 triệu requests/tháng | Vài trăm requests |
| API Gateway | 1 triệu calls/tháng | Vài trăm calls |
| S3 | 5 GB storage | Vài KB (3 files) |
| CloudFront | 1 TB transfer/tháng | Vài MB |
| CloudWatch | 10 alarms + 3 dashboards | 2 alarms + 1 dashboard |
| SNS | 1,000 email/tháng | Vài email |
| VPC Gateway Endpoint | Miễn phí vĩnh viễn | 1 endpoint |

**Kiểm tra chi phí**: Tìm kiếm `Billing` → **Bills** để xem chi tiết.

### Bảng tổng hợp bằng chứng (Evidence)

| Mã | Tiêu chí | Cách thu thập |
|----|---------|--------------|
| **SE-2** | S3 chặn truy cập công khai | Truy cập URL S3 trực tiếp → 403 Forbidden |
| **SE-3** | CloudFront phân phối web | Truy cập URL CloudFront → Web hiển thị bình thường |
| **NE-1** | VPC Endpoint tồn tại | VPC → Endpoints → `DynamoDB-Endpoint` Status: Available |
| **NE-2** | Lambda trong VPC | Lambda → Configuration → VPC hiển thị subnet + SG |
| **NE-3** | Kết nối nội bộ DynamoDB | VPC Endpoint route table liên kết `Private-RT` |
| **IM-1** | IAM Role tồn tại | IAM → Roles → `LambdaTaskRole` với policies |
| **IM-2** | Least Privilege Policy | Inline policy `DynamoDBTaskPolicy` chỉ cho phép 6 actions cụ thể |

### Lưu ý khi nghỉ dài ngày

Tất cả dịch vụ đều là **pay-per-use** (serverless). Khi không có traffic:
- Lambda: Không chạy = $0
- API Gateway: Không có request = $0
- DynamoDB: Data nằm yên = $0
- S3 + CloudFront: File tĩnh, traffic nhỏ = $0

> **Không cần tắt bất kỳ dịch vụ nào**. Chỉ cần đảm bảo không tạo thêm tài nguyên mới (đặc biệt là NAT Gateway, EC2, RDS).

### Xử lý sự cố thường gặp

| Triệu chứng | Nguyên nhân | Cách khắc phục |
|-------------|------------|----------------|
| CloudFront trả 403 | Thiếu Default Root Object | CloudFront → General → Edit → nhập `index.html` |
| Web load nhưng API lỗi | Sai API URL hoặc chưa CORS | Kiểm tra `app.js` dòng `API_BASE_URL` và Enable CORS |
| Lambda timeout | VPC không có Endpoint | Kiểm tra VPC Gateway Endpoint cho DynamoDB |
| CloudFront hiển thị file cũ | Cache chưa được xóa | CloudFront → Invalidations → tạo `/*` |
| SNS không gửi email | Chưa confirm subscription | Vào email → confirm subscription link từ AWS |
| Lambda lỗi `AccessDeniedException` | Thiếu quyền DynamoDB | Kiểm tra inline policy trong `LambdaTaskRole` |
